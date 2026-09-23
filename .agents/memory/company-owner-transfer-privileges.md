---
name: Transferência de empresa e privilégios de coluna
description: Por que permissões de edição de páginas empresariais não devem incluir alteração direta do proprietário.
---

Páginas empresariais editáveis por administradores ou editores precisam impedir `UPDATE` direto do proprietário. A transferência deve ocorrer pela função autenticada, que serializa a mudança com a carteira compartilhada e desativa o compartilhamento.

**Why:** Uma política RLS que permite editar a página não distingue automaticamente a coluna de proprietário. Um editor com permissão de atualização da tabela inteira pode se tornar dono por atualização direta, contornando a verificação da função e os bloqueios do débito.

**How to apply:** Ao mudar permissões de página, mantenha `owner_id` fora dos privilégios de `UPDATE` concedidos aos clientes; teste a edição comum por um editor, a falha da troca direta e a transferência pela função com a identidade autenticada. Privilégios e RLS precisam ser validados juntos.