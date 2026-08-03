/**
 * wineHub.ts (mobile)
 * Service layer for the Wine Evaluation Hub — mobile (Expo) client.
 */
import { supabase } from "@/context/AuthContext";
import { API_URL } from "@/constants/backendConfig";
import { guardedFetch } from "./_shared";

async function authToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

function authHeader(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WineScore {
  source: string;
  is_official: boolean;
  nota?: number;
  avg?: number;
  count: number;
}

export interface HubWine {
  id: string;
  nome: string;
  produtor: string;
  safra: number | null;
  regiao: string | null;
  pais: string | null;
  tipo: string | null;
  cor: string | null;
  uva: string | null;
  denominacao: string | null;
  amadurecimento: string | null;
  nivel_doçura: string | null;
  potencial_guarda: string | null;
  temperatura_servico: string | null;
  harmonizacao: string | null;
  barrica: boolean | null;
  barrica_meses: number | null;
  barrica_tipo: string | null;
  teor_alcoolico: string | null;
  importador: string | null;
  preco_real: number | null;
  ean: string | null;
  created_at: string;
  scores: WineScore[];
}

export interface HubWineReview {
  id: string;
  source: string;
  is_official: boolean;
  source_url: string | null;
  nota: number;
  resenha: string | null;
  corpo: string | null;
  acidez: string | null;
  taninos: string | null;
  potencial_evolucao: string | null;
  tasting_date: string | null;
  created_at: string;
  /** Stable identity key — always present even on freshly inserted rows */
  reviewer_id: string | null;
  reviewer: {
    id: string;
    full_name: string;
    username: string;
    avatar_url: string | null;
  } | null;
}

export interface WineHubFacets {
  paises: string[];
  tipos: string[];
  importadores: string[];
  sources: string[];
}

export interface FetchHubWinesResult {
  wines: HubWine[];
  total: number;
  page: number;
  page_size: number;
  facets: WineHubFacets;
}

export interface MyHubReview {
  id: string;
  nota: number;
  resenha: string | null;
  tasting_date: string | null;
  created_at: string;
  wine: {
    id: string;
    nome: string;
    produtor: string;
    safra: number | null;
    pais: string | null;
    tipo: string | null;
  };
}

export interface CreateWinePayload {
  nome: string;
  produtor: string;
  safra?: string;
  tipo?: string;
  cor?: string;
  uva?: string;
  pais?: string;
  regiao?: string;
  denominacao?: string;
  preco_real?: string;
  teor_alcoolico?: string;
  importador?: string;
  barrica?: boolean;
  barrica_meses?: number;
  barrica_tipo?: string;
  nivel_doçura?: string;
  potencial_guarda?: string;
  temperatura_servico?: string;
  harmonizacao?: string;
  ean?: string;
}

// ── API functions ──────────────────────────────────────────────────────────────

export async function fetchHubWines(params: {
  q?: string;
  tipo?: string;
  cor?: string;
  pais?: string;
  importador?: string;
  source?: string;
  nota_min?: number;
  nota_max?: number;
  preco_min?: number;
  preco_max?: number;
  page?: number;
  page_size?: number;
  sort?: string;
} = {}): Promise<FetchHubWinesResult> {
  const empty: FetchHubWinesResult = {
    wines: [], total: 0, page: 1, page_size: 20,
    facets: { paises: [], tipos: [], importadores: [], sources: [] },
  };
  try {
    const q = new URLSearchParams();
    if (params.q)            q.set("q", params.q);
    if (params.tipo)         q.set("tipo", params.tipo);
    if (params.cor)          q.set("cor", params.cor);
    if (params.pais)         q.set("pais", params.pais);
    if (params.importador)   q.set("importador", params.importador);
    if (params.source)       q.set("source", params.source);
    if (params.nota_min != null) q.set("nota_min", String(params.nota_min));
    if (params.nota_max != null) q.set("nota_max", String(params.nota_max));
    if (params.preco_min != null) q.set("preco_min", String(params.preco_min));
    if (params.preco_max != null) q.set("preco_max", String(params.preco_max));
    if (params.page != null)     q.set("page", String(params.page));
    if (params.page_size != null) q.set("page_size", String(params.page_size));
    if (params.sort)         q.set("sort", params.sort);

    const token = await authToken();
    const res = await guardedFetch(
      `${API_URL}/wines?${q.toString()}`,
      { headers: authHeader(token) },
    );
    if (!res.ok) return empty;
    return res.json();
  } catch {
    return empty;
  }
}

export async function lookupWineByEan(ean: string): Promise<HubWine | null> {
  try {
    const token = await authToken();
    const res = await guardedFetch(
      `${API_URL}/wines/by-ean/${encodeURIComponent(ean)}`,
      { headers: authHeader(token) },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.wine ?? null;
  } catch {
    return null;
  }
}

export async function createHubWine(
  payload: CreateWinePayload,
): Promise<{ wine: HubWine } | null> {
  try {
    const token = await authToken();
    if (!token) return null;
    const res = await guardedFetch(`${API_URL}/wines`, {
      method: "POST",
      headers: { ...authHeader(token), "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchHubWineById(
  id: string
): Promise<{ wine: HubWine; reviews: HubWineReview[] } | null> {
  try {
    const token = await authToken();
    const res = await guardedFetch(
      `${API_URL}/wines/${id}`,
      { headers: authHeader(token) },
    );
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function submitHubWineReview(
  wineId: string,
  nota: number,
  opts: {
    resenha?: string;
    source_name?: string;
    corpo?: string;
    acidez?: string;
    taninos?: string;
    potencial_evolucao?: string;
  } = {},
): Promise<HubWineReview | null> {
  try {
    const token = await authToken();
    if (!token) return null;
    const res = await guardedFetch(
      `${API_URL}/wines/${wineId}/reviews`,
      {
        method: "POST",
        headers: { ...authHeader(token), "Content-Type": "application/json" },
        body: JSON.stringify({ nota, ...opts }),
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.review ?? null;
  } catch {
    return null;
  }
}

export async function deleteMyHubWineReview(wineId: string): Promise<boolean> {
  try {
    const token = await authToken();
    if (!token) return false;
    const res = await guardedFetch(
      `${API_URL}/wines/${wineId}/reviews/me`,
      { method: "DELETE", headers: authHeader(token) },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchMyHubWineReviews(): Promise<MyHubReview[]> {
  try {
    const token = await authToken();
    if (!token) return [];
    const res = await guardedFetch(
      `${API_URL}/wines/reviews/me`,
      { headers: authHeader(token) },
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data.reviews ?? [];
  } catch {
    return [];
  }
}
