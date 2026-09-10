---
name: Chaves PEM no Replit Secrets
description: Como preservar e consumir chaves privadas PEM quando o valor salvo perde as quebras de linha.
---

O Replit Secrets pode disponibilizar uma chave PEM multilinha em uma única linha, mantendo o cabeçalho, o corpo Base64 e o rodapé.

**Why:** Uma chave Apple salva pelo painel falhou no parser PEM e não correspondia byte a byte ao arquivo. Ao extrair o corpo, remover espaços e reconstruir linhas de até 64 caracteres, o DER PKCS#8 ficou criptograficamente idêntico ao original.

**How to apply:** Não trate a comparação textual ou o parser direto como prova de perda. Reconstrua `BEGIN PRIVATE KEY`, corpo Base64 e `END PRIVATE KEY` em linhas separadas, valide com o parser criptográfico e compare a representação DER antes de excluir a fonte.