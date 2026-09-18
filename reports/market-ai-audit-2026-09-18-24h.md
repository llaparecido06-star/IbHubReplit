# Auditoria da IA de Mercado — últimas 24 horas

Período efetivamente analisado: **17 de setembro de 2026, 12:56 UTC, a
18 de setembro de 2026, 13:04 UTC**.

O recorte final contém **48 perguntas em 10 sessões**. A contagem preliminar era
49, mas uma interação saiu da janela móvel de 24 horas antes da extração
definitiva.

## Como a auditoria foi feita

- O histórico original foi consultado somente para leitura.
- Perguntas e contexto foram reproduzidos, na ordem de cada sessão, por uma conta
  técnica temporária com carteira própria.
- Nenhum crédito ou mensagem de conta real foi alterado.
- A conta, as sessões, as mensagens e os registros de crédito técnicos foram
  removidos ao final.
- O material usado na revisão foi sanitizado para remover emails, telefones,
  endereços de rede, documentos, tokens e identificadores.
- A avaliação combinou revisão semântica das respostas com verificações
  determinísticas de HTTP, débito, confirmação e identidade do turno pago.

## Resultado geral

| Verificação | Resultado |
|---|---:|
| Perguntas reproduzidas | 48 |
| Respostas HTTP 200 | 47 |
| Resposta HTTP 409 não comparável | 1 |
| Casos comparáveis | 47 |
| Semanticamente corretos | 45 de 47 |
| Falhas semânticas | 2 de 47 |
| Débitos na carteira técnica | 16 |
| Respostas sem débito | 32 |
| Confirmações pendentes sem débito | 16 |
| Respostas pagas com `turn_id` e `plan_hash` | 10 |
| Respostas pagas sem `turn_id` e `plan_hash` | 6 |
| Respostas vazias | 0 |

## Falhas reproduzidas

### 1. Limite 20 é reduzido para Top 15

**Casos pseudônimos:** 038 e 040.

O usuário pediu `top 20` e depois reforçou `limite: 20`. Nas duas vezes, a
confirmação apresentada pela API permaneceu em **Top 15**. Não houve débito,
porque as respostas ficaram corretamente no estado de confirmação.

**Impacto:** médio. A intenção explícita é alterada antes da consulta e o
resultado final, se confirmado, terá menos itens do que o solicitado.

### 2. Respostas pagas do modo Retail não devolvem a identidade auditável

**Casos pseudônimos:** 001 a 006.

As seis consultas Retail retornaram dados e descontaram um crédito cada, mas a
resposta HTTP não incluiu `turn_id` nem `plan_hash`. O caminho Retail usa o
commit pago atômico no servidor, porém descarta esses campos ao construir a
resposta enviada ao cliente.

**Impacto:** alto para auditoria e replay. O banco pode manter o vínculo interno,
mas o cliente não recebe a identidade necessária para repetir com segurança o
mesmo turno ou correlacionar resposta, plano e recibo.

O mesmo padrão de construção de resposta aparece nos caminhos Global e
Ideal360, embora o recorte reproduzido tenha exposto a falha apenas no Retail.

## Caso não comparável

**Caso pseudônimo:** 022.

Uma mensagem histórica de confirmação foi reproduzida depois de a pergunta
anterior ter sido executada diretamente pelo comportamento atual. Como não
existia plano pendente, a API respondeu 409 dizendo que a confirmação havia
expirado ou já fora usada.

Esse resultado não indica falha no fluxo atual: a interface atual não exibiria
um botão de confirmação após a resposta já executada. Ele é uma diferença
esperada ao reproduzir controles históricos contra regras novas.

## Créditos e recibos das sessões originais

No recorte original foram encontrados:

- 10 registros de consumo da IA de Mercado;
- 2 turnos pagos;
- nenhum dos 10 consumos com `paid_turn_id`;
- nenhum recibo dos dois turnos pagos com falha de pré ou pós-validação;
- nenhuma resposta paga vazia.

Todos esses registros originais são anteriores à aplicação das migrations
v181–v186 nesta data. Por isso, a ausência de `paid_turn_id` nesse histórico não
mede o comportamento posterior ao rollout.

Na reprodução feita após o rollout, houve 16 débitos. Dez respostas do fluxo
principal devolveram `turn_id` e `plan_hash`; as outras seis foram as respostas
Retail descritas acima.

## Conclusão

O comportamento semântico atual foi correto em **45 dos 47 casos comparáveis
(95,7%)**. Não houve resposta vazia, erro de ferramenta, falso “sem dados” ou
débito durante uma confirmação pendente.

Há dois defeitos atuais e reproduzíveis:

1. o limite explícito de 20 não é preservado;
2. os caminhos pagos Retail — e, pelo mesmo padrão de código, Global e Ideal360
   — não devolvem ao cliente a identidade do turno e do plano já criada no
   commit atômico.

O segundo ponto é o mais importante porque enfraquece o contrato de
idempotência e a rastreabilidade de respostas pagas, mesmo quando o registro
interno no banco é atômico.