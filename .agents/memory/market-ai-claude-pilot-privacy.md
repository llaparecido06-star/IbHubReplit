---
name: Privacidade do piloto Claude
description: Limite de compartilhamento de dados com a Anthropic durante o piloto de linguagem da IA de Mercado.
---

Para o piloto de linguagem da IA de Mercado, o usuário autorizou explicitamente ativar a camada **Leitura dos dados** com Claude Haiku (`claude-haiku-5-5`, API direta da Anthropic) na IA real **apenas para administradores**.

O usuário aprovou o estilo das respostas: manter a resposta determinística intacta e acrescentar uma análise curta, derivada somente dela, com checagem de números e fallback silencioso.

**Why:** O usuário autorizou o envio de consultas reais à Anthropic restrito a administradores para validação antes de abrir a clientes; liberar para usuários não administradores continua exigindo autorização explícita separada.

**How to apply:** Preserve o filtro `is_admin` na camada de leitura com Claude e não envie consultas de usuários comuns à Anthropic sem nova aprovação explícita do usuário.
