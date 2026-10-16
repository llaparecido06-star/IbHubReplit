---
name: Identidade do plano executado
description: Regra para manter intenção explícita, execução e continuidade da IA de Mercado semanticamente idênticas.
---

Uma dimensão inexistente na base deve produzir um aviso gratuito de indisponibilidade, nunca uma repetição do ranking anterior nem uma pesquisa parcial aguardando esclarecimento.

**Why:** Um acompanhamento sobre distribuidores na exportação argentina repetiu exportadores. A falta de uma coluna na fonte não pode ser resolvida com mais informações do usuário; tratá-la como pesquisa incompleta também contamina os próximos turnos. Uma recusa nova com confirmação antiga ainda ativa permite executar outra pergunta no turno seguinte.

**How to apply:** Reconheça a mudança explícita de ator mesmo em perguntas curtas e multilíngues. Valide contra as capacidades da base antes de consultar, mantenha o último recorte executável e não persista uma dimensão impossível como pendência progressiva. Uma nova solicitação indisponível invalida a confirmação pendente anterior, sem apagar o contexto executável. Dados de importação não sustentam sell-out; uma alternativa exige nova solicitação, nunca substituição silenciosa.

Toda restrição explícita da mensagem atual deve substituir a restrição anterior da mesma dimensão. Dimensões, filtros alternativos, período, métrica e Top N precisam ser materializados em um único plano antes da consulta; execução, recibos, sugestões e persistência usam esse mesmo plano.

**Why:** Mesclar intenção de modelo com histórico em etapas diferentes permitiu respostas corretas na aparência, mas com filtros herdados, dimensões descartadas ou período persistido diferente do executado. Nomes comerciais também podem conter palavras que parecem filtros; listas de entidades precisam manter semântica OR.

**How to apply:** Extraia restrições fora dos nomes comerciais, diferencie dimensão de saída de entidade usada como filtro, represente listas como alternativas e peça confirmação gratuita se qualquer requisito explícito precisar ser restaurado. Continentes escritos na mensagem devem ser normalizados e protegidos deterministicamente antes da confirmação; não dependa do modelo para criar esse filtro. Valores categóricos enviados a RPCs devem ser conferidos contra a fonte física — nunca invente abreviações aparentemente plausíveis. Não consulte enquanto o plano validado divergir da mensagem atual. Se dados incorretos forem efetivamente entregues, a falha semântica não isenta o débito: siga a [política de cobrança por dados](market-ai-data-delivery-billing.md), preservando o recorte válido anterior.

Uma geografia não pode sobreviver como filtro de ator comercial apenas porque o modelo repetiu o mesmo texto em outra dimensão. A limpeza deve comparar o valor exato, não apagar toda a dimensão de ator.

**Why:** “Europa” foi executada simultaneamente como continente e distribuidor; bloquear toda a dimensão corrigiria isso, mas apagaria produtores legítimos herdados em acompanhamentos.

**How to apply:** Remova produtor, distribuidor ou importador somente quando seu valor canonicalizado for exatamente o continente explícito. Preserve atores nomeados diferentes durante revisões e follow-ups. Faça isso em todas as fontes das restrições explícitas, inclusive inferência de relacionamento com intenção anterior: limpar só o plano candidato não basta, pois o enforcement pode recolocar o ator falso. Repita a limpeza no plano final, depois de catálogo e mesclagem e antes de validação/consulta.

Uma confirmação pendente só pode ser removida depois que a consulta paga for concluída e o débito confirmado. Um envio explícito de “Confirmar e consultar” sem plano pendente deve expirar com segurança, nunca ser interpretado como uma nova consulta.

**Why:** Reiniciar a API depois de remover a confirmação, mas antes de responder, fazia a tentativa seguinte cair no interpretador e reutilizar um recorte antigo.

**How to apply:** Mantenha o plano confirmado persistido durante consulta, recibos e commit do crédito. Em falha intermediária, preserve-o para repetição; sem plano correspondente, rejeite o controle expirado.

Edições de campo em um plano pendente devem ser mescladas ao plano completo antes de qualquer verificação de campos faltantes. As restrições explícitas precisam ser recalculadas depois dessa mesclagem e antes da execução.

**Why:** Interpretar uma edição isolada primeiro fazia o sistema iniciar uma coleta progressiva vazia ou tratar filtros herdados válidos como invenções do modelo.

**How to apply:** Ao receber uma correção depois de “Alterar pesquisa”, use o plano pendente como base, aplique somente adições/remoções explícitas, recalcule as restrições sobre o resultado e só então valide, confirme ou consulte. Uma troca de país não é um novo recorte independente quando ainda há confirmação pendente: o mecanismo geral de detecção de novo assunto pode limpar ano, dimensão e filtros não mencionados. Separe a semântica de edição pendente da de nova consulta; diante de dois países contraditórios, esclareça gratuitamente em vez de escolher um.

Categoria e geografia com o mesmo nome continuam sendo dimensões distintas. “Categoria Champagne” significa apenas NCM CHAMPANHA; região CHAMPAGNE só entra por menção geográfica explícita ou herança válida.

**Why:** O catálogo tratou a palavra Champagne simultaneamente como categoria e região, estreitando silenciosamente o recorte confirmado.

**How to apply:** Proteja a categoria NCM diretamente. Remova somente uma região CHAMPAGNE recém-inventada; preserve regiões explicitamente pedidas e qualquer região já validada no plano anterior.

Uma consulta só pode ser paga quando o plano imutável identifica os blocos obrigatórios e os argumentos normalizados da ferramenta, e o recibo comprova exatamente esses mesmos blocos.

**Why:** Um hash apenas de pergunta, filtros e intenção ainda permitia executar ferramentas ou argumentos diferentes sob a mesma identidade; contar apenas os resultados retornados também cobrava respostas parciais.

**How to apply:** Compare o manifesto planejado com os blocos executados antes do débito e novamente dentro da transação. Ramos sem manifesto exato próprio, inclusive análises especializadas, permanecem gratuitos até materializarem sua execução antecipadamente.

O manifesto de análises temporais e compostas deve ser criado a partir dos argumentos finais de cada folha — dimensão, métrica, período e modo — e esses mesmos objetos devem ser despachados sem alteração.

**Why:** Reconstruir evidência pela quantidade de resultados ou sobrescrever argumentos depois de gerar o manifesto permite que uma matriz pareça completa sem ter executado cada combinação solicitada.

**How to apply:** Materialize a matriz dimensão × métrica × período uma vez, registre um ID único por folha e compare plano, despacho, resultado e recibo em ordem exata. Mudanças materiais em filtros, papéis, período, métrica, dimensão ou Top N sempre exigem nova confirmação.

Chamadas dinâmicas e modos especializados também precisam finalizar toda normalização e restrição do servidor antes de calcular o hash; o dispatcher não pode alterar argumentos já planejados.

**Why:** Normalizar geografia, faixa de preço ou ordenação depois do hash cria um plano válido na aparência, mas diferente da consulta realmente executada.

**How to apply:** Use uma função pura de materialização para confirmação, plano e despacho. Execute clones imutáveis dos argumentos armazenados; qualquer transformação posterior torna o turno não cobrável.

Perguntas pontuais sobre a “última importação” de um rótulo só podem responder pelo último **mês/ano registrado** na fonte Brasil Importação; nunca atribuir data de uma operação individual. O preço médio desse mês precisa ser ponderado por soma(FOB)/soma(C9L), não reutilizado de ranking de todo o período. Uma resposta com dados válidos deve cobrar um crédito com plano e recibo da própria consulta mensal; ausência, ambiguidade, falha e recusa continuam gratuitas.

**Why:** Um pedido de preço da última importação recebeu um Top 15 geral e outro pedido de “quando foram as importações ... nesse ano” tornou “nesse ano” parte do nome do produtor. A fonte só disponibiliza mês/ano. O bypass gratuito evitava cobranças sem plano auditável, mas também deixou sem débito pesquisas mensais respondidas; o usuário confirmou que cada pergunta atendida deve gastar um crédito.

**How to apply:** Resolva a entidade rótulo contra valores canônicos, encontre o mês mais recente da própria entidade e consulte apenas esse mês; para “nesse ano”, liste os meses com registros no ano civil indicado. Vincule a consulta bem-sucedida ao plano/recibo e ao commit atômico de crédito e mensagens; não cobre uma negativa ou falha.

Interprete perguntas temporais que trazem um rótulo pelo texto original da pessoa, antes do corretor genérico de vocabulário analítico. O ano explícito pertence ao período, não ao nome; filtros de produto e período selecionados na interface também limitam a consulta e devem aparecer na resposta.

**Why:** O corretor de vocabulário preserva a maioria dos nomes, mas pode alterar tokens de um rótulo desconhecido e fazer uma pergunta mensal cair no interpretador de rankings. Testar só rótulos existentes não revela esse erro; a negativa para rótulos ausentes também precisa seguir o caminho seguro.

**How to apply:** Em caminhos determinísticos de entidade nomeada, extraia intenção e nome a partir da pergunta submetida sem correção automática; use catálogo de rótulos com correspondência exata ou alias confirmado e teste tanto nomes conhecidos quanto desconhecidos pela rota HTTP.

“Valor da última importação” de um rótulo não é sinônimo de “preço médio da última importação”. O primeiro pede um valor absoluto ou individual confidencial e não pode ser convertido em FOB/C9L; informe a restrição gratuitamente, sem iniciar o fluxo pago.

**Why:** Uma pergunta de valor para um rótulo escapou da interpretação mensal e tentou uma transação paga cujo RPC não estava instalado. Além do erro técnico, responder com soma FOB do último mês violaria a política de confidencialidade dos totais por rótulo.

**How to apply:** Separe intenções de valor e preço antes do interpretador genérico. Para valor por rótulo, explique que a fonte só tem mês/ano e que totais absolutos por rótulo não podem ser divulgados; ofereça preço médio do último mês como alternativa, sem calcular ou cobrar pelo valor.

Perguntas compostas como “quando e qual foi o valor da última importação de [rótulo]?” devem preservar a parte temporal permitida (último mês/ano do rótulo) e recusar apenas o valor individual/FOB confidencial. Não deixe o interpretador converter essa intenção em agregado amplo sem filtro e cobrar por ele.

**Why:** Uma formulação composta sobre um rótulo conhecido foi validada como total de mercado por país de origem com filtros vazios, produziu um FOB amplo e debitou crédito sem responder quando o rótulo entrou. Verificar apenas que a resposta tem uma métrica autorizada não comprova que o recorte da pergunta sobreviveu.

**How to apply:** Capture intenções temporais explícitas antes do planejamento genérico; resolva o nome no catálogo e consulte somente o último ANO/MÊS dentro dos filtros selecionados, agregando preço apenas quando a resposta exige. Em regressões HTTP, confira que não há ranking ou soma absoluta divulgada, que o rótulo está no filtro e que só a resposta válida é cobrada.

A mesma abertura composta (“quando e qual foi...”) também ocorre com **preço médio**. Ela deve percorrer a consulta mensal do rótulo, não cair no ranking genérico de share de todos os rótulos; o preço de ranking no período inteiro não responde ao preço ponderado do último mês.

**Why:** a recusa gratuita de valor sugeriu perguntar pelo preço médio, mas essa pergunta com “quando e qual” não era reconhecida e recebeu um top 15 em vez de mês e preço do rótulo. Compartilhar cobertura de linguagem entre as intenções de valor e preço evita que a própria sugestão de seguimento falhe.

**How to apply:** ao ampliar frases temporais de uma métrica, teste também as métricas alternativas oferecidas na resposta. Para preço médio, agregue FOB/C9L somente no último ANO/MÊS da entidade e dos produtos selecionados, sem expor os totais absolutos.

Uma pergunta como “quando foi a última importação de/do rótulo [nome]?” deve informar o último mês/ano da entidade **e o preço médio ponderado daquele mês**, sem interpretar “última” como uma operação individual. Um ranking de um ou de todos os rótulos não responde à pergunta; seu preço do período inteiro é irrelevante.

**Why:** o interpretador genérico perdeu “última”, ora aplicando o rótulo como filtro circular de 100% de share, ora exibindo um ranking amplo. O usuário esclareceu que espera mês e preço médio do registro mais recente de Chilano; a fonte tem múltiplas linhas no último mês, então escolher uma linha isolada ou o preço do ranking distorceria o resultado.

**How to apply:** distinga essa intenção da solicitação de valor absoluto/confidencial. Retorne a competência mais recente, agregue FOB/C9L apenas nas linhas do rótulo naquele mês para obter o preço ponderado e não exponha totais ou share. Teste grafias com e sem acento, inclusive “do rótulo de” antes do nome canônico.