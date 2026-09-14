# Auditoria da IA de Mercado — 47 interações

Período analisado: 11 a 14 de setembro de 2026.

Foram cruzados o histórico integral das conversas, respostas, filtros finais das
sessões, intenções validadas, recibos de pré e pós-consulta e registros de
consumo de crédito. Identificadores de sessão e dados pessoais foram removidos.

## Resultado geral

| Classificação | Quantidade |
|---|---:|
| Correta | 10 |
| Parcialmente correta | 4 |
| Esclarecimento legítimo | 5 |
| Erro de intenção | 10 |
| Falso “sem dados” | 3 |
| Bloqueio do duplo check | 4 |
| Perda de contexto | 2 |
| Erro de função/ferramenta | 9 |

Portanto, 10 respostas estavam plenamente corretas, 9 eram aceitáveis ou
parcialmente corretas e 28 apresentaram falha real.

## Revisão individual

| # | Pergunta resumida | Resultado | Causa observada |
|---:|---|---|---|
| 1 | SKUs de Galiotto | Correta | Produtos e EANs retornados no recorte Retail. |
| 2 | Marcas mais vendidas de vinho de mesa no Brasil | Correta | Ranking e denominadores coerentes. |
| 3 | Análise dos importadores do Haiti | Falso sem dados | Confundiu papel de país-base com país de origem. |
| 4 | Haiti está na base? | Erro de intenção | Respondeu ranking genérico; ausência do top 15 não comprova inexistência. |
| 5 | Preço médio da França | Bloqueio | O pós-check suprimiu um resultado executável. |
| 6 | Preço médio das principais origens | Parcial | Trouxe a métrica, mas acrescentou segmentação não pedida. |
| 7 | Apenas França | Perda de contexto | Não aplicou França ao ranking anterior. |
| 8 | “Seguimentação” de preço da França | Erro de função | O erro ortográfico não foi normalizado. |
| 9 | Segmentação de preço da origem França | Correta | País e dimensão corretos. |
| 10 | Preço médio da França | Bloqueio | Repetição do bloqueio indevido. |
| 11 | Evolução França 2024×2025 em volume e valor | Erro de função | País e anos explícitos foram descartados. |
| 12 | Crescimento França 2024×2025 em volume e valor | Erro de função | Mesma perda de país, período e métricas. |
| 13 | Análise França 2024×2025 e crescimento | Erro de função | Recusou uma consulta completamente definida. |
| 14 | Evolução das importações da França | Esclarecimento | Pedido não informava período ou métrica. |
| 15 | E do Chile | Perda de contexto | Deveria trocar apenas o país no escopo anterior. |
| 16 | Evolução 2024×2025 em volume e valor | Bloqueio | Não herdou Chile e bloqueou o resultado. |
| 17 | Evolução França 2024×2025 | Erro de função | Recusa apesar do recorte explícito. |
| 18 | Preço médio da França | Erro de intenção | Transformou preço em ranking de rótulos. |
| 19 | Crescimento das importações da França | Erro de intenção | Respondeu evolução de rótulos, não totais agregados. |
| 20 | Crescimento França 2024–2025 | Erro de função | Nova recusa para consulta executável. |
| 21 | E a evolução | Esclarecimento | Sem escopo anterior confiável, período ou métrica. |
| 22 | França | Esclarecimento | País isolado não define a operação. |
| 23 | Volume e valor total 2024×2025 | Bloqueio | O escopo herdado não foi comprovado. |
| 24 | Ranking LTM de marcas espanholas/Rioja | Erro de intenção | Colapsou dois recortes, perdeu marca e gerou 2025–2025. |
| 25 | Análise de Marqués de Cáceres 2026×2025 | Falso sem dados | Tratou a frase inteira como nome da entidade. |
| 26 | Exportadores argentinos por share | Erro de intenção | Trocou produtor/exportador por distribuidor. |
| 27 | Importadoras de vinho argentino e preço | Erro de função | Não reconheceu importador + origem + preço. |
| 28 | Ranking de importadoras argentinas | Erro de função | Repetição da falha anterior. |
| 29 | Distribuidoras argentinas, preço por caixa | Esclarecimento | “Por caixa” precisava ser convertido ou confirmado como US$/C9L. |
| 30 | Vinhos finos brasileiros mais vendidos | Parcial | Ordenou por valor; “mais vendidos” pode significar volume. |
| 31 | SKUs de Pergola para vinho fino | Correta | Produto e categoria preservados. |
| 32 | Segmentação de vinhos brasileiros | Correta | Recorte e dimensão coerentes. |
| 33 | Apenas vinho fino | Correta | Follow-up preservou a dimensão e alterou a categoria. |
| 34 | Principais marcas | Correta | Contexto Retail preservado. |
| 35 | Apenas Brasil | Correta | País aplicado ao ranking anterior. |
| 36 | Brasil e vinhos finos | Correta | Ambos os filtros aplicados. |
| 37 | Apresentação em inglês sobre Espanha/Rioja | Erro de função | Rejeitou tudo por causa de parte não suportada. |
| 38 | Análise Marqués/Espanha/Rioja LTM | Erro de intenção | Inventou EUA e distribuidor; perdeu marca e Espanha. |
| 39 | Correção: país de origem Espanha | Falso sem dados | Filtros herdados incorretos produziram ausência falsa. |
| 40 | Principais exportadores por share | Erro de intenção | Trocou exportadores por distribuidores. |
| 41 | Principais exportadores com erro ortográfico | Erro de intenção | Não tolerou o typo e inverteu o papel comercial. |
| 42 | Principais distribuidores da Argentina | Parcial | Dados plausíveis, mas Argentina foi registrada como produtor. |
| 43 | Distribuidores com origem Argentina | Parcial | Ranking correto com confirmação/filtro tecnicamente errado. |
| 44 | Importadores com origem Argentina | Erro de intenção | Não reconheceu a combinação explícita. |
| 45 | Argentina | Esclarecimento | País isolado não define dimensão ou operação. |
| 46 | Distribuidores | Correta | Herdou Argentina como origem e retornou ranking. |
| 47 | Principais importadores do Brasil | Erro de intenção | Brasil virou produtor, gerando ausência falsa. |

## Causas sistêmicas confirmadas

### 1. Papéis geográficos e comerciais eram misturados

O interpretador confundia país-base, país de origem, produtor, exportador,
importador e distribuidor. O erro aparecia tanto na resposta quanto na intenção
persistida, contaminando os turnos seguintes.

### 2. A intenção errada era persistida como contexto confiável

A sessão guarda uma única intenção validada. Quando ela era gravada com
`produtor=ARGENTINA`, `produtor=BRASIL` ou país incorreto, os próximos turnos
herdavam esse estado. O problema não era apenas interpretação da pergunta atual.

### 3. O merge e os catálogos podiam substituir a intenção explícita

Reparos de geografia, entidade e continuidade eram aplicados em sequência. Uma
heurística posterior podia substituir país, dimensão ou filtros já reconhecidos.

### 4. Períodos e métricas eram tratados depois do roteamento principal

Perguntas com França, 2024–2025, valor e volume chegavam ao validador sem todos
esses campos. O recibo detectava a divergência, mas não corrigia a intenção.

### 5. Consultas compostas eram comprimidas em um único ranking

Pedidos como Espanha versus Rioja exigem dois blocos analíticos. O contrato
atual tenta usar uma lista de dimensões com os mesmos filtros, o que produziu
mistura de país, região, marca e distribuidor.

### 6. “Sem dados” era usado para falhas de interpretação

Em vários casos a entidade existia, mas o filtro aplicado estava errado. O
sistema não distinguia “não existe na fonte” de “a consulta executada não
corresponde ao pedido”.

### 7. A cobertura dos recibos era incompleta

Das 47 perguntas, somente 16 tinham recibo de validação. As demais seguiram
caminhos que não produziam o mesmo registro de auditoria.

## Créditos

- 19 créditos foram registrados no período.
- Duas respostas sem dados foram cobradas.
- Duas respostas foram cobradas mesmo com `pre_ok=false`.
- Uma resposta prometeu que não haveria desconto, mas possuía registro de
  consumo.

A regra foi alterada para manter os recibos como diagnóstico não bloqueante,
mas impedir cobrança quando a resposta estiver vazia ou quando o recorte
explícito não for comprovado pelo pré/pós-check.

## Correções já incorporadas no código atual

- Duplo check não bloqueia mais respostas.
- País e anos explícitos de evolução são extraídos pelo servidor.
- Haiti é consultado separadamente como país-base e país de origem no Global.
- Brasil deixa de ser tratado como produtor em “importadores do Brasil”.
- Importadores/distribuidores com origem Argentina usam `pais_origem`.
- Exportadores argentinos usam produtor/exportador com origem Argentina.
- Respostas vazias ou com recibo divergente não geram nova cobrança.

## Pontos ainda necessários

1. Normalizar erros ortográficos comuns como “seguimentação” e “principias”.
2. Tornar follow-ups como “apenas França” e “e do Chile” substituições
   determinísticas de um único filtro.
3. Representar análises compostas como Espanha versus Rioja em blocos
   independentes.
4. Extrair nomes empresariais de pedidos longos sem usar a frase inteira como
   entidade.
5. Produzir recibo para todos os caminhos que podem consumir crédito.