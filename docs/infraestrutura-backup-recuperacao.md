# Backup e recuperação do ibhub

## Objetivo

Esta política cobre os dados operacionais do ibhub e define como recuperar o serviço após exclusão acidental, corrupção, falha de fornecedor ou incidente de segurança.

### Metas aprovadas

| Fonte | RPO | RTO |
|---|---:|---:|
| Supabase Postgres | até 1 hora | até 4 horas |
| Supabase Storage | até 24 horas | até 4 horas |
| Replit App Storage | até 24 horas | até 4 horas |

- **RPO** é a quantidade máxima aceitável de dados perdidos.
- **RTO** é o tempo máximo para restabelecer o serviço.

## Estado encontrado em 10 de setembro de 2026

- Não existe rotina versionada de backup e restauração.
- Não existe evidência de restauração completa testada.
- O `schema.sql` não representa o schema atual.
- As migrations estão distribuídas em mais de uma trilha e não recompõem com segurança um banco vazio.
- O repositório não contém cópia recuperável dos usuários, mensagens, empresas, créditos, pagamentos ou arquivos enviados.
- O backup pontual de Retail não substitui uma política de continuidade.
- Backups gerenciados do Supabase cobrem o banco, mas não os objetos armazenados pelo Storage.
- O Replit App Storage é persistente e altamente disponível, mas não oferece versionamento ou restauração automática no painel.

## Inventário protegido

### Supabase Postgres

Inclui:

- Auth e perfis;
- conteúdo social, mensagens e conexões;
- empresas, eventos, artigos e marketplace;
- planos, créditos e registros de pagamentos;
- tabelas e RPCs da IA de Mercado;
- metadados do Supabase Storage;
- RLS, funções, triggers, grants e configurações mantidas no banco.

### Supabase Storage

Buckets identificados:

- `avatars`;
- `post-images`;
- `post-videos`;
- `post-pdfs`;
- `stories`;
- `chat-attachments`;
- `cvs`;
- `presentation-slides` e/ou `slides`;
- `article-covers`;
- arquivos de portfólio armazenados sob os caminhos usados pela aplicação.

O inventário deve ser confirmado trimestralmente no painel do Supabase, porque novos buckets podem ser criados pela aplicação.

### Replit App Storage

Usado para documentos privados e objetos processados pela IA de Mercado. A localização é definida pelas variáveis gerenciadas de Object Storage; valores e identificadores não devem constar neste documento.

### Fora do escopo de restauração direta

Stripe, RevenueCat, Brevo, Apple, Google/Firebase e OpenAI mantêm seus próprios registros. Após um incidente, os dados locais devem ser reconciliados com esses provedores, nunca sobrescritos sem conferência.

## Estratégia de backup

### 1. Supabase Postgres

Para cumprir RPO de uma hora:

1. Manter backups gerenciados do Supabase habilitados.
2. Habilitar **Point-in-Time Recovery (PITR)** no projeto de produção.
3. Configurar retenção PITR mínima de 7 dias, ou o maior período permitido pelo plano aprovado.
4. Manter uma exportação lógica independente e criptografada:
   - semanal: reter por 8 semanas;
   - mensal: reter por 12 meses.
5. Guardar a exportação fora do mesmo projeto Supabase.
6. Criptografar antes do envio e manter a chave de recuperação no gerenciador de Secrets, separada do arquivo.

Backups diários isolados podem perder até 24 horas e, sozinhos, não atendem ao RPO aprovado.

Documentação oficial:

- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/docs/guides/platform/clone-project

### 2. Supabase Storage

Como os objetos não estão incluídos no backup do banco:

1. Executar espelhamento incremental diário de todos os buckets para um destino independente.
2. Preservar o caminho completo, bucket, tamanho, tipo MIME, checksum e data da cópia.
3. Gerar um manifesto diário assinado ou protegido contra alteração.
4. Aplicar retenção:
   - diários: 30 dias;
   - semanais: 12 semanas;
   - mensais: 12 meses.
5. Manter exclusões em quarentena por 30 dias antes da remoção definitiva do backup.
6. Não considerar URLs públicas ou assinadas como backup.

### 3. Replit App Storage

1. Executar exportação incremental diária dos caminhos privados usados pela IA de Mercado.
2. Copiar os objetos para destino independente do bucket original.
3. Manter manifestos e checksums com a mesma retenção do Supabase Storage.
4. Não registrar URLs assinadas nos manifestos; registrar apenas caminhos lógicos e checksums.

Documentação oficial:

- https://docs.replit.com/features/data-and-storage/object-storage
- https://docs.replit.com/features/data-and-storage/data-recovery

## Destino independente

O destino ainda precisa ser escolhido. Deve cumprir:

- conta ou projeto separado da origem;
- criptografia em repouso;
- acesso somente para a função de backup;
- versionamento ou retenção imutável;
- logs de acesso;
- região compatível com requisitos legais;
- capacidade para restaurar sem depender do serviço de origem.

Não copiar backups para `attached_assets`, Git, disco local do deployment ou para o mesmo bucket de origem.

## Procedimento de recuperação

### Primeiros 15 minutos

1. Declarar o incidente e registrar o horário.
2. Identificar banco, Storage, aplicação ou credencial afetada.
3. Suspender operações de escrita quando continuar escrevendo puder ampliar o dano.
4. Preservar logs e não executar correções destrutivas.
5. Definir o último horário conhecido como íntegro.

### De 15 a 60 minutos

1. Escolher o ponto de restauração anterior ao incidente.
2. Confirmar que o ponto está dentro do RPO.
3. Preferir restauração para projeto isolado quando o tipo de incidente permitir.
4. Validar no banco restaurado:
   - Auth/perfis;
   - planos e créditos;
   - empresas e conteúdo;
   - mensagens;
   - tabelas da IA de Mercado;
   - funções, triggers, grants e RLS.
5. Não liberar usuários enquanto as verificações críticas falharem.

### De 1 a 3 horas

1. Restaurar os arquivos a partir do manifesto mais recente anterior ao incidente.
2. Comparar checksums e quantidades por bucket.
3. Reconciliar pagamentos e assinaturas com Stripe e RevenueCat.
4. Executar smoke tests:
   - login;
   - leitura e publicação de conteúdo;
   - mensagens;
   - upload e download;
   - IA de Mercado;
   - consulta e consumo de créditos;
   - administração.

### Até 4 horas

1. Liberar as escritas somente após validação.
2. Confirmar `/api/healthz` e `/api/readyz`.
3. Monitorar erros, latência e jobs.
4. Comunicar recuperação e eventual janela de perda.
5. Registrar ações pendentes e iniciar análise da causa.

## Critérios para restauração

### Exclusão ou corrupção limitada

- Preferir restauração seletiva em ambiente isolado.
- Copiar apenas registros ou objetos confirmados.
- Não substituir todo o projeto por um incidente localizado.

### Corrupção ampla ou exclusão do projeto

- Restaurar backup/PITR para projeto novo.
- Reconfigurar Secrets sem copiá-los para arquivos.
- Restaurar objetos por bucket e manifesto.
- Atualizar URLs e integrações somente depois dos testes.

### Credencial comprometida

- Preservar backups.
- Revogar e substituir a credencial.
- Revisar logs de acesso.
- Não restaurar credenciais antigas a partir de dumps.

## Teste de restauração

Executar trimestralmente e depois de qualquer mudança relevante na arquitetura.

O teste deve:

1. restaurar em ambiente isolado;
2. usar um ponto aleatório dentro da retenção;
3. restaurar uma amostra de cada bucket;
4. verificar checksums;
5. executar os smoke tests;
6. medir o RPO e o RTO reais;
7. apagar com segurança o ambiente temporário;
8. registrar resultado, falhas e responsáveis.

Nunca testar restauração sobrescrevendo diretamente a produção.

## Responsabilidades

| Função | Responsabilidade |
|---|---|
| Responsável pelo incidente | coordenação, decisões e comunicação |
| Responsável pelo banco | PITR, validação do schema e dados |
| Responsável pelos arquivos | manifestos, checksums e restauração dos buckets |
| Responsável pela aplicação | deploy, smoke tests e monitoramento |
| Responsável financeiro | reconciliação Stripe/RevenueCat |

Uma mesma pessoa pode exercer mais de uma função, mas cada incidente deve registrar explicitamente quem assumiu cada papel.

## Checklist de implantação

- [ ] Confirmar o plano atual do Supabase e a disponibilidade de PITR.
- [ ] Habilitar PITR com retenção mínima de 7 dias.
- [ ] Selecionar destino independente para backups lógicos e arquivos.
- [ ] Configurar exportação lógica semanal e mensal do Postgres.
- [ ] Configurar espelhamento diário de todos os buckets Supabase.
- [ ] Configurar espelhamento diário do Replit App Storage.
- [ ] Configurar checksums, manifestos e alerta de falha.
- [ ] Restringir acesso às cópias de backup.
- [ ] Executar o primeiro teste de restauração.
- [ ] Registrar RPO/RTO medidos.

## Baseline e migrations

Uma baseline canônica do schema de produção foi criada e validada em projeto
Supabase isolado em 10 de setembro de 2026:

- `artifacts/ibhub/supabase/canonical/00_prerequisites.sql`;
- `artifacts/ibhub/supabase/canonical/01_baseline.sql`;
- `artifacts/ibhub/supabase/canonical/02_platform_config.sql`;
- `artifacts/ibhub/supabase/canonical/migrations/`.

Os SQLs antigos e `schema.sql` permanecem apenas como histórico. Não devem ser
reaplicados por ordem lexicográfica. Backup/PITR continua sendo o mecanismo de
recuperação dos dados; a baseline reconstrói somente o schema e a configuração.