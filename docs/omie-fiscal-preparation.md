# Preparação fiscal Stripe → Omie

O responsável confirmou em 04/11/2026 o uso do cadastro fiscal existente,
validado pela contabilidade. Isso é uma confirmação humana, não uma validação
tributária da API. Nenhuma alíquota ou classificação é inferida ou alterada.

## Escopo

- Uma ordem de serviço por pagamento confirmado da conta Stripe nova, somente
  depois de o financeiro automático estar concluído.
- Exclusivamente novas vendas após o corte nominal já existente. A migração
  não faz backfill, não ativa a automação e não prepara os lotes históricos.
- O cadastro aprovado é consultado antes da criação; mudanças nos códigos,
  alíquotas ou retenções interrompem a preparação para revisão.
- OS na primeira etapa, sem vínculo com contrato recorrente, sem envio de
  cobrança/e-mail e com `cNaoGerarFinanceiro=S` em todos os itens.
- Mensal, anual integral e avulso usam o bruto efetivamente capturado.
- Não há chamada de emissão, faturamento, mudança de etapa, criação de contrato,
  cobrança, transferência bancária ou alteração de benefícios.
- A equipe revisa e emite a nota dentro do Omie. “OS preparada” não significa
  nota emitida ou nota validada pela prefeitura.

## Segurança e recuperação

A conclusão financeira e a intenção fiscal entram na mesma transação SQL.
O job fiscal é separado: sua falha não desfaz a liberação do plano nem a
conclusão financeira. A identidade combina conta Stripe, fingerprint fiscal
Omie e pagamento, compartilhando o ledger financeiro.

Antes da OS, revalidam-se captura, reembolso/contestação, empresa, cliente,
valor, tipo de compra e cadastro fiscal. Documento ausente, país estrangeiro
ou incerto, contrato manual não suspenso/cancelado ou OS manual parecida
exigem revisão. Ausência só é estabelecida com paginação completa.

Uma lease única impede dois criadores. A intenção de gravação é persistida
antes de chamar o Omie. Em resposta incerta, a referência determinística deve
ser reconciliada; sem prova de criação, uma tentativa já marcada nunca é
reenviada automaticamente. Uma OS encontrada só é aceita após conferir
cliente, valor, serviço, etapa, ausência de faturamento, ausência de financeiro
e ausência de envio de cobranças.

Leitura exige `finance.read`; recuperação exige também `finance.manage`,
o aprovador original, frase explícita e solicitação idempotente. Pausa e
revogação impedem novas gravações. Uma chamada já autorizada pode terminar;
a evidência do retorno pode ser salva mesmo depois da pausa.

## Instalação e operação

Aplicar v218 no Supabase externo após v216/v217. Tabelas têm RLS e SELECT
apenas para service_role; mutações são RPCs service-only com validação nominal.
Não usar o banco Replit como substituto. Publicar API e web juntas antes de
ativar a automação pelo fluxo nominal já existente.

Administrativo → Financeiro → Prévia Omie mostra a preparação, revisão e
histórico sanitizado. Atualize o painel para acompanhar alterações no Omie.
Fila retida durante pausa exige recuperação explícita depois da retomada.
Esta integração não sincroniza o estado posterior de emissão da NFS-e.

A conciliação de repasses Stripe → banco continua separada e não implementada.
Saldo líquido na conta virtual Stripe não é depósito bancário comprovado.

## Verificação

Testes usam apenas fixtures, SDK/fetch falsos e PostgreSQL local temporário.
Nenhuma OS, contrato, nota, cliente ou pagamento real é criado nos testes.
