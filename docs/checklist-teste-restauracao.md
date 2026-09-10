# Registro de teste de restauração

Use uma cópia deste documento para cada exercício.

## Identificação

- Data:
- Ambiente isolado:
- Responsável pelo incidente:
- Responsável pelo banco:
- Responsável pelos arquivos:
- Ponto de restauração escolhido:
- Início:
- Término:

## Banco

- [ ] Backup ou PITR estava disponível.
- [ ] Restauração concluiu sem erro.
- [ ] Auth e perfis foram recuperados.
- [ ] Planos, créditos e pagamentos locais foram recuperados.
- [ ] Conteúdo, empresas e mensagens foram recuperados.
- [ ] Tabelas e RPCs da IA de Mercado foram recuperadas.
- [ ] RLS, grants, triggers e funções foram verificados.

## Arquivos

- [ ] Manifesto diário estava disponível.
- [ ] Uma amostra de cada bucket foi restaurada.
- [ ] Checksums coincidiram.
- [ ] Arquivos privados continuaram privados.
- [ ] URLs públicas e assinadas funcionaram conforme esperado.
- [ ] Documentos da IA de Mercado foram recuperados.

## Aplicação

- [ ] Login.
- [ ] Feed e publicação.
- [ ] Mensagens e anexos.
- [ ] Upload e download.
- [ ] IA de Mercado.
- [ ] Créditos.
- [ ] Administração.
- [ ] `/api/healthz`.
- [ ] `/api/readyz`.

## Resultado

- RPO medido:
- RTO medido:
- Meta de RPO atendida: sim / não
- Meta de RTO atendida: sim / não
- Dados perdidos:
- Falhas encontradas:
- Correções necessárias:
- Próximo teste: