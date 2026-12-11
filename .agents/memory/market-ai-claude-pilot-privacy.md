---
name: Privacidade do piloto Claude
description: Limite de compartilhamento de dados com a Anthropic durante o piloto de linguagem da IA de Mercado.
---

Para o piloto de linguagem da IA de Mercado, o usuário autorizou explicitamente ativar a camada **Leitura dos dados** com Claude Haiku (`claude-haiku-5-5`, API direta da Anthropic) na IA real **apenas para administradores**.

O usuário aprovou o estilo das respostas: manter a resposta determinística intacta e acrescentar uma análise curta, derivada somente dela, com checagem de números e fallback silencioso.

**Why:** O usuário autorizou o envio de consultas reais à Anthropic restrito a administradores para validação antes de abrir a clientes; liberar para usuários não administradores continua exigindo autorização explícita separada.

**How to apply:** Preserve o filtro `is_admin` na camada de leitura com Claude e não envie consultas de usuários comuns à Anthropic sem nova aprovação explícita do usuário.

Para validar números da Leitura dos dados, aceite diferenças de pontos percentuais e somas cumulativas exatas das linhas consecutivas de um ranking; normalize vírgula e ponto decimal sem liberar outros números.

**Why:** A análise correta dos dois maiores itens foi descartada porque a diferença veio como `1.4 p.p.` e a soma como `15.4%`, enquanto a validação guardava apenas os valores originais e diferenças com outra formatação.

**How to apply:** Derive somas apenas do prefixo de linhas ranqueadas no mesmo bloco, normalize o separador decimal e a unidade antes da comparação, e continue rejeitando qualquer alegação numérica que não conste na resposta ou não seja derivável diretamente dela.

O usuário escolheu ampliar a Leitura dos dados para uma análise de mercado curta, normalmente em 3–4 frases, com participação acumulada do ranking e dispersão de preços FOB/C9L quando disponíveis.

**Why:** Uma leitura limitada à liderança e à diferença entre os dois primeiros não contextualiza a estrutura do mercado que o usuário quer entender.

**How to apply:** Forneça ao Claude fatos agregados calculados no servidor (Top 2/5/10/15, saldo fora do ranking e extremos de preço), limite a análise ao recorte consultado e não infira tendências, causas, margem de varejo ou qualidade.
