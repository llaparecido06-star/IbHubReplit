// Localized copy for Corporate membership (pt, en, es, fr, it).
type Row = [string, string, string, string, string];
const ROWS: Record<string, Row> = {
  wallet: ["Corporativo", "Corporate", "Corporativo", "Entreprise", "Aziendale"],
  title: ["Acesso Corporativo", "Corporate access", "Acceso Corporativo", "Accès Entreprise", "Accesso Aziendale"],
  intro: ["Seu acesso vem de um contrato da sua empresa. Os créditos corporativos são separados dos seus créditos pessoais e seu plano pessoal não muda.", "Your access comes from your company's contract. Corporate credits are separate from your personal credits and your personal plan is unchanged.", "Su acceso proviene de un contrato de su empresa. Los créditos corporativos están separados de sus créditos personales y su plan personal no cambia.", "Votre accès provient d'un contrat de votre entreprise. Les crédits entreprise sont séparés de vos crédits personnels et votre forfait personnel ne change pas.", "Il tuo accesso deriva da un contratto della tua azienda. I crediti aziendali sono separati da quelli personali e il tuo piano personale non cambia."],
  company: ["Empresa", "Company", "Empresa", "Entreprise", "Azienda"],
  plan: ["Plano", "Plan", "Plan", "Forfait", "Piano"],
  seat: ["Licença", "Seat", "Licencia", "Licence", "Licenza"],
  cycle: ["Ciclo atual", "Current cycle", "Ciclo actual", "Cycle en cours", "Ciclo attuale"],
  expires: ["Renova ou expira em", "Renews or expires on", "Renueva o vence el", "Renouvelle ou expire le", "Rinnova o scade il"],
  ai: ["Busca IA corporativa", "Corporate AI search", "Búsqueda IA corporativa", "Recherche IA entreprise", "Ricerca IA aziendale"],
  reveal: ["Revelações corporativas", "Corporate reveals", "Revelaciones corporativas", "Révélations entreprise", "Rivelazioni aziendali"],
  of: ["de", "of", "de", "sur", "su"],
  features: ["Recursos incluídos", "Included features", "Recursos incluidos", "Fonctions incluses", "Funzioni incluse"],
  unavailable: ["Não foi possível atualizar o acesso corporativo agora.", "Corporate access could not be refreshed right now.", "No se pudo actualizar el acceso corporativo ahora.", "L'accès entreprise n'a pas pu être actualisé pour le moment.", "Impossibile aggiornare ora l'accesso aziendale."],
  retry: ["Tentar novamente", "Try again", "Reintentar", "Réessayer", "Riprova"],
  loading: ["Verificando acesso corporativo…", "Checking corporate access…", "Verificando acceso corporativo…", "Vérification de l'accès entreprise…", "Verifica dell'accesso aziendale…"],
};
const IDX: Record<string, number> = { pt: 0, en: 1, es: 2, fr: 3, it: 4 };
export function corporateText(lang: string | undefined, key: string): string {
  const row = ROWS[key];
  if (!row) return key;
  return row[IDX[(lang ?? "pt").slice(0, 2).toLowerCase()] ?? 0];
}
