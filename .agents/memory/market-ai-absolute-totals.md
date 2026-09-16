---
name: Totais absolutos da IA de Mercado
description: Regra de integridade para valores e volumes absolutos em séries e comparações de mercado.
---

Totais absolutos de valor e volume devem vir de soma direta dos campos financeiros e de volume dos registros-fonte, com o mesmo recorte do ranking. Nunca reconstruir um total por preço médio × volume, share ou ranking limitado.

**Why:** preços médios e linhas agregadas podem estar arredondados ou truncados; a reconstrução produz números aparentemente exatos, mas financeiramente incorretos.

**How to apply:** ao adicionar uma base financeira, inclua-a na agregação de totais com filtros de período, mês, produtos, direção e faixa de preço idênticos à consulta apresentada. Se a agregação não estiver disponível, responda que o total absoluto não está disponível em vez de estimá-lo.

Totais e crescimento calculados a partir deles só podem ser consultados para dimensões de mercado autorizadas; empresa, marca, rótulo, produtor e distribuidor permanecem confidenciais e precisam ser bloqueados antes da consulta.

**Why:** filtrar o texto final não é suficiente: dados confidenciais enviados como resultado de ferramenta já ficam disponíveis para o modelo.

**How to apply:** aplique a autorização da dimensão no servidor antes de chamar qualquer agregação, inclusive atalhos que somam linhas diretamente, e preserve o mesmo recorte de período, meses e preço.

Séries anuais de preço médio de mercado devem calcular `soma(FOB) ÷ soma(C9L)` por ano diretamente das linhas-fonte; nunca usar a ausência de um ranking como evidência de ausência de importações.

**Why:** preço médio não é uma dimensão de ranking. Um ranking vazio pode refletir uma dimensão inválida, um filtro de produto incompatível ou paginação — não a inexistência de dados financeiros.

**How to apply:** trate produtos selecionados com a mesma correspondência parcial usada pela interface e mantenha o período anual solicitado. Retorne a série já calculada, sem pedir que o modelo interprete ou recalcule os números.

Para séries anuais extensas, agregue por ano no banco; não aplique um único limite de paginação ao conjunto de vários anos.

**Why:** o limite protege a API, mas uma base grande continua sendo dado válido e não deve virar uma falsa indisponibilidade.

**How to apply:** use a agregação exata de FOB e C9L para cada ano e deixe a leitura paginada por ano apenas como compatibilidade para ambientes sem a RPC.

Na apresentação de preço médio anual, mostre os valores por ano e a variação percentual entre anos completos (por exemplo, 2024 → 2025); marque ano corrente como parcial e não exponha a fórmula interna ao usuário.

**Why:** a resposta deve ser executiva e comparável, não uma explicação técnica do pipeline.

**How to apply:** mantenha o cálculo ponderado no servidor, mas apresente somente a série e o YoY; sinalize comparações que envolvem o ano parcial.

Em evolução ampla do mercado por dimensões públicas (país, segmento, tipo, região, categoria, uva ou canal), mostre valor FOB e volume C9L resumidos por ano quando retornados pela agregação exata.

**Why:** esses são agregados autorizados de mercado; omiti-los por uma regra genérica de sigilo empobrece a análise.

**How to apply:** preserve a regra de sigilo apenas para empresa, marca, rótulo, produtor e distribuidor; não derive totais de share ou preço médio.

Evoluções anuais de mercado também devem comparar valor FOB e volume C9L entre anos e destacar ganhos/perdas de share em pontos percentuais para entidades públicas presentes nos dois períodos.

**Why:** listar anos isolados força o usuário a calcular as mudanças e esconde a dinâmica competitiva.

**How to apply:** calcule YoY a partir dos totais exatos; compare share somente em entidades que aparecem nos dois resultados para não confundir ausência do top-N com share zero.

Ano parcial nunca deve ser comparado com ano fechado: mantenha os anos concluídos na série e calcule o período parcial contra o mesmo intervalo do ano anterior (YTD), incluindo share.

**Why:** comparar um acumulado parcial com doze meses transforma sazonalidade em uma falsa queda ou alta anual.

**How to apply:** rotule o ano parcial com o mês de corte e use, por exemplo, 2026 jan–mai versus 2025 jan–mai para valor, volume e market share.

Evoluções amplas não podem terminar em uma leitura genérica: detalhar cada categoria pública com share, mudança em pontos percentuais, variação de volume e de preço médio quando retornadas.

**Why:** totais anuais sozinhos não explicam quais categorias sustentaram ou perderam espaço no mercado.

**How to apply:** mostre crescimento de valor somente a partir de totais diretos; não reconstrua faturamento de categoria a partir de share arredondado.

Na base Mercado Global, agregados autorizados de valor FOB e volume podem ser revelados, mas somente em formato compacto com K/M/B/T e no máximo uma casa decimal; nunca exponha o total completo.

**Why:** o produto precisa responder perguntas de escala sem bloquear a análise, preservando ao mesmo tempo a decisão de não revelar algarismos absolutos exatos.

**How to apply:** compacte valor e volume antes de enviar o resultado da ferramenta ao modelo (por exemplo, `US$ 1.2M` e `988M C9L`) e mantenha o bloqueio para números completos.

Perguntas de total para uma única geografia, como o volume de uma região nomeada, devem ser executadas como agregado filtrado de uma linha, não como ranking aberto de todas as geografias.

**Why:** a mesma dimensão precisa identificar o agregado e restringir o recorte; a regra genérica que rejeita dimensão também usada como filtro transforma perguntas de resposta única em rankings incorretos.

**How to apply:** permita dimensão=filtro somente quando um detector determinístico marcar explicitamente a consulta como valor único; rankings normais continuam proibidos de usar filtro circular.

Valor FOB e volume C9L absolutos devem usar notação compacta consistente (`K`, `M`, `B`, `T`) na apresentação; a precisão completa permanece somente no cálculo interno.

**Why:** Totais completos de C9L tornam séries longas difíceis de ler e ficavam inconsistentes com a apresentação resumida do FOB.

**How to apply:** compacte ambos em respostas pontuais e séries temporais; preserve a precisão normal para preços unitários e variações percentuais.

“Evolução do mercado” com uma geografia nomeada é uma série agregada pública do recorte, não um ranking aberto nem o nome de uma entidade. Marque-a como valor único antes da validação circular e preserve valor, volume e preço médio.