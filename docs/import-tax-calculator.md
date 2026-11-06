# Calculadora de importação: método, reconciliação e limites

Modelo `2026-11-06.scenarios-3`, Brasil, comparação **2026 × cenário hipotético de 2027**.
Aplicável ao simulador local web/iOS/Android, não à emissão ou apuração fiscal.

## Proveniência e validação

A referência de metodologia é a aba **Custeio Santa Catarina** do arquivo
`PROJEÇÃO_IS_1793978241090.xlsm` enviado pelo responsável. Não executamos macros.
As abas `(2)` e `(3)` são cenários auxiliares, não a base do cenário atual.
Santa Catarina é um exemplo de custeio, **não** a jurisdição ou benefício padrão.
Dados de identificação da operação original não são reproduzidos.

Fontes consultadas para as bases:
- [LC 214/2025, art. 434](https://normas.leg.br/?urn=urn:lex:br:federal:lei.complementar:2025-01-16;214!art434):
  na importação ad valorem, IS sobre valor aduaneiro + II.
- [LC 214/2025, art. 69](https://normas.leg.br/?urn=urn:lex:br:federal:lei.complementar:2025-01-16;214!art69):
  CBS/IBS considera VA, II, IS e encargos aduaneiros aplicáveis; exclui IPI/ICMS.
- [Referência CBS 2027 do TCU](https://sites.tcu.gov.br/reforma-tributaria/visao-cbs-2027.html):
  referência estimada, arredondada para 11,3%, não taxa definitiva por produto.

**IS 11,6% / 23,2% são hipóteses fornecidas no briefing**, não alíquotas oficiais
confirmadas. Não inferir enquadramento fiscal pelo nome comercial do vinho.
Na interface são editáveis e rotuladas como hipóteses. IBS, IPI residual, regime e
composição da base ICMS de 2027 exigem preenchimento/declaração.

## Entradas e unidades

FOB é US$/garrafa; quantidade é garrafas inteiras; câmbio é R$/US$ negociado.
Frete total da carga admite USD ou BRL; seguro e origem são totais USD.
Siscomex, outros encargos e despesas operacionais são totais BRL. Há **uma**
conversão cambial por componente, antes dos tributos.

`VA = FOB × garrafas × câmbio + frete BRL + seguro BRL + origem BRL`.
Despesas de origem aqui são as expressamente incluídas no valor aduaneiro; não
duplicá-las em despesas operacionais. Siscomex e demais encargos não são novamente
somados ao VA. AFRMM incide somente sobre o frete internacional informado; informe
zero quando não aplicável e revise o modal.

Composição simplificada: despesas efetivamente tributáveis são informadas no campo
próprio; não inferimos CIDE, direitos antidumping ou enquadramento por NCM. A falta
de detalhamento legal de um encargo deve ser resolvida com a contabilidade.

### Despesas vinculadas e totais contratados

As despesas começam no modo vinculado, com parâmetros editáveis da planilha:
- Seguro: `(FOB unitário × garrafas + frete em USD) × 0,3%`. Se o frete for
  informado em BRL, ele é dividido pelo câmbio negociado para essa base. O total
  do seguro em USD é arredondado a centavos antes de convertê-lo para BRL.
- Desembaraço/movimentação: US$136,50 por carga × câmbio.
- Serviços de armazenagem: US$100 por carga × câmbio.
- Despachante: US$250 por DI × 6 DIs × câmbio; honorários e quantidade são editáveis.
- Documentos: US$207 por carga × câmbio + R$1.544,91. A parcela em reais não é
  reconvertida. Origem US$250, Siscomex R$156,71, logística e AFRMM continuam
  editáveis em seus campos próprios.

Valores fixos por carga **não** escalam pela quantidade de garrafas. A referência
tem 20.640 garrafas; quando a quantidade difere em mais de 25% e ainda há valores
iguais aos do exemplo, o simulador avisa para revisar despesas e número de DIs.
Isso é um alerta de revisão, não uma fórmula para ratear automaticamente taxas.

Cada um dos cinco grupos pode ser substituído por **Total contratado**. O total
manual substitui integralmente a estimativa, nunca se soma a ela. Ambos os
conjuntos de entradas são preservados ao alternar modos. Campos de um modo
inativo não bloqueiam o cálculo; dependências inválidas do modo ativo mantêm
pendentes os totais dependentes. A troca de modo pede nova revisão das premissas.
Totais manuais iniciais são exemplos convertidos a R$5,15, não contratos confirmados.

### Leitura do resultado e alertas

Antes da tabela, o resumo mostra variação do caixa da carga, custo líquido por
garrafa e preço simulado por garrafa mantendo o mesmo markup ou margem. Resultados
pendentes nunca são descritos como economia. O preço informado pelo usuário
permanece uma referência separada.

O quadro de créditos reconcilia, em valores da carga:
`variação do custo líquido = variação do desembolso − variação dos créditos`.
Se um cenário não recupera créditos e o outro recupera, e os créditos efetivos
diferem, há aviso explícito: a diferença não decorre somente dos novos impostos.
Não igualamos recuperações nem concedemos crédito automaticamente.

Avisos âmbar também apontam ICMS de entrada zero com diferimento positivo e
benefício declarado sem os parâmetros de entrada/saída necessários. Avisos são
consultivos, distintos das pendências que impedem um resultado. Nenhuma alíquota
é corrigida por inferência. Vermelho continua reservado ao custo projetado acima
do preço atual informado. Financiamento, juros e prazo de aproveitamento dos
créditos não foram acrescentados.

## Motor

### Hoje

- II = VA × II%.
- IPI = (VA + II) × IPI%.
- PIS/Cofins = VA × respectivas alíquotas.
- Base do ICMS sem o próprio ICMS = VA + II + IPI + PIS + Cofins + encargos
  aduaneiros declarados.
- ICMS **nominal**: base acima ÷ (1 − ICMS%) × ICMS%.
- ICMS **efetivo**: base acima × carga efetiva%; não aplicar novamente por dentro.
- Com benefício declarado, a parcela diferida reduz o recolhido, não é isenção.
  A base de eventual crédito de ICMS deste simulador é somente o imposto recolhido.

### Projeção 2027

- IS = (VA + II) × IS%; **não** apenas VA.
- Base CBS/IBS = VA + II + IS + encargos tributáveis.
- CBS/IBS = base × respectivas alíquotas, **por fora**.
- Não se adicionam PIS/Cofins novamente à CBS/IBS.
- IPI residual é informado, não automaticamente zerado.
- Manter ICMS/benefício em 2027 é hipótese declarada de comparação, não garantia
  de vigência. A inclusão ou exclusão de CBS/IBS na base simulada de ICMS é uma
  opção explícita que exige revisão fiscal; não é selecionada automaticamente.

### Caixa, crédito e preço

Desembolso = VA + tributos recolhidos + encargos + despesas operacionais.
Custo líquido = desembolso − parcelas recuperáveis expressamente informadas.
Créditos não reduzem o caixa na importação nem representam recuperação imediata.
Juros/capital de giro e prazo de recuperação **não** são estimados.

Preço B2B utiliza o **mesmo** markup ou margem nas duas situações:
- Markup: alvo = custo × (1 + markup); dividir por (1 − encargos por dentro).
- Margem sobre a base de faturamento sem tributos por fora: dividir custo por
  (1 − margem − encargos por dentro). Margem não é markup.
- Encargos por dentro: ICMS efetivo de saída, comissão e, hoje, PIS/Cofins de venda.
- IPI é somado por fora ao preço calculado.
- No cenário 2027, CBS/IBS de venda são somados por fora, com base gerencial
  excluindo ICMS **nominal** destacado. Não se cobra IS novamente na saída.
- Denominador não positivo bloqueia só o preço; não apaga o desembolso válido.
- Benefício exige ICMS nominal da nota e carga efetiva de saída em campos distintos.
- O preço atual informado pelo usuário é uma referência separada. Não determina
  margem nem substitui o preço atual **calculado**.

O alerta crítico compara custo líquido projetado por garrafa e preço final atual
informado em BRL/garrafa. É conservador: não deduz impostos incidentes no preço
informado, não promete margem e só aparece com custo completo estritamente maior.

## Reconciliação da planilha original

Fixture sanitizada de referência: FOB US$2, quantidade 20.640 garrafas explicitada
no simulador, câmbio 5,15, frete US$5.650, seguro US$140,79, origem US$250,
II 0%, IPI 6,5%, PIS 2,1%, Cofins 9,65%, ICMS de entrada 0% explícito.
Siscomex convertido R$156,71; despesas operacionais R$11.553,94.
Créditos IPI/PIS/Cofins 100% **somente nesta fixture**; margem 50%,
ICMS saída 4%, IPI saída 6,5%, PIS/Cofins de saída 2,1%/9,65%.

| Resultado | Cache da planilha, sem arredondar por tributo | Motor, centavos por tributo |
|---|---:|---:|
| Valor aduaneiro | 243.702,0685 | 243.702,07 |
| Desembolso | 299.888,34550125 | 299.888,34 |
| Custo líquido | 255.412,718 | 255.412,72 |
| Venda total com IPI | 794.203,05013138 | 794.203,06 |
| Venda por garrafa | 38,47882994 | 38,48 |

Diferenças residuais são de arredondamento explícito, não de benefício presumido.
O arquivo mistura rótulos USD/EUR e litros/garrafas e contém células auxiliares
com erro. A indicação de margem da venda é chamada de markup na planilha:
o denominador revela que se trata de margem sobre faturamento. A base ICMS
auxiliar usa divisor fixo 0,82 e omite IPI; isso não foi propagado para operações
com ICMS nominal. O zero de ICMS no exemplo não constitui regra nacional.
A variante futura da planilha calcula CBS sobre VA sem IS; foi corrigida
explicitamente no motor, conforme a base legal e a fixture de cascata abaixo.

## Precisão, pendências e regressões

Valores usam decimal fixo de oito casas com BigInt. Cada tributo é arredondado
half-up para centavos; o preço total é calculado primeiro e sua apresentação por
garrafa é arredondada separadamente. Multiplicar preço unitário exibido pela
quantidade pode diferir do total por centavos acumulados — ele não é uma fatura.
Conversão para Number ocorre somente na apresentação, com limite de magnitude.

Campos vazios/incompletos/inválidos não equivalem a zero. O formulário mantém texto
cru para não deslocar o cursor nos teclados. Vírgula/ponto/milhar reconhecidos,
sem `parseFloat` parcial. `1.234` é ambíguo e pede correção explícita.
Um símbolo de moeda colado que diverge da moeda do campo bloqueia a entrada; não
converte nem remove silenciosamente essa divergência. País, NCM e fundamento do
II podem ser registrados como contexto local opcional, sem validar elegibilidade.
Quantidades são inteiras positivas; cotação é estritamente positiva.

Sem revisão das premissas, não há totais completos. Sem condição específica,
somente os resultados que dependem dela ficam pendentes. Sem preço informado,
não há alerta de inviabilidade. Base zero não gera percentual infinito.

Teste de cascata independente: VA 1.000, II 0, IS 11,6% = 116;
base CBS 1.116 × 11,3% = 126,108 → **126,11**.
Com II 100: IS 127,60; base CBS 1.227,60; CBS **138,72**.
Testes não enviam requests, não executam macros e não usam cadastros reais.
Execute `pnpm --filter @workspace/import-tax test`.
O teste DOM em `pnpm --filter @workspace/web run test:import-tax` exercita a edição
do componente web, expansão, troca de moeda, revisão e alerta com dados fictícios.
Não equivale a teste do navegador autenticado nem de teclado em aparelho nativo.

Não há persistência, cobrança, consumo de crédito de IA, nota fiscal ou troca de
plano. O acesso continua sob as permissões existentes do Mercado.
