---
name: Acesso administrativo por funções
description: Regras de segurança para funções administrativas delegadas e permissões granulares.
---

`profiles.is_admin` continua sendo o acesso irrestrito de super-admin. Colaboradores recebem funções nomeadas e permissões específicas; uma permissão nova só está pronta quando bloqueia simultaneamente navegação, renderização da rota e endpoint da API.

**Why:** esconder itens do menu não protege dados nem ações. Estado de autorização antigo no cliente e ações Stripe apontadas por heurística também podem expor telas ou alterar a assinatura errada.

**How to apply:** use bloqueio padrão, limpe permissões em toda troca/falha de sessão, mantenha alterações de funções atômicas e faça ações financeiras operarem somente sobre o ID de assinatura registrado e validado para o usuário.

Uma aba que acessa o Supabase diretamente não se torna delegável apenas por aparecer no menu: antes de liberá-la, as operações precisam passar por API com a mesma permissão ou por políticas RLS específicas.

**Why:** permissões de navegação não substituem autorização dos dados; conceder apenas a rota produz uma tela quebrada ou, se a tabela estiver aberta demais, uma escalada de privilégio.

**How to apply:** ao adicionar uma chave de aba, inventarie todas as leituras, RPCs e mutações da página e mantenha bloqueio seguro até que cada caminho de dados valide a chave.