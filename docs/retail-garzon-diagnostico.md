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

A validação atual recusa o conjunto A por inteiro. Por isso a resposta mostra
somente o registro do conjunto B; **não significa que a base tenha apenas um
SKU da Garzón**. Os 20 registros descritos do conjunto A não são apresentados
como um ranking completo quando os demais não podem ser identificados.

## Tratamento nesta alteração

- Preservar a recusa conservadora: sem inventar nomes ou corrigir a fonte.
- Antecipar o aviso de resultado parcial, antes da lista.
- Para pedidos de SKU/SKUs, mostrar descrição completa cadastrada e EAN,
  com ordem decrescente de volume vendido, salvo métrica explicitamente pedida.
- Preservar filtros, evidência, plano executado e ordenação entre fontes sem
  unificação. Pedidos genéricos de produtos mantêm seu padrão anterior.
- Não exibir volumes ou faturamento absolutos. A ordenação por volume segue
  a medida de vendas em garrafas já usada pelo ranking Retail, não preço.
- Informar truncamento quando o total validado ultrapassar o limite de exibição.

Para liberar o conjunto A, será necessário validar as descrições desses três
EANs com a fonte responsável e autorizar uma correção específica. Esta
investigação não executou essa correção.
