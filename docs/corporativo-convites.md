# Corporativo — beneficiários e convites (fase 1)

> Esta descrição de reserva sem benefícios vale para contratos em rascunho.
> A etapa de [ativação manual](corporativo-ativacao.md) também permite convites
> em contratos ativos: o aceite libera a licença já provisionada, durante a
> vigência, sem gerar outra cota ou cobrar o beneficiário.

## Escopo

Contratos novos continuam como rascunhos. Convidar ocupa uma vaga; aceitar confirma
a reserva em nome do destinatário. **Nenhuma dessas ações ativa contrato,
assinatura, direitos, ciclo ou saldo**, nem altera planos ou empresas legadas.

CRM: `admin.crm_companies` **e** `finance.read` para consulta; `admin.crm_companies`
**e** `finance.manage` para convidar, reenviar ou cancelar. Não inferir consulta
financeira da permissão de gestão. O superadministrador mantém seu acesso.

O CRM mostra vagas, convites pendentes/expirados e reservas confirmadas. Reenvio
mantém o endereço original e exige intervalo de 60 segundos. Troca de endereço
exige cancelamento e novo convite. Convite pendente, mesmo expirado, ocupa a vaga
até cancelamento ou reenvio; isso evita prometer a mesma licença para duas pessoas.
Aceites não podem ser cancelados como se fossem convites pendentes; substituição
de beneficiário e redistribuição pertencem à fase posterior.

O convite vale por até sete dias, limitado à data final do contrato. Não mudar o
plano nem reduzir vagas convidadas sem antes cancelar os convites correspondentes.
Convites cancelados permanecem como evidência, inclusive após redução de vagas.

## Destinatário

Web: `/convites-corporativos`, também acessível pela Minha Conta.
Aplicativo: `/corporate-invitations`, acessível pela tela de assinatura e push.

O link não contém token nem concede acesso. O destinatário deve entrar/criar conta
com o endereço convidado e confirmá-lo no Auth. O servidor e o banco conferem a
identidade da sessão e o e-mail atual confirmado no aceite; nunca recebem
identidade/plano do cliente como prova. A tela mostra apenas empresa, nome do plano,
licença e expiração, nunca condições financeiras ou contatos do contrato.

## Integridade e avisos

Uma transação grava convite/reserva, nova revisão, autor/ação/horário e outbox.
Erros ao enfileirar revertem tudo. Lock do contrato, exclusividade da vaga e do
e-mail pendente e vínculo corporativo exclusivo impedem sobrecontratação.
Repetição com mesma chave e conteúdo recupera o resultado; chave com conteúdo
diferente é conflito. O aceite não altera as condições negociadas.

E-mail pode ser enviado também para pessoas ainda sem conta. Push é somente para
destinatário cadastrado, com e-mail atual confirmado e dispositivo autorizado.
Idiomas: português, inglês, espanhol, francês e italiano; destinatário sem idioma
conhecido recebe português. Os handlers verificam convite/contrato/versão/expiração
antes do envio e suprimem avisos cancelados, aceitos, vencidos ou substituídos.

Fila persistente usa leases, retry e dead-letter existentes. Registro/enfileiramento
**não prova entrega**. Provedores externos são at-least-once: falha após aceitação
externa e antes do ACK pode repetir o aviso; não repete reserva, revisão nem créditos.
Histórico do contrato registra solicitação, não recibo de e-mail/push.

## Instalação e verificação

Aplicar explicitamente, uma única vez, no Supabase externo da aplicação:
`node scripts/src/installCorporateInvitations.mjs --apply`.
O instalador verifica destino e TLS, aplica v204 em transação e valida isolamento.
Não roda no build/boot; não cria convites nem dispara avisos para dados existentes.
Publicar API e web após o banco; aplicativo requer uma atualização para
disponibilizar a tela local, sem alterar a política de compras.
O push usa tipo próprio: o app atualizado abre a tela de convites; versões
anteriores abrem a rota existente de assinatura, sem tentar navegar para uma tela
que ainda não existe. O link no e-mail permite consultar o convite pela web.

Fixtures sem contas/provedores reais:

```
node scripts/src/testCorporateInvitationsSql.mjs
pnpm --filter @workspace/api-server exec vitest run src/__tests__/corporateInvitationsHttp.test.ts src/__tests__/corporateInvitationDelivery.test.ts src/__tests__/corporateFoundationHttp.test.ts
```

Próxima etapa: ativação manual, direitos e carteiras corporativas individuais.
Não ativar pelo aceite nem por publicação, renovação ou simples nome do plano.
