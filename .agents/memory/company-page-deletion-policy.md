---
name: Exclusão de páginas empresariais
description: Limites de exclusão de página, autoridade administrativa e preservação de contas e conteúdos compartilhados.
---

Excluir uma página empresarial não deve excluir a conta do proprietário, cancelar sua assinatura nem remover arquivos compartilhados indiscriminadamente. O proprietário deve poder encerrar a página mesmo sem o benefício de criação ativo no plano.

**Why:** Página, conta pessoal e assinatura têm ciclos de vida diferentes. Conteúdos e arquivos podem continuar sendo usados fora da página; excluir tudo pelo proprietário causaria perda de dados além da ação confirmada.

**How to apply:** Exija confirmação explícita da página, descreva quais vínculos são removidos e quais conteúdos podem permanecer, e deixe limpeza de arquivos para uma operação que verifique todas as referências.

Acesso de consulta ao CRM não concede exclusão de páginas de outras pessoas. Essa ação é reservada ao superadministrador; qualquer delegação futura exige uma permissão destrutiva nominal, não reutilização silenciosa da permissão de leitura.

**Why:** A exclusão definitiva tem alcance muito maior que a consulta da lista ou da equipe.

**How to apply:** Faça a mesma restrição na interface e na API. Para proprietários, use a identidade autenticada, não o ID de exibição do perfil, e revalide a propriedade na escrita para evitar uma exclusão após transferência.