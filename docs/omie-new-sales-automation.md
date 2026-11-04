# Novas vendas Stripe → Omie

## Estado inicial e revisão final

A política `automatic_after_validation` é uma autorização comercial condicionada,
não um processo ativo. A migração aditiva instala o controle **desligado**.
Não há ativação por variável de ambiente, publicação, inicialização ou renovação.

Antes da ativação nominal no Administrativo → Financeiro → Prévia Omie:

- aplicar as migrações do importador histórico e da automação no Supabase externo;
- revisar o fluxo e gerar prévia completa com menos de 30 minutos;
- conferir a empresa Omie, o fingerprint fiscal confirmado pelo responsável e a
  identidade da conta Stripe nova; nome empresarial não comprova mesmo CNPJ;
- conferir conta virtual Stripe ativa, boleto/Pix/cobrança desabilitados, receita
  Serviços Prestados e despesa Tarifas Bancárias;
- conferir o destino de produção e os eventos do webhook: `invoice.paid`,
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`.
  O servidor exige um único destino HTTPS habilitado em `/api/stripe/webhook`
  com esses eventos (ou `*`), fixa seu ID/hash de URL e revalida antes de executar.
  Isso não substitui a conferência humana do domínio ou comprova entrega.

Ativação/retomada exigem confirmação explícita do fluxo revisado e frase digitada.
`finance.manage` não implica `finance.read`: ambas são necessárias, salvo super-admin.

## Corte e pagamento confirmado

O primeiro corte é fixado pelo relógio do banco, arredondado para o próximo segundo.
Somente eventos autenticados da conta nova em modo live e criados a partir do corte
entram na fila. O worker consulta o pagamento no Stripe e exige captura real,
sucesso, valor positivo e criação também a partir do corte. Evento reentregue
não torna pagamento antigo uma venda nova.

O identificador canônico é o **charge** da conta Stripe nova, com o fingerprint
fiscal Omie. Mensal, anual integral (recorrente ou pagamento único) e pacote avulso
usam o bruto capturado integral. Não há divisão do anual em parcelas mensais.
Um checkout não pode inferir a fatura atual de uma assinatura antiga.

## Benefícios e fila

A liberação de plano/créditos continua no processamento Stripe existente.
Depois dos benefícios, o servidor registra uma intenção financeira em outbox
transacional, sem chamar o Omie. Se esse registro falhar, responde para o Stripe
reenviar o evento, preservando a conclusão/idempotência dos benefícios. A ramificação
de eventos já processados também tenta recuperar o diário financeiro.

O mesmo ledger, referências e checkpoints do importador histórico são reutilizados.
Uma reserva histórica nunca é aprovada ou executada pelo webhook. Concorrência de
checkout, fatura, lote e recuperação não permite reservar o mesmo pagamento duas vezes.

## Revisão, retry e dead-letter

Identidade incerta, cliente sem vínculo, documento histórico ausente, país
estrangeiro/desconhecido, entrada manual, reembolso ou contestação vão para revisão.
Não são criados clientes, notas, cobranças, estornos ou compensações automáticas.
Caso de reembolso pode apontar ao lançamento já concluído; não apaga sua evidência.

Indisponibilidade técnica e taxa ainda ausente têm até cinco tentativas pela fila.
Taxa ausente nunca equivale a zero. Toda tentativa retoma o importador compartilhado,
que procura a evidência no provedor antes de repetir qualquer etapa. Se uma escrita
continua incerta e sem prova suficiente, ela **não** é reenviada. Ao esgotar tentativas,
o caso e o job ficam em dead-letter para recuperação nominal explícita.

Pausa bloqueia novas etapas; chamada externa já autorizada pode terminar.
Eventos recebidos durante a pausa ficam retidos. Retomada preserva corte/epoch e
não reprocessa automaticamente retidos ou dead-letter. A recuperação mantém a mesma
identidade e depende da autorização atual e, para lote já aprovado, do aprovador original.

Os estados e códigos sanitizados ficam na área protegida. Não registrar tokens,
segredos, payload bruto, documentos fiscais ou conteúdo pessoal em logs/erros.
O recebimento é na carteira virtual, não um depósito/repasse bancário comprovado.

## Validação

Fixtures/mocks cobrem permissões, repetição, concorrência, corte, reservas históricas,
captura, anual/pacotes, taxa indisponível, reembolsos, etapas incertas e fila.
O PostgreSQL de testes é temporário, local e sem rede TCP. A UI usa harness isolado
com serviços fictícios. Não apontar os testes para contas ou bancos reais.
