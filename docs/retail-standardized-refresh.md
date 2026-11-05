# Atualização padronizada Retail

## Escopo autorizado

Em 05/11/2026, o responsável identificou o consolidado recebido como SCANTECH
e autorizou **substituir todo o consolidado**, independentemente das origens
legadas. Na mensal, autorizou substituir setembro e adicionar outubro de 2026.
Essa autorização é desta entrega, não uma rotina automática de novas cargas.

Os períodos permanecem separados. A consulta padrão continua no consolidado
de 24 meses; o pedido explícito de atualização mensal usa outubro de 2026.
Não foi implementada comparação temporal nova nem modificada a cobrança.

## Arquivos e verificação

Os scripts estão em `scripts/src/`:

- `prepareRetailRefresh.py`: leitura CSV/XLSX sem dependências adicionais,
  verificação de período, código completo, duplicidade mensal e coerência de
  métricas. Não conecta ao banco. Valores mensais são preservados, não
  reconstruídos a partir do faturamento.
- `importRetailRefresh.mjs`: prévia somente leitura por padrão; escrita requer
  `--apply --approved-sha256 <hash-exato-do-arquivo-preparado>`. Confirma a
  identidade do Supabase externo usado pelo aplicativo e verifica TLS.
- `testPrepareRetailRefresh.py` e `testImportRetailRefresh.mjs`: fixtures sem
  contas reais, cobrindo mapeamento, unidade incorreta, código abreviado,
  repetição da carga, falhas e rollback.

A preparação desta entrega espera 31.695 registros consolidados, 5.223 de
setembro e 4.397 de outubro. Os limites e períodos são intencionalmente fixos:
uma futura entrega precisa de uma nova prévia e autorização, não do
reaproveitamento cego do comando de escrita.

### Execução na raiz do workspace

```sh
python scripts/src/testPrepareRetailRefresh.py
node --test scripts/src/testImportRetailRefresh.mjs

python scripts/src/prepareRetailRefresh.py \
  --consolidated <csv-revisado> --monthly <xlsx-revisado> \
  --output generated-artifacts/retail-refresh/<carga>/prepared.json

node scripts/src/importRetailRefresh.mjs \
  --input generated-artifacts/retail-refresh/<carga>/prepared.json
```

A saída da prévia informa o hash do arquivo preparado; só use `--apply` depois
da revisão e da autorização do escopo correspondente.

## Garantias da troca

- Backup comprimido, com criação exclusiva, permissões restritas, sincronização
  em disco e hash verificado **antes da primeira alteração**.
- Backup e recibo em `generated-artifacts/retail-refresh/`, excluído do Git e
  da publicação. Não é um relatório público. Para retenção fora do workspace,
  use o processo de backup da operação; a cópia local não é garantia de DR.
- DDL aditivo, staging, exclusão e inserção na mesma transação serializável.
- IDs internos novos e únicos no consolidado; o ID original fica em `ID FONTE`,
  pois a fonte contém ID repetido.
- Comparação exata de todas as linhas gravadas com o staging, incluindo
  multiplicidade; verificação de preservação dos demais meses e de ACL/RLS.
- A mensal está no `supabase_realtime` sem chave primária. A migração configura
  `REPLICA IDENTITY FULL` para permitir substituição, preservando a publicação.
  A tentativa inicial sem essa configuração foi revertida integralmente.
- Nenhuma escrita em conversas, planos ou carteiras; nenhuma pesquisa paga.

Os campos novos foram armazenados sem remover os nomes físicos já usados
pelas consultas. A IA utiliza região, DOC, uva, classificação de espumante e
formato da embalagem em filtros, rankings e continuação de recorte, sempre
nas colunas próprias da fonte selecionada. Empresa permanece a empresa
cadastrada pela fonte, sem comprovar seu papel como produtor ou exportador.
Comparações temporais ainda exigem implementação própria; não se deve
usar a atualização cadastral para inferir variação de vendas.

A cobertura de região/DOC/uva pode ser parcial. Rankings dessas dimensões
excluem marcadores sem informação e identificam a cobertura e o denominador
dos classificados. Os grupos de estilos não são uniformes: a mensal reúne
classificações como BRUT / EXTRA-BRUT, enquanto o consolidado contém
classificações distintas. O rótulo original deve permanecer completo.

## Qualidade e proveniência

- O CSV mistura campos Windows-1252 e campos UTF-8. A preparação decodifica
  cada campo a partir dos bytes, sem substituir caracteres inválidos
  silenciosamente nem inventar nomes.
- Métricas ausentes do consolidado são armazenadas como nulas, nunca zero.
  Faturamento negativo e divergências de volume/C9L da fonte não são corrigidos;
  ficam indicados na prévia e sujeitos aos filtros de qualidade existentes.
- Códigos completos não comprovam identidade comercial ou unidade de venda.
  Permanecem os controles de conflito e as exclusões de GTIN-14 não comprovado.
- Não há soma de observações mensais com o consolidado nem alteração automática
  dos dados cadastrais por EAN isolado.
