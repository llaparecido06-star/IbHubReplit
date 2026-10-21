# Consultas de produtos Retail

## Contrato confirmado e decisão de apresentação

O inventário somente leitura de 19/10/2026 confirma `SCANTECH` e `VAREJO` como
valores de `FONTE` na mesma tabela `market_brasil_retail`, não como tabelas
separadas. Valores desconhecidos ou ausentes não são atribuídos a nenhuma delas.

Em 21/10/2026, o responsável confirmou explicitamente: **“Ranking único por
faturamento ou volume, mantendo registros separados”**. Essa decisão substitui
a proposta inicial de dois rankings e de limite por fonte.

A busca e a validação continuam isoladas por fonte, mas os registros válidos
entram numa única ordenação. O Top N é aplicado **uma vez, após essa ordenação**.
Preço crescente/decrescente permanece disponível quando solicitado. Não há soma,
deduplicação ou média entre fontes, nem mesmo para o mesmo EAN. Cada registro
mantém descrição, preço, embalagem e classificação próprios. Faturamento e volume
absolutos são usados apenas internamente para ordenar, sem divulgação.

## Integridade e disponibilidade

- Seleção paginada e evidência completa por fonte + EAN, sem filtros capazes de
  esconder observações conflitantes do mesmo produto.
- A evidência de identidade é validada antes de reaplicar o recorte e consolidar
  observações compatíveis do mesmo EAN **dentro da mesma fonte**.
- Limites seguros de registros e prazo independente por fonte; atingir esses
  limites não comprova completude.
- Conflito interno, descrição inteiramente ausente ou evidência inconclusiva
  recusam todo o conjunto correspondente. Não se elimina apenas o SKU problemático
  para apresentar um ranking aparentemente completo.
- Dados válidos do outro conjunto continuam disponíveis. Cobertura limitada
  distingue ausência de registros, falha técnica e identificação inconclusiva.
- Nomes dos fornecedores e colunas internas não entram na resposta. Quando um
  aviso precisa identificar o conjunto indisponível, usa “Conjunto A” ou
  “Conjunto B”, com associação interna estável.

Nenhum desses controles corrige a fonte, inventa aliases, interpreta caixa como
garrafa, corta códigos, amplia o suporte a GTIN-14 ou comprova independência dos
períodos/snapshots. Os rankings agregados de marcas/categorias permanecem fora
dessa mudança.

## Plano, histórico e cobrança

Uma chamada de produto representa uma única pesquisa, com política de consulta
das duas fontes no plano imutável. O recibo registra estado e EANs resultantes de
cada tentativa, vinculados ao bloco lógico. Entrega válida de qualquer conjunto
segue um único commit atômico de resposta, uso e débito. Ausência total de dados,
recusa total ou falha total não debita. Blocos obrigatórios de uma comparação
continuam separados: disponibilidade parcial entre fontes não falsifica o
sucesso de outro bloco.

A resposta persistida é a formatação do servidor, não a síntese do modelo.
Acompanhamentos recuperam o recorte da sessão pertencente ao usuário. Uma
repetição com os mesmos identificadores de turno/plano recupera a resposta já
gravada antes da barreira de saldo, sem consultar novamente nem debitar outra vez.

## Verificação sem dados pagos reais

Fixtures unitárias e HTTP cobrem o conflito cruzado original, conflitos internos,
descrições ausentes, evidência paginada/inconclusiva, disponibilidade de cada lado,
ordenadores, filtros, Top N único, preços médios, caminhos determinísticos,
acompanhamentos e repetição idempotente. Nenhum registro original, saldo,
histórico antigo ou recibo antigo é alterado para essa verificação.
