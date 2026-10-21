# Diagnóstico Retail — Garzón

Verificação de 21/10/2026, diretamente no Supabase externo da aplicação.
Transação somente leitura, sem usar o endpoint da IA, consultar contas,
alterar registros, reescrever históricos ou consumir créditos.

## Causa confirmada do resultado parcial

No recorte de marca Garzón:

- **Conjunto A:** 23 registros; 20 com descrição e 3 sem descrição.
- **Conjunto B:** um registro com descrição, EAN **7730951080471**,
  `VINHO TINTO URUGUAIO GARZON ESTATE TANNAT DE CORTE GARRAFA 750ML`.
- O EAN desse registro também aparece no conjunto A. É proveniência distinta,
  não motivo para somar, deduplicar ou misturar as duas observações.

Os três registros sem descrição têm os seguintes EANs:

| EAN | Campo ausente |
|---|---|
| 7896196073873 | DESCRICAO COMPLETA |
| 7896196065977 | DESCRICAO COMPLETA |
| 7896196073880 | DESCRICAO COMPLETA |

Não foi encontrado outro registro do mesmo EAN dentro do próprio conjunto A
que pudesse fornecer uma descrição compatível. O conjunto B retornado também
não contém esses três EANs. Não há base para completar seus nomes por inferência.

A validação anterior recusava o conjunto A por inteiro. Por isso a resposta mostrava
somente o registro do conjunto B; **não significa que a base tenha apenas um
SKU da Garzón**.

## Tratamento nesta alteração

- Nas listagens de produtos/SKUs, preservar os registros com descrição e
  identidade validadas, isolando apenas os EANs inteiramente sem descrição.
  O conjunto A pode contribuir com seus 20 registros identificados, sem inventar
  nomes para os três pendentes. A lista continua explicitamente parcial.
- Conflitos de identidade, ambiguidade de descrições, EAN inválido, evidência
  incompleta e falhas técnicas continuam bloqueando o respectivo conjunto.
  Médias e outras agregações mantêm sua validação estrita.
- Antecipar o aviso de resultado parcial, antes da lista.
- Para pedidos de SKU/SKUs, mostrar descrição completa cadastrada e EAN,
  com ordem decrescente de volume vendido, salvo métrica explicitamente pedida.
- Preservar filtros, evidência, plano executado e ordenação entre fontes sem
  unificação. Pedidos genéricos de produtos mantêm seu padrão anterior.
- Não exibir volumes ou faturamento absolutos. A ordenação por volume segue
  a medida de vendas em garrafas já usada pelo ranking Retail, não preço.
- Informar truncamento quando o total validado ultrapassar o limite de exibição.

Para incluir também os três EANs pendentes, será necessário validar suas descrições
com a fonte responsável e autorizar uma correção específica. Esta
investigação não executou essa correção.
