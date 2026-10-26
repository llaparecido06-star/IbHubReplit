---
name: Expo web preview 404
description: Bloqueio específico ao testar o preview web do app Expo ibhub.
---

O preview web do ibhub pode carregar uma página totalmente em branco quando o navegador solicita o bundle Metro pelo caminho `/artifacts/ibhub/index.bundle?platform=web...` e recebe 404. Reiniciar o workflow Expo e recarregar não necessariamente resolve; nesse estado não há tela de login, feed ou composer para testar.

**Why:** Um teste de navegador que não renderiza o bundle não valida publicação, uploads ou comportamento de viewport; tratar a ausência de elementos como falha do feed confundiria infraestrutura de preview com bug da aplicação.

**How to apply:** Antes de declarar que web ou mobile web foi validado, confirmar que o bundle responde e que a árvore da aplicação renderiza. Se houver 404, registrar web/mobile web como não verificados e investigar o roteamento do preview Metro antes de repetir o teste de publicação.

Para checar bundles nativos no monorepo, obtenha o caminho em
`launchAsset.url` do manifesto Expo da plataforma. Não suponha que
`/index.bundle` resolve o entrypoint do aplicativo.

**Why:** O caminho curto pode resolver na raiz do workspace e retornar um erro
de resolução de `./index`, mesmo com o entrypoint do aplicativo funcionando.

**How to apply:** Use o caminho anunciado no manifesto para verificar Android/iOS.
HTTP 200 do bundle comprova somente compilação JavaScript, não entrega de push.