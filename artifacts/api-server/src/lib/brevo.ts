import { BrevoClient } from "@getbrevo/brevo";
import { logger } from "./logger.js";
import { config } from "./config.js";
import { PROVIDER_TIMEOUTS_MS } from "./providerTimeouts.js";

/**
 * Shared Brevo (transactional email + contacts) client and helpers.
 *
 * Lazy-initialized so the BrevoClient is only built once `config` has been
 * parsed and BREVO_API_KEY is confirmed non-empty — a module-level
 * `new BrevoClient(...)` would run before config has a chance to throw on
 * missing vars, letting `apiKey` end up `undefined` and fail silently at
 * send time instead of at boot.
 */
let _brevo: BrevoClient | null = null;
export function getBrevoClient(): BrevoClient | null {
  if (!config.BREVO_API_KEY) {
    logger.warn("BREVO_API_KEY is not set — skipping Brevo operation");
    return null;
  }
  if (!_brevo) {
    _brevo = new BrevoClient({
      apiKey: config.BREVO_API_KEY,
      timeoutInSeconds: PROVIDER_TIMEOUTS_MS.brevo / 1000,
    });
  }
  return _brevo;
}

/** Verified Brevo sender, shared across all ibhub transactional emails. */
export const BREVO_SENDER = { name: "ibhub", email: "contato@ibhub.com.br" };

const FOLDER_NAME = "ibhub";
const LIST_NAME = "ibhub - Usuários";
const EVENT_LIST_NAME = "IBHub - Lançamento Outubro 2026";

let _listIdPromise: Promise<number | null> | null = null;
let _eventListIdPromise: Promise<number | null> | null = null;

async function resolveOrCreateList(listName: string): Promise<number | null> {
  const brevo = getBrevoClient();
  if (!brevo) return null;

  try {
    const folders = await brevo.contacts.getFolders({ limit: 50 });
    let folder = folders.folders?.find((f) => f.name === FOLDER_NAME);
    let folderId = folder?.id;

    if (!folderId) {
      const created = await brevo.contacts.createFolder({ name: FOLDER_NAME });
      folderId = created.id;
    }

    if (!folderId) {
      logger.warn("Brevo: could not resolve or create the ibhub contacts folder");
      return null;
    }

    const lists = await brevo.contacts.getFolderLists({ folderId, limit: 50 });
    const list = lists.lists?.find((item) => item.name === listName);
    if (list) return list.id;

    const createdList = await brevo.contacts.createList({ folderId, name: listName });
    return createdList.id ?? null;
  } catch (err) {
    const e = err as Record<string, unknown>;
    logger.error(
      { listName, brevoStatus: e.statusCode, brevoBody: e.body, brevoMessage: e.message ?? String(err) },
      "Brevo: failed to resolve contacts list",
    );
    return null;
  }
}

/**
 * Finds (or creates) the "ibhub - Usuários" contact list inside an "ibhub"
 * folder in Brevo, and returns its id. Result is cached in-memory for the
 * life of the process — Brevo folders/lists are fully manageable via API,
 * no dashboard setup required.
 */
export async function getOrCreateIbhubListId(): Promise<number | null> {
  if (_listIdPromise) return _listIdPromise;

  _listIdPromise = (async () => {
    return resolveOrCreateList(LIST_NAME);
  })();

  return _listIdPromise;
}

export async function getOrCreateEventListId(): Promise<number | null> {
  if (!_eventListIdPromise) {
    _eventListIdPromise = resolveOrCreateList(EVENT_LIST_NAME);
  }
  return _eventListIdPromise;
}

export async function upsertEventRegistrationContact(input: {
  email: string;
  fullName: string;
}): Promise<boolean> {
  const brevo = getBrevoClient();
  if (!brevo) return false;

  const listId = await getOrCreateEventListId();
  if (!listId) return false;

  try {
    await brevo.contacts.createContact({
      email: input.email,
      updateEnabled: true,
      listIds: [listId],
      attributes: { NOME: input.fullName },
    });
    return true;
  } catch (err) {
    const e = err as Record<string, unknown>;
    logger.error(
      { email: input.email, brevoStatus: e.statusCode, brevoBody: e.body, brevoMessage: e.message ?? String(err) },
      "Brevo: failed to sync event registration contact",
    );
    return false;
  }
}

export interface BrevoContactInput {
  email: string;
  fullName: string | null;
  username: string | null;
  plan: string | null;
  signupDate: string | null;
}

/**
 * Upserts a contact in Brevo (create-or-update, never throws). Safe to call
 * repeatedly — Brevo's updateEnabled flag makes this idempotent.
 */
export async function upsertBrevoContact(contact: BrevoContactInput): Promise<boolean> {
  const brevo = getBrevoClient();
  if (!brevo) return false;

  const listId = await getOrCreateIbhubListId();

  try {
    await brevo.contacts.createContact({
      email: contact.email,
      updateEnabled: true,
      listIds: listId ? [listId] : undefined,
      attributes: {
        NOME: contact.fullName ?? "",
        USERNAME: contact.username ?? "",
        PLAN: contact.plan ?? "",
        SIGNUP_DATE: contact.signupDate ?? "",
      },
    });
    return true;
  } catch (err) {
    const e = err as Record<string, unknown>;
    logger.error(
      { email: contact.email, brevoStatus: e.statusCode, brevoBody: e.body, brevoMessage: e.message ?? String(err) },
      "Brevo: failed to upsert contact",
    );
    return false;
  }
}
