export type ParsedNumber =
  | { status: "valid"; canonical: string; value: number; currency?: "USD" | "BRL" }
  | { status: "empty" | "incomplete" | "invalid" | "ambiguous"; message: string };

/** Input boundary only. Never feed formatted currency or parseFloat prefixes to math. */
export function parseLocalizedNumber(raw: string, kind: "money" | "rate" | "quantity" = "money", rateLimit = 100): ParsedNumber {
  const prefix = raw.trim().match(/^(?:R\$|US\$|USD|BRL|\$)/i)?.[0];
  const currency = prefix ? (/^(R\$|BRL)$/i.test(prefix) ? "BRL" : "USD") : undefined;
  const hasPercent = /%$/.test(raw.trim());
  if ((currency && kind !== "money") || (hasPercent && kind !== "rate")) {
    return { status: "invalid", message: "A unidade colada não corresponde a este campo." };
  }
  let text = raw.trim().replace(/^(?:R\$|US\$|USD|BRL|\$)\s*/i, "").replace(/\s*%$/, "").trim();
  if (!text) return { status: "empty", message: "Preencha este campo." };
  if (/^[.,]$|^\d+[.,]$/.test(text)) return { status: "incomplete", message: "Complete o número." };
  if (/\s/.test(text)) {
    // Spaces may group thousands, but may not silently concatenate arbitrary tokens.
    if (!/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,8})?$/.test(text)) {
      return { status: "invalid", message: "Confira os separadores do número." };
    }
    text = text.replace(/[ \u00a0\u202f]/g, "");
  }
  if (!/^\d+(?:[.,]\d+)*$/.test(text)) return { status: "invalid", message: "Use números positivos e separadores válidos." };
  let canonical: string;
  if (text.includes(".") && text.includes(",")) {
    if (/^\d{1,3}(?:\.\d{3})+,\d{1,8}$/.test(text)) canonical = text.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(?:,\d{3})+\.\d{1,8}$/.test(text)) canonical = text.replace(/,/g, "");
    else return { status: "invalid", message: "Use, por exemplo, 1.234,56 ou 1234.56." };
  } else {
    const separator = text.includes(",") ? "," : ".";
    const parts = text.split(separator);
    if (parts.length > 2) {
      if (!/^\d{1,3}(?:[.,]\d{3}){2,}$/.test(text)) return { status: "invalid", message: "Há separadores repetidos ou agrupamento inválido." };
      canonical = parts.join("");
    } else if (parts.length === 2) {
      // 1.234 and 1,234 have two plausible meanings across the supported keyboards.
      if (parts[0].length <= 3 && parts[0] !== "0" && parts[1].length === 3) {
        return { status: "ambiguous", message: "Número ambíguo. Remova o milhar ou acrescente uma casa decimal (ex.: 1.234,00)." };
      }
      canonical = `${parts[0]}.${parts[1]}`;
    } else canonical = text;
  }
  const fraction = canonical.split(".")[1] ?? "";
  if (fraction.length > 8) return { status: "invalid", message: "Use até oito casas decimais." };
  const value = Number(canonical);
  if (!Number.isFinite(value) || value > 1_000_000_000_000) return { status: "invalid", message: "Valor fora do limite da simulação." };
  if (kind === "quantity" && (!Number.isSafeInteger(value) || value <= 0 || value > 10_000_000)) {
    return { status: "invalid", message: "Informe uma quantidade inteira de 1 a 10.000.000 de garrafas." };
  }
  if (kind === "rate" && value > rateLimit) return { status: "invalid", message: `Informe um percentual de 0 a ${rateLimit}.` };
  return { status: "valid", canonical, value, currency };
}

const formatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function formatMoney(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "Pendente" : formatter.format(value);
}
