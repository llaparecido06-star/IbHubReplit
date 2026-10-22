# Contrato proposto de evidência de unidades Retail

Este documento descreve critérios de revisão. Não autoriza inclusão de códigos,
alteração de fontes, recálculo de métricas, modificação de créditos ou bloqueio de cargas.

## Escopo e acesso

O diagnóstico está em **Administração → Cobertura Retail**,
`/admin/retail-cobertura`, protegido pela permissão nominal
`admin.market_ai_audit` (ou super-admin). O GET autenticado correspondente retorna
somente evidências de cadastro, contagens e fingerprints; não publica relatórios,
preços, vendas, dados pessoais ou credenciais. Não há operação de aprovação.

## Separação das fontes e períodos

- Cada valor de FONTE suportado no consolidado é avaliado isoladamente.
- O consolidado de 24 meses não tem detalhe mensal nem baseline de uma versão
  histórica verificável. Não substituir essa ausência pela tabela mensal.
- Na tabela mensal, selecionar períodos da mesma fonte e versão do contrato.
  Uma comparação exige leituras completas, períodos identificados, dados e
  baseline anterior. Contratos diferentes ou leituras indisponíveis não geram deltas.
- Diferenças de linhas, descrições ou códigos são diferenças de **qualidade
  estrutural**; não são variação de vendas, participação ou volume, nem comprovam
  painel de lojas idêntico.
- Sem manifesto da carga não se certifica uma leitura transacional imutável.
  O diagnóstico detecta discrepância de contagens entre índice e detalhe mensal,
  mas uma substituição concorrente com igual número de linhas pode não ser detectada.

## Proposta por fonte

As fontes SCANTECH e VAREJO exigem atestados separados. O nome `GARRAFAS` da
coluna física não comprova que a quantidade represente garrafas individuais:
há embalagens comerciais de diferentes tamanhos. A coincidência aritmética
entre quantidade × tamanho e litros também não prova a unidade do preço.

Para **cada fonte**, solicitar documento verificável que estabeleça:

1. Identificador e versão da carga, procedência e código integral.
2. Identidade comercial compatível em todas as observações do código na fonte.
3. Embalagem individual ou caixa; número de unidades, ml por unidade e ml totais.
4. Unidade representada por `GARRAFAS`: garrafa, caixa ou outra equivalência.
5. Unidade representada por `PRECO RETAIL`, independentemente da unidade de quantidade.
6. Vínculo entre o atestado e o fingerprint das evidências revisadas.

Um código de 14 dígitos com dígito verificador correto não comprova cadastro GS1,
conteúdo, unidade comercial ou equivalência com um EAN-13. Não remover dígitos
nem preencher zeros para unir identidades.

### Caixa

Indicação explícita de caixa e multiplicidade verificável na descrição;
unidades × ml por unidade deve coincidir com o tamanho declarado da embalagem.
Exemplo fictício: `CAIXA 6 X 750ML`, tamanho total `4500 ml`.
Sem declaração da unidade de quantidade **e** preço, não propor inclusão.

### Garrafa

Indicação explícita de embalagem individual e volume coerente com o tamanho
declarado. Não inferir embalagem individual pela ausência da palavra “caixa” ou
pelo indicador do GTIN. Também exige atestado de quantidade e preço.

### Ambiguidade ou conflito

Bloquear somente a **proposta de inclusão**, não a carga: ausência de evidência,
descrições incompatíveis, tamanho incoerente, atestado de outra fonte/código,
versão ou fingerprint diferente. Não escolher uma observação arbitrariamente.

## Situação operacional

Não há atestados de unidades habilitados no leitor administrativo. A validação
de atestados existe como contrato puro testável com fixtures; não lê aprovações
do cliente e não altera os validadores de consultas da IA.
Qualquer habilitação futura em rankings requer autorização e implementação
separadas, com análise das métricas na unidade comprovada. Não reutilizar
preços/quantidades de outra embalagem nem combinar métricas do consolidado e mensal.

## Contagens e limites

- Motivos podem se sobrepor: não somar exclusões por motivo.
- Linhas sem descrição incluem observações que poderiam ser complementadas por
  outra observação compatível; grupos sem descrição não têm descrição recuperável.
- Cobertura é estrutural, antes dos filtros numéricos e do recorte de uma pesquisa.
- Todos os grupos GTIN-14 são investigados; mostrar até 100 detalhes por fonte,
  com contagens integrais e tamanho da amostra explicitados.
- Leituras paginadas têm prazo de 60 segundos e limite de 100 mil linhas por
  varredura; exceder limite/falhar não produz contagem parcial apresentada como completa.
- A indisponibilidade é exibida separadamente de uma fonte vazia ou da ausência
  de baseline. Nenhum snapshot é persistido para fabricar histórico.
