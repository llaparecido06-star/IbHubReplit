/**
 * SecureStore-backed storage adapter for the Supabase auth client.
 *
 * expo-secure-store has a hard 2 KB per-value limit, but Supabase session
 * JSON (JWT + user metadata) regularly exceeds this. This adapter chunks
 * large values across multiple SecureStore entries and reassembles them on
 * read. Short values (≤ CHUNK_SIZE) are stored in a single entry for
 * compatibility.
 *
 * Migration path: on the first read after deployment the adapter checks
 * whether an existing plain AsyncStorage entry should be moved to
 * SecureStore and does so transparently, then removes the insecure copy.
 */

import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

const CHUNK_SIZE = 1900; // safely below the 2048-byte SecureStore ceiling

async function readChunked(key: string): Promise<string | null> {
  try {
    const countStr = await SecureStore.getItemAsync(`${key}__n`);
    if (countStr !== null) {
      const n = parseInt(countStr, 10);
      const parts: string[] = [];
      for (let i = 0; i < n; i++) {
        const part = await SecureStore.getItemAsync(`${key}__${i}`);
        if (part === null) return null; // corrupt chunk — force re-auth
        parts.push(part);
      }
      return parts.join("");
    }
    // Try as a legacy single-entry write
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeChunked(key: string, value: string): Promise<void> {
  try {
    // Remove old single-entry if present
    await SecureStore.deleteItemAsync(key).catch(() => {});

    if (value.length <= CHUNK_SIZE) {
      // Clean up any previous chunked write before overwriting with a single entry
      await deleteChunked(key);
      await SecureStore.setItemAsync(key, value);
      return;
    }

    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }
    // Write chunks first, then the count (so a partial write is detectable)
    await Promise.all(
      chunks.map((chunk, i) => SecureStore.setItemAsync(`${key}__${i}`, chunk)),
    );
    await SecureStore.setItemAsync(`${key}__n`, String(chunks.length));
  } catch {
    // Silent failure: Supabase will prompt re-auth instead of crashing
  }
}

async function deleteChunked(key: string): Promise<void> {
  try {
    const countStr = await SecureStore.getItemAsync(`${key}__n`).catch(() => null);
    if (countStr !== null) {
      const n = parseInt(countStr, 10);
      await Promise.all([
        SecureStore.deleteItemAsync(`${key}__n`),
        ...Array.from({ length: n }, (_, i) => SecureStore.deleteItemAsync(`${key}__${i}`)),
      ]);
    }
    await SecureStore.deleteItemAsync(key).catch(() => {});
  } catch {}
}

/**
 * Drop-in Supabase `auth.storage` adapter backed by expo-secure-store.
 * Automatically migrates any existing AsyncStorage session to SecureStore
 * on first access.
 */
export const largeSecureStore = {
  getItem: async (key: string): Promise<string | null> => {
    const value = await readChunked(key);
    if (value !== null) return value;

    // Migration: check AsyncStorage for a legacy session
    try {
      const legacy = await AsyncStorage.getItem(key);
      if (legacy) {
        await writeChunked(key, legacy);
        await AsyncStorage.removeItem(key);
        return legacy;
      }
    } catch {}
    return null;
  },

  setItem: async (key: string, value: string): Promise<void> => {
    await writeChunked(key, value);
  },

  removeItem: async (key: string): Promise<void> => {
    await deleteChunked(key);
    // Also clear any leftover AsyncStorage copy from before migration
    await AsyncStorage.removeItem(key).catch(() => {});
  },
};
