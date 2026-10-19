---
name: Listagem administrativa de usuários
description: Limite operacional observado ao listar usuários pelo Supabase Auth Admin.
---

Não use o Supabase Auth Admin para varrer toda a base durante a abertura de uma tela. Mantenha a listagem inicial em um lote de até 200 usuários e obtenha totais globais pela tabela de perfis.

**Why:** Tanto uma chamada única de 1.000 quanto a paginação da varredura completa falharam como erro de transporte (`TypeError: fetch failed`). Uma chamada de até 200 é estável.

**How to apply:** Em CRM, use perfis para métricas e busca por nome; consulte um lote limitado do Auth apenas para enriquecer a lista com e-mails. Se o Auth falhar, retorne perfis sem e-mail em vez de derrubar a tela. Processos realmente globais precisam de outra fonte.

Nos detalhes de uma conta selecionada, o lote inicial do Auth não é evidência
de ausência de e-mail: consulte a conta individualmente, com a permissão do CRM.

**Why:** A busca por nome encontra perfis antigos que podem estar fora do lote
de enriquecimento, e o fallback para username fazia parecer que não havia e-mail.

**How to apply:** Separe “e-mail ausente na conta” de “consulta indisponível”;
não amplie varreduras globais para obter um único endereço nem exponha esse dado
fora do acesso administrativo autorizado.

Exportações globais de contatos devem juntar perfis e e-mails do Auth dentro do banco, por uma operação restrita ao servidor autorizado. Não reutilize o limite de exibição do CRM como limite do arquivo.

**Why:** a limitação do Auth Admin é de transporte, não de quantidade de contatos existentes. Uma exportação pode parecer correta e ainda assim perder contatos ou e-mails se depender da varredura HTTP ou dos primeiros registros exibidos.

**How to apply:** pagine o conjunto completo por uma chave estável, aplique busca e filtros antes da paginação, restrinja a operação à permissão administrativa do CRM e falhe sem entregar um arquivo parcial se qualquer página falhar.