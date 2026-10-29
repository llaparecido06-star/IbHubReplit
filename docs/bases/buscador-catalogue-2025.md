# Buscador: referência de importações de 2025

## Escopo aprovado

Substituição dos três cadastros auxiliares pelo conteúdo do arquivo
`attached_assets/2025_1793297862918.xlsx`, não complementação com vínculos
antigos. A fonte contém 80.210 registros de janeiro a dezembro de 2025.
Não interpretar a data de importação ou `created_at` como período da fonte.

| Cadastro | Relações finais | Nomes distintos |
|---|---:|---:|
| `wine_imports` | 21.562 | 16.892 rótulos |
| `bi_exportadores` | 7.020 | 3.792 exportadores |
| `bi_importadores` | 7.062 | 727 importadores |

Os totais são relações cadastrais, não produtos únicos por EAN, vendas ou
volumes. O mesmo rótulo pode ter vários exportadores/importadores legítimos.

## Mapeamento

- Rótulos: `ROTULO` → `marca_completa`; `EXPORTADOR` → `exportador`;
  `IMPORTADOR` → `importador`; `PAIS ORIGEM` → `pais_de_origem`.
- Exportadores: `EXPORTADOR` → `name`; `PAIS ORIGEM` →
  `origem_exportador`; `IMPORTADOR` → `distribuidor`.
- Importadores: `IMPORTADOR` → `name`; `PAIS ORIGEM` → `pais`;
  `TIPO DE DISTRIBUIÇÃO` → `segmentos`; `EXPORTADOR` → `exportador`.

O país mantém a semântica histórica de origem do vinho no catálogo; **não
afirma a sede jurídica do exportador**. Não substituir por `PAIS AQUISICAO`,
que diverge em parte dos registros. Não usar a descrição aduaneira detalhada
como nome de rótulo nem inferir produtores a partir de exportadores.

Campos financeiros da planilha não foram importados. Produtores nacionais,
perfis, carteiras, registros de uso/revelação e dados financeiros não fazem
parte desta troca. Outros consumidores do mesmo catálogo passam a observar
seus novos vínculos; isso não equivale a recarregar bases analíticas.

## Execução segura

```sh
python scripts/src/prepareBuscador2025.py \
  attached_assets/2025_1793297862918.xlsx /tmp/buscador-2025.json
node --test scripts/src/replaceBuscadorCatalogue.test.mjs
node scripts/src/replaceBuscadorCatalogue.mjs --mode=check \
  --source=attached_assets/2025_1793297862918.xlsx --staging=/tmp/buscador-2025.json
# Somente com autorização explícita para substituir:
node scripts/src/replaceBuscadorCatalogue.mjs --mode=apply \
  --source=attached_assets/2025_1793297862918.xlsx --staging=/tmp/buscador-2025.json
```

A operação confere o projeto Supabase externo, TLS com CA oficial, SHA-256
do arquivo, ano, contagens revisadas e contrato das tabelas. Os scripts são
específicos deste arquivo: não reutilizar seus limites fixos em outra carga.

A substituição é transacional, com bloqueio de escritas concorrentes nos três
cadastros. Preserva IDs e datas dos vínculos equivalentes, remove relações
ausentes e duplicações equivalentes e não reutiliza IDs removidos. Confere o
conteúdo final e hashes dos dados protegidos antes de confirmar.

## Cópia de segurança

Os registros anteriores, incluindo IDs e datas, ficam como dados estruturados
em `ibhub_catalogue_backups.snapshots`, no mesmo banco externo, com origem,
hash do arquivo e contagens. O snapshot é verificado antes da substituição.
Não contém credenciais. O esquema não é público nem acessível por `anon`,
`authenticated` ou `service_role`; recuperação exige acesso SQL do proprietário.

Não há relatório ou endpoint público de backup. É uma cópia para desfazer a
troca do catálogo, não substitui o backup de recuperação de desastre do banco.
Qualquer restauração exige prévia e autorização, para não descartar edições
administrativas realizadas após a carga.

## Leitura do catálogo

As listas de importadores e exportadores agora percorrem todas as páginas
filtradas do provedor antes de agrupar entidades e aplicar a paginação da UI.
Ordenam por nome e ID e rejeitam leitura incompleta, contagem instável ou
duplicação entre páginas, em vez de retornar um total silenciosamente truncado.

Validação realizada: regressões SQL isoladas de backup, permissões, repetição,
IDs, rollback e proteção das carteiras; nove fixtures da paginação; checagem de
tipos; leitura real das 7.020 relações de exportadores pelo provedor e buscas
de novos rótulos diretamente na fonte, sem consumir créditos.

Os dados foram aplicados no banco externo. A melhoria de paginação do código
da API exige republicação; a carga de dados não depende dessa publicação.
