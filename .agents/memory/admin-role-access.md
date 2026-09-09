---
name: Acesso administrativo por funções
description: Regras de segurança para funções administrativas delegadas e permissões granulares.
---

`profiles.is_admin` continua sendo o acesso irrestrito de super-admin. Colaboradores recebem funções nomeadas e permissões específicas; uma permissão nova só está pronta quando bloqueia simultaneamente navegação, renderização da rota e endpoint da API.

**Why:** esconder itens do menu não protege dados nem ações. Estado de autorização antigo no cliente e ações Stripe apontadas por heurística também podem expor telas ou alterar a assinatura errada.

**How to apply:** use bloqueio padrão, limpe permissões em toda troca/falha de sessão, mantenha alterações de funções atômicas e faça ações financeiras operarem somente sobre o ID de assinatura registrado e validado para o usuário.