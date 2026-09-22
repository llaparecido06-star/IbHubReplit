---
name: Idioma das notificações
description: Regra de localização para notificações push, web e internas.
---

Toda notificação de sistema deve ser localizada pelo idioma persistido do destinatário, nunca pelo idioma do remetente, do processo que gerou o evento ou pelo texto histórico salvo no banco. Conteúdo escrito por usuários, como mensagens de chat, deve permanecer original.

**Why:** A interface mudava de idioma localmente, mas vários produtores de notificações continuavam materializando textos em português. Isso afetava inclusive usuários com outro idioma selecionado e tornava o problema dependente do canal.

**How to apply:** Ao adicionar uma categoria de notificação, inclua-a na localização central para pt, en, es, fr e it. Garanta que todo seletor de idioma persista `profiles.lang`; use português apenas como fallback para idioma ausente ou inválido.