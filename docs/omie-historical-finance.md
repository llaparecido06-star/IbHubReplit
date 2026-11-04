# Importação histórica Stripe novo → Omie

## Disponibilização

A migração aditiva `supabase/migrations/v216_omie_historical_finance.sql` pertence
ao Supabase externo da aplicação, nunca ao banco gerenciado Replit.
Aplicar somente depois dos testes e da conferência do projeto de destino.
Nenhum dado financeiro é importado pela migração. As tabelas têm RLS habilitada,
sem acesso para anon/authenticated; somente a API com service role pode chamar
as funções. A fila persistente existente deve estar instalada.

Não há varredura nem automação de novas vendas nesta entrega. Somente um lote
explicitamente aprovado entra na fila de importação histórica.

## Operação

1. Administrativo → Financeiro → Prévia Omie. Gere uma leitura completa.
   Uma leitura tem de ter menos de 30 minutos para criar/aprovar o lote.
2. Selecione até 25 pagamentos do Stripe novo. Confira cliente Omie, origem,
   bruto, taxa, líquido, moeda, data e evidência fiscal.
3. A falta de documento no Stripe não significa cliente ausente no Omie.
   O cliente deve estar comprovadamente vinculado. Documento fiscal ausente
   ou apenas atual exige ciência explícita; não será criada nota.
4. País estrangeiro/desconhecido exige reconhecimento e justificativa.
   Lançamentos manuais de mesmo cliente/valor exigem revisão e justificativa.
   Vincule um título elegível existente ou explique por que os candidatos
   não representam esse pagamento. Uma referência financeira de outro
   pagamento não pode ser reutilizada.
5. Crie o rascunho e confira a seleção congelada. A aprovação requer
   `finance.read` **e** `finance.manage` nominais (ou super-admin) e a
   confirmação explícita `IMPORTAR LOTE`.
6. Antes da execução, o servidor lê novamente os fatos dos provedores e do
   cadastro, verifica a identidade Stripe, o fingerprint fiscal Omie,
   categorias, conta virtual ativa e boleto/Pix/cobrança desabilitados.
   Mudança dos fatos exige revisão, não aceitação silenciosa.

## Efeitos permitidos

- Título único de receita pelo bruto, em Serviços Prestados.
- Recebimento do bruto na carteira virtual Stripe; **não** é depósito bancário
  nem conciliação automática do extrato.
- Despesa separada da taxa em Tarifas Bancárias, comprovada como natureza
  de despesa, na mesma carteira virtual. Taxa zero não gera despesa.
- Sem nota, boleto, Pix, cobrança, transferência, alteração de plano, crédito,
  assinatura ou inclusão da conta Stripe antiga.

## Falhas e recuperação

A aprovação reserva o pagamento e enfileira o trabalho em uma só transação.
Há exclusividade por pagamento e por título vinculado, mais uma lease com
token novo por execução. Cada etapa grava a intenção antes da chamada externa.
A permissão do aprovador é revalidada antes de cada escrita.

Um resultado HTTP favorável sem os campos de confirmação esperados não prova
sucesso. Título, recebimento e taxa possuem referências determinísticas
alfanuméricas dentro dos limites da API Omie.

Se uma resposta se perder, a recuperação procura a evidência correspondente
no provedor. Quando ela existe e confere, continua da próxima etapa; quando
o resultado continua incerto, mantém o lote em revisão, **sem repetir a
gravação**. Uma taxa manual parecida sem referência também impede a criação
automática de outra despesa.

Somente o aprovador original, ainda autorizado, pode solicitar
`RECUPERAR LOTE`. A recuperação também é idempotente por solicitação.
Uma lease ativa impede recuperação concorrente. Após interrupção do worker,
aguarde a lease expirar e use a recuperação explícita.
Não apague reservas nem zere flags de tentativa para forçar reenvio.

O histórico protegido conserva o autor, horário, decisão e checkpoints.
Erros persistidos usam códigos sanitizados, nunca credenciais, conteúdo bruto
de respostas ou relatórios públicos de clientes.

## Testes

Todos os testes financeiros usam fixtures e mocks. O teste SQL cria um
PostgreSQL temporário local, sem rede TCP, sem credenciais nem dados reais.
Não apontar testes para Supabase ou contas reais de Stripe/Omie.
