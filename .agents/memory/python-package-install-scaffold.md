---
name: Instalação Python para arquivos avulsos
description: Falha do instalador de pacotes Python no ambiente Nix durante geração de arquivos pontuais.
---

Em tarefas de exportação única, evite instalar uma dependência Python só para montar o arquivo se a biblioteca padrão atender. O instalador de pacotes Python deste workspace pode tentar gravar no Python imutável do Nix, falhar por permissão e ainda deixar um projeto Python novo e alterações de configuração na raiz.

**Why:** Uma tentativa de instalar uma biblioteca de planilhas falhou na etapa de gravação em `site-packages` do Nix, mas a preparação anterior já havia criado arquivos de projeto e reordenado a lista de pacotes de ambiente. Isso exige limpeza mesmo sem instalar a biblioteca.

**How to apply:** Para exportações avulsas, prefira formatos que a biblioteca padrão gere com segurança ou uma dependência já instalada. Se precisar instalar, confira o estado do repositório imediatamente depois; restaure efeitos incidentais pela rota de configuração validada, nunca editando o arquivo de ambiente diretamente.