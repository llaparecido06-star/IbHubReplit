# Arquivos SQL do ibhub — leia antes de usar

**A fonte da verdade é o banco no ar**, projeto Supabase `jbvzjjdecwzomucnmzsn` (nome: `idealibhub`).
Os `.sql` desta pasta (e de `/sql`, `/migrations`, `/supabase`) são **histórico**, aplicados à mão no
SQL Editor. Não há ferramenta que os reaplique em ordem, e vários não batem com o banco real.

Exemplo verificado em 09/12/2026: os arquivos criam 10 tabelas sem `ENABLE ROW LEVEL SECURITY`
(`corporate_*`, `bi_reveal_*`, `article_views`...), mas no banco real todas têm RLS ligado.
Quem recriar o banco a partir destes arquivos terá um banco **menos seguro** que o de produção.

## Como trabalhar
- Para saber o estado atual, consulte o banco (`list_tables`, `pg_get_functiondef`...), não os arquivos.
- Toda mudança nova vira um arquivo numerado aqui **depois** de aplicada, com a primeira linha dizendo
  "Já aplicada no projeto idealibhub".
- `schema.sql` parou em ~v80: não o use como referência.
- A numeração não é linear (existem v202–v204 e também v223, de origens diferentes): use a data de
  aplicação no banco, não o número, para saber a ordem.

## Segurança de funções (v202–v204)
- Funções `SECURITY DEFINER` do schema `public` só podem ser executadas por `service_role` (a API).
  Exceções: as listadas na v202 (chamadas pelo app logado e usadas em políticas RLS).
- Novas funções não nascem abertas (`ALTER DEFAULT PRIVILEGES` na v202). Se o app precisar chamar uma
  direto, faça `GRANT EXECUTE ... TO authenticated` e valide `auth.uid()` dentro dela.
- Toda função deve fixar `search_path` (v203).
