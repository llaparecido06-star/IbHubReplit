// External checkout is supported on the web, not in store-distributed native apps.
// Product decision: Android is consumption-only. Do not enable native or external
// sales without a new explicit product decision and store compliance validation.
export function allowsExternalPurchase(platform: string): boolean {
  return platform === "web";
}

const notice = {
  pt: ["Seu acesso no Android", "O aplicativo Android permite usar os acessos e créditos já contratados, conforme as regras do seu plano. Não é possível contratar planos ou comprar créditos neste aplicativo.", "Voltar"],
  en: ["Your Android access", "The Android app lets you use your existing access and credits according to your plan's rules. Plans and credits cannot be purchased in this app.", "Back"],
  es: ["Tu acceso en Android", "La aplicación Android permite utilizar los accesos y créditos ya contratados según las reglas de tu plan. No es posible contratar planes ni comprar créditos en esta aplicación.", "Volver"],
  fr: ["Votre accès sur Android", "L’application Android permet d’utiliser vos accès et crédits existants selon les conditions de votre forfait. Vous ne pouvez pas souscrire un forfait ou acheter des crédits dans cette application.", "Retour"],
  it: ["Il tuo accesso su Android", "L’app Android consente di utilizzare gli accessi e i crediti già acquistati secondo le condizioni del tuo piano. Non è possibile acquistare piani o crediti in questa app.", "Indietro"],
};
export function androidPurchaseNotice(language: string) {
  return notice[language.split("-")[0] as keyof typeof notice] ?? notice.pt;
}
