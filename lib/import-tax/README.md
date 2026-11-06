# Motor nacional de comparação de importação

TypeScript puro, sem rede, React, banco, chave ou efeito financeiro. O site e os
aplicativos consomem exatamente o mesmo formulário, parser e motor.

- `createCalculatorForm()` mantém strings cruas. Não reformate o estado a cada tecla.
- `calculateComparison(form)` é puro; `null` significa **pendente**, não zero.
- Valores monetários: decimal fixo de 8 casas com `BigInt`, arredondamento half-up
  por tributo a centavos. Saída numérica somente para apresentação.
- Percentuais são pontos percentuais: `1,4` significa 1,4%, nunca 140%.
- `1.234` e `1,234` são ambíguos: pedir `1234` ou `1.234,00` / `1,234.00`.
- Preço informado não define a margem nem substitui o preço calculado.
- Sem benefício estadual presumido. ICMS nominal por dentro e carga efetiva de
  entrada são modalidades diferentes. ICMS da venda é outra informação.
- Diferimento reduz o desembolso, não é isenção nem crédito. Os créditos de ICMS
  modelados incidem somente sobre o recolhido; revisar casos especiais fora deste
  modelo com a contabilidade.

## Verificação

`pnpm --filter @workspace/import-tax test`

Reconciliação, equações e limitações: `docs/import-tax-calculator.md`, na raiz.
