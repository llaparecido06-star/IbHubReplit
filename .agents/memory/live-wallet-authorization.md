---
name: Extensão da autorização financeira publicada
description: Como preservar regras empresariais quando a implementação SQL publicada difere da migração local.
---
Ao ampliar a autorização de uma carteira financeira, preserve a implementação
real publicada e sua identidade de segurança, em vez de sobrescrever o ramo
legado com o texto de uma migração antiga do repositório.

**Why:** Durante a implantação do benefício individual com convidado, a
verificação prévia encontrou diferença entre o corpo SQL publicado e o local.
Uma substituição baseada apenas no arquivo local arriscaria alterar as regras
das empresas existentes, que o usuário explicitamente excluiu da mudança.

**How to apply:** Leia a definição publicada e confira proprietário/permissões.
Quando a extensão exigir delegação, preserve o corpo byte a byte em uma função
privada com o mesmo proprietário e cheque essa igualdade antes do commit.
Mantenha os novos controles desativados na instalação. Antes da migração estar
aplicada, um programa desativado não pode consultar colunas novas nem bloquear
carteiras empresariais antigas.
