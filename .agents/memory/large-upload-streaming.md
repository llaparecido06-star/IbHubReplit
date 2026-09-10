---
name: Uploads grandes em streaming
description: Decisão de arquitetura para uploads multipart grandes na API.
---

Uploads multipart grandes devem ser encaminhados diretamente ao Storage com backpressure, mantendo apenas a janela inicial necessária para validar magic bytes. Não use `memoryStorage` nem spool completo em disco para vídeos grandes.

**Why:** memória estoura com buffers de até 2 GB; spool completo apenas transfere o risco para esgotamento do disco sob concorrência. Tokens também podem expirar durante a transferência, então a identidade verificada antes de ler o corpo deve permanecer válida até o fim desse request.

**How to apply:** autentique antes do parser multipart, derive caminhos da identidade verificada, valide o cabeçalho antes de transmitir o primeiro byte, propague disconnect/timeout, apague objetos parciais em falhas e limpe cópias temporárias criadas apenas no cliente nativo.