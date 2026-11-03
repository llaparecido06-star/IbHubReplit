import { useInfiniteQuery } from "@tanstack/react-query";

export const PEOPLE_PAGE_SIZE = 50;
export interface DirectoryPerson {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  headline: string | null;
  plan: string | null;
  company: string | null;
}
export interface DirectoryRequest {
  userId: string;
  term: string;
  company: string;
  offset: number;
  signal: AbortSignal;
}
export interface DirectoryPage {
  people: DirectoryPerson[];
  total: number;
  nextOffset: number | undefined;
}
export function directoryLike(term: string) {
  return `%${term.trim().replace(/[\\%_]/g, "\\$&")}%`;
}
export function directoryNameFilter(term: string) {
  // Quote the value: punctuation must not become another PostgREST condition.
  const value = JSON.stringify(directoryLike(term));
  return ["full_name", "username", "headline"].map(field => `${field}.ilike.${value}`).join(",");
}
export function directoryPage(people: DirectoryPerson[] | null, total: number | null, offset: number): DirectoryPage {
  if (!people || total === null || (people.length < PEOPLE_PAGE_SIZE && offset + people.length < total))
    throw new Error("people_directory_incomplete");
  return { people, total, nextOffset: offset + people.length < total ? offset + PEOPLE_PAGE_SIZE : undefined };
}
export function uniqueDirectoryPeople(pages: DirectoryPage[]) {
  return [...new Map(pages.flatMap(page => page.people).map(p => [p.id, p])).values()];
}
export function usePeopleDirectory(options: {
  userId: string; term: string; company: string; enabled: boolean;
  loadPage: (request: DirectoryRequest) => Promise<DirectoryPage>;
}) {
  const term = options.term.trim(), company = options.company.trim();
  const result = useInfiniteQuery({
    queryKey: ["people-directory", options.userId, term, company],
    initialPageParam: 0,
    enabled: options.enabled && Boolean(options.userId),
    queryFn: async ({ pageParam, signal }) => {
      // Delay the first page, canceling the delay when either input changes.
      if (pageParam === 0) await new Promise<void>((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(new Error("directory_request_aborted")); };
        const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 300);
        if (signal.aborted) abort(); else signal.addEventListener("abort", abort, { once: true });
      });
      return options.loadPage({ userId: options.userId, term, company, offset: pageParam, signal });
    },
    getNextPageParam: (last: DirectoryPage) => last.nextOffset,
    staleTime: 30_000,
    retry: 1,
  });
  const people = uniqueDirectoryPeople(result.data?.pages ?? []);
  return {
    people, total: result.data?.pages[0]?.total ?? 0,
    loading: result.isPending,
    loadingMore: result.isFetchingNextPage,
    hasMore: Boolean(result.hasNextPage),
    error: result.isError,
    more: () => { if (!result.isFetching && result.hasNextPage) void result.fetchNextPage(); },
    retry: () => { void (result.data ? result.fetchNextPage() : result.refetch()); },
  };
}

const directoryText = {
  pt: { company: "Empresa em que trabalha", hint: "Filtra pela empresa informada no perfil.", placeholder: "Digite o nome da empresa", people: "pessoas", loading: "Carregando…", more: "Carregar mais pessoas", retry: "Tentar novamente", error: "Não foi possível carregar as pessoas.", empty: "Nenhuma pessoa encontrada para esses filtros." },
  en: { company: "Company they work for", hint: "Filters by the company listed on the profile.", placeholder: "Enter a company name", people: "people", loading: "Loading…", more: "Load more people", retry: "Try again", error: "Unable to load people.", empty: "No people found for these filters." },
  es: { company: "Empresa donde trabaja", hint: "Filtra por la empresa indicada en el perfil.", placeholder: "Escribe el nombre de la empresa", people: "personas", loading: "Cargando…", more: "Cargar más personas", retry: "Reintentar", error: "No se pudieron cargar las personas.", empty: "No se encontraron personas con estos filtros." },
  fr: { company: "Entreprise où la personne travaille", hint: "Filtre selon l’entreprise indiquée sur le profil.", placeholder: "Saisissez le nom de l’entreprise", people: "personnes", loading: "Chargement…", more: "Afficher plus de personnes", retry: "Réessayer", error: "Impossible de charger les personnes.", empty: "Aucune personne trouvée avec ces filtres." },
  it: { company: "Azienda in cui lavora", hint: "Filtra per l’azienda indicata nel profilo.", placeholder: "Inserisci il nome dell’azienda", people: "persone", loading: "Caricamento…", more: "Carica altre persone", retry: "Riprova", error: "Impossibile caricare le persone.", empty: "Nessuna persona trovata con questi filtri." },
};
export function peopleDirectoryText(locale: string) {
  return directoryText[locale.toLowerCase().split("-")[0] as keyof typeof directoryText] ?? directoryText.pt;
}
