---
name: Modelos do proxy de IA de Mercado
description: Modelo e parâmetros compatíveis com chamadas de chat-completions do Replit AI Integration.
---

As chamadas de texto e ferramentas da IA de Mercado usam `gpt-5.4-mini`, listado como suportado e escolhido pelo usuário como opção econômica. Mantenha a escolha centralizada em uma constante compartilhada. Para famílias atuais GPT-5/GPT-6, use `max_completion_tokens` e não envie `temperature`.

**Why:** O proxy retornou `UNSUPPORTED_MODEL` para um ID comum do catálogo OpenAI. A camada de interpretação tratava a falha como intenção ambígua, causando perguntas repetidas e, em outros ramos, erros 500.

**How to apply:** Confira a lista atual de modelos suportados pela integração antes de trocar o modelo; cubra o ID e o contrato de parâmetros em testes. Falha do provedor deve aparecer como indisponibilidade gratuita, nunca como esclarecimento da pergunta.
