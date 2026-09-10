# Migrations futuras

Toda mudança nova de schema deve ser criada aqui com nome:

`YYYYMMDDHHMMSS_descricao_curta.sql`

Regras:

- uma migration nunca é editada depois de aplicada;
- incluir grants e RLS na mesma mudança da tabela/function;
- `CREATE OR REPLACE FUNCTION` deve ser seguido dos grants explícitos;
- não incluir dados fictícios;
- registrar dados de configuração idempotentes em migration própria;
- validar primeiro em ambiente isolado.