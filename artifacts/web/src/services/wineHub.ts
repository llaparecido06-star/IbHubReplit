/**
 * wineHub.ts
 * Service layer for the Wine Evaluation Hub.
 * All endpoints hit the API server under /api/wines/*.
 */
import { getCachedSession } from "@/lib/supabase";

function apiBase(): string {
  return (
    (import.meta.env.VITE_API_URL as string | undefined) ??
    `${window.location.origin}/api`
  );
}

async function authHeaders(): Promise<Record<string, string>> {
  const session = await getCachedSession();
  const token = session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WineScore {
  source: string;
  is_official: boolean;
  nota?: number;   // official reviews
  avg?: number;    // community aggregate
  count: number;
}

export interface Wine {
  id: string;
  nome: string;
  produtor: string;
  safra: number | null;
  regiao: string | null;
  pais: string | null;
  tipo: string | null;
  teor_alcoolico: string | null;
  importador: string | null;
  preco_real: number | null;
  ean: string | null;
  uva: string | null;
  cor: string | null;
  denominacao: string | null;
  amadurecimento: string | null;
  barrica: boolean | null;
  barrica_meses: number | null;
  barrica_tipo: string | null;
  nivel_doçura: string | null;
  potencial_guarda: string | null;
  temperatura_servico: string | null;
  harmonizacao: string | null;
  created_at: string;
  is_admin_upload: boolean;
  scores: WineScore[];
}

export interface WineReview {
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

export interface WineFacets {
  paises: string[];
  tipos: string[];
  cores: string[];
  importadores: string[];
  sources: string[];
}

export interface FetchWinesParams {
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
  safra?: number;
  page?: number;
  page_size?: number;
  sort?: string;
}

export interface FetchWinesResult {
  wines: Wine[];
  total: number;
  page: number;
  page_size: number;
  facets: WineFacets;
}

export interface MyWineReview {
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

// ── API functions ──────────────────────────────────────────────────────────────

export async function fetchWines(
  params: FetchWinesParams = {}
): Promise<FetchWinesResult> {
  const q = new URLSearchParams();
  if (params.q)            q.set("q", params.q);
  if (params.tipo)         q.set("tipo", params.tipo);
  if (params.cor)          q.set("cor", params.cor);
  if (params.pais)         q.set("pais", params.pais);
  if (params.importador)   q.set("importador", params.importador);
  if (params.source)       q.set("source", params.source);
  if (params.nota_min != null)  q.set("nota_min",  String(params.nota_min));
  if (params.nota_max != null)  q.set("nota_max",  String(params.nota_max));
  if (params.preco_min != null) q.set("preco_min", String(params.preco_min));
  if (params.preco_max != null) q.set("preco_max", String(params.preco_max));
  if (params.safra != null)     q.set("safra", String(params.safra));
  if (params.page != null)     q.set("page", String(params.page));
  if (params.page_size != null) q.set("page_size", String(params.page_size));
  if (params.sort)         q.set("sort", params.sort);

  const empty: FetchWinesResult = {
    wines: [], total: 0, page: 1, page_size: 20,
    facets: { paises: [], tipos: [], cores: [], importadores: [], sources: [] } as WineFacets,
  };

  try {
    const headers = await authHeaders();
    const res = await fetch(`${apiBase()}/wines?${q.toString()}`, { headers });
    if (!res.ok) return empty;
    const data = await res.json();
    // Normalise facets — older server responses may not include all keys
    data.facets = {
      paises: [], tipos: [], cores: [], importadores: [], sources: [],
      ...data.facets,
    };
    return data;
  } catch {
    return empty;
  }
}

export async function fetchWineById(
  id: string
): Promise<{ wine: Wine; reviews: WineReview[] } | null> {
  try {
    const headers = await authHeaders();
    const res = await fetch(`${apiBase()}/wines/${id}`, { headers });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export interface SubmitReviewOpts {
  resenha?: string;
  source_name?: string;
  corpo?: string;
  acidez?: string;
  taninos?: string;
  potencial_evolucao?: string;
}

export async function submitWineReview(
  wineId: string,
  nota: number,
  opts?: SubmitReviewOpts,
): Promise<WineReview | null> {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return null;
    const res = await fetch(`${apiBase()}/wines/${wineId}/reviews`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ nota, ...opts }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.review ?? null;
  } catch {
    return null;
  }
}

export async function deleteMyWineReview(wineId: string): Promise<boolean> {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return false;
    const res = await fetch(`${apiBase()}/wines/${wineId}/reviews/me`, {
      method: "DELETE",
      headers,
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ── createWine ────────────────────────────────────────────────────────────────
export interface CreateWinePayload {
  nome: string;
  produtor: string;
  safra?: string;
  regiao?: string;
  pais?: string;
  tipo?: string;
  cor?: string;
  uva?: string;
  denominacao?: string;
  amadurecimento?: string;
  barrica?: boolean;
  barrica_meses?: number;
  barrica_tipo?: string;
  nivel_doçura?: string;
  potencial_guarda?: string;
  temperatura_servico?: string;
  harmonizacao?: string;
  teor_alcoolico?: string;
  importador?: string;
  preco_real?: string;
  ean: string;
}

export interface CreateWineResult {
  wine: Wine;
  already_exists: boolean;
}

export async function createWine(
  payload: CreateWinePayload
): Promise<CreateWineResult | null> {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return null;
    const res = await fetch(`${apiBase()}/wines`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function lookupWineByEan(ean: string): Promise<Wine | null> {
  try {
    const headers = await authHeaders();
    const res = await fetch(`${apiBase()}/wines/by-ean/${encodeURIComponent(ean)}`, { headers });
    if (!res.ok) return null;
    const data = await res.json();
    return data.wine ?? null;
  } catch {
    return null;
  }
}

export async function fetchMyWineReviews(): Promise<MyWineReview[]> {
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) return [];
    const res = await fetch(`${apiBase()}/wines/reviews/me`, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    return data.reviews ?? [];
  } catch {
    return [];
  }
}
