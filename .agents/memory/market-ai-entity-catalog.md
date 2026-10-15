---
name: Catálogo semântico Brasil Importação
description: Regras de segurança para resolver variações de escrita contra valores reais da base.
---

O catálogo semântico canonicaliza apenas entidades que a interpretação já classificou em uma dimensão. Ele não deve varrer a pergunta e adicionar filtros comerciais por conta própria.

**Why:** nomes de empresas e vinhos podem conter palavras que também são regiões ou DOCs; descoberta irrestrita cria filtros falsos mesmo quando a correspondência textual é real.

**How to apply:** tente correspondência normalizada exata, depois alias confirmado e, por último, correção ortográfica somente com limiar alto e diferença clara para o segundo candidato. Em dúvida, preserve o texto ou peça esclarecimento; nunca troque silenciosamente de dimensão.

Antes do modelo, aliases confirmados podem ser extraídos literalmente da pergunta; valores comerciais físicos só podem ser extraídos quando a frase também contém um indicador da dimensão (por exemplo, importador/distribuidor ou produtor/exportador).

**Why:** o pré-contexto reduz erros do modelo, mas uma busca irrestrita entre milhares de rótulos e empresas pode transformar palavras comuns em filtros falsos.

**How to apply:** envie ao interpretador apenas os poucos fatos confirmados e reaplique esses fatos depois da interpretação, removendo a mesma entidade se o modelo a colocou na dimensão errada.

Valores físicos continuam imutáveis. O catálogo mantém valor canônico/exibido e aliases separados, para que novas formas de escrita sejam aprendidas sem reescrever a fonte.

**Why:** produtores e distribuidores podem ter razões sociais e nomes comerciais diferentes; unir registros por semelhança textual sem confirmação pode misturar empresas distintas.

**How to apply:** aliases comerciais devem ser confirmados e revisáveis. Atualizações da fonte recompõem o catálogo de valores, mas não apagam aliases ainda vinculados a valores canônicos existentes.

Zona Sul, Itália e regiões citadas em regressões são apenas amostras, não entidades privilegiadas nem defaults do produto.

**Why:** corrigir somente exemplos recorrentes cria regras superajustadas e não demonstra que distribuidores, países, regiões, DOCs, produtores e rótulos arbitrários funcionam.

**How to apply:** construa baterias por dimensão e selecione múltiplas entidades reais do catálogo, incluindo frequentes, raras, ambíguas e inexistentes. Toda regra especial deve generalizar pela dimensão.

Erros ortográficos em vocabulário analítico devem ser corrigidos antes da
interpretação, mas essa correção não pode alcançar tokens desconhecidos. Termos
como ranking, origem, evolução, preço, volume e portfólio pertencem ao
vocabulário controlado; nomes de empresas, produtores, rótulos e lugares não.

**Why:** tolerância ortográfica ampla melhora perguntas comuns, mas autocorreção
de nomes próprios pode consultar uma entidade diferente e produzir uma resposta
plausível para o recorte errado.

**How to apply:** corrija somente aliases conhecidos ou correspondências únicas
e próximas do vocabulário analítico. Preserve tokens desconhecidos byte a byte;
casos ambíguos só podem ser corrigidos por contexto seguro ou esclarecimento.

Palavras de país contidas em um nome comercial já validado não são filtros
geográficos independentes.

**Why:** “VCT Brasil” foi reconhecido como distribuidor, mas “Brasil” voltou como
`pais_origem`; ao também ranquear origens, o relatório ficou falsamente circular.

**How to apply:** antes de anexar um país explícito, exclua tokens que já estejam
contidos nos filtros de produtor, distribuidor, importador, marca ou rótulo; antes
da validação, sanitize novamente o intent final porque outro resolvedor pode ter
anexado o país em uma etapa intermediária.

Um país no fim do nome comercial pode ser um qualificador informal, não parte do
valor físico da base.

**Why:** a base armazena o importador como `VCT`, enquanto usuários naturalmente
pedem `VCT Brasil`; preservar o texto literal produz recorte vazio.

**How to apply:** retire o sufixo de país apenas quando o restante corresponder
exatamente a uma única entidade da mesma dimensão; o recibo deve reconhecer essa
canonicalização sem aceitar trocas aproximadas de empresa.

Nomes comerciais escritos como domínio devem ser tratados como uma identidade inteira; pontos internos não são fim de frase. Um domínio pode resolver para uma marca curta apenas quando houver uma correspondência exata e única no catálogo do mesmo papel comercial, priorizando o domínio completo quando ele existir.

**Why:** O usuário relatou que `wine.com.br` não era reconhecido como distribuidor ao cruzá-lo com um produtor. Cortar no primeiro ponto ou restaurar o texto bruto depois da canonicalização quebra o recorte.

**How to apply:** Preservar a identidade entre pergunta, filtros canônicos e recibos. Não criar exceções hardcoded por empresa, não promover prefixos ambíguos e não escolher uma empresa parecida por aproximação de domínio.

A gramática de relações comerciais precisa permanecer no idioma da pergunta até resolver os papéis e nomes. Correção de vocabulário português não pode traduzir palavras isoladas de uma cláusula estrangeira, misturando gramáticas.

**Why:** Perguntas estrangeiras corretas nos testes de interpretação se tornavam inválidas ao passar pelo endpoint completo, porque a normalização anterior alterava palavras como “producer”, “distributor” e “importadas”. O teste isolado não enxergava essa etapa.

**How to apply:** Verificar a mesma pergunta pelo contrato HTTP, incluindo normalização, catálogo, confirmação e consulta. Reconhecer a sintaxe estrangeira sem reescrever nomes comerciais nem reaplicar interpretação ao plano confirmado; a auditoria pode canonicalizar nomes com o catálogo sem modificar o plano ou seu hash.