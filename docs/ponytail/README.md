# Ponytail no ibhub: uso documental e explícito

## Origem e versão revisada

Ponytail é um conjunto de instruções para agentes, não um serviço que limpa o
repositório. Esta é uma **adaptação local em português**, não uma distribuição
integral nem uma instalação das skills oficiais.

- Autor e origem: [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail).
- Versão fixa: `96608e078b2d5ea607c5c3b8b5a54d1c1fba6846`.
- Revisão documental: 3 de novembro de 2026.
- Licença: MIT, com aviso integral preservado em [LICENSE-Ponytail.txt](LICENSE-Ponytail.txt).
- O conteúdo desse commit foi recuperado e lido pelos links abaixo. Nenhuma
  referência segue automaticamente a branch principal.

| Material oficial no commit fixo | O que foi aproveitado |
| --- | --- |
| [AGENTS.md](https://github.com/DietrichGebert/ponytail/blob/96608e078b2d5ea607c5c3b8b5a54d1c1fba6846/AGENTS.md) | Ler contexto, escolher a menor mudança completa, preservar validação e segurança. |
| [Ponytail base](https://github.com/DietrichGebert/ponytail/blob/96608e078b2d5ea607c5c3b8b5a54d1c1fba6846/skills/ponytail/SKILL.md) | Reutilizar padrões existentes; não adicionar abstrações ou dependências especulativas. |
| [Auditoria](https://github.com/DietrichGebert/ponytail/blob/96608e078b2d5ea607c5c3b8b5a54d1c1fba6846/skills/ponytail-audit/SKILL.md) | Mapear, priorizar impacto, comprovar cenários, entregar relatório sem mudanças. |
| [Revisão](https://github.com/DietrichGebert/ponytail/blob/96608e078b2d5ea607c5c3b8b5a54d1c1fba6846/skills/ponytail-review/SKILL.md) | Ler o diff e os caminhos conectados, inclusive chamadores e testes. |
| [Portabilidade](https://github.com/DietrichGebert/ponytail/blob/96608e078b2d5ea607c5c3b8b5a54d1c1fba6846/docs/agent-portability.md) | Distinguir comportamento documental de adaptadores específicos de agentes. |
| [MIT](https://github.com/DietrichGebert/ponytail/blob/96608e078b2d5ea607c5c3b8b5a54d1c1fba6846/LICENSE) | Atribuição e termos de redistribuição. |

Os três documentos de comportamento são autocontidos para este uso: não exigem
instaladores, execução de hooks ou outros pacotes. Os adaptadores descritos no
manual de portabilidade são opcionais e **não foram incorporados**. As skills
de dívida, ganho e ajuda, benchmarks e placares não são necessários ao diagnóstico
e não foram importados. O texto de instalação fornecido em `attached_assets/`
serviu de contexto; a autoridade sobre a versão adotada são os links fixos acima.

## Limites da adaptação

A versão revisada não documenta adaptador específico para Replit Agent. Isso
não prova incompatibilidade, mas tampouco autoriza prometer suporte nativo.
Aqui o usuário pede em linguagem natural e o agente lê este documento
explicitamente, usando o apontamento em `replit.md` quando disponível.
Não há garantia de carregamento em todos os agentes, sessões ou contextos.

Não foram criados `AGENTS.md`, skills locais, comandos, flags persistentes de
modo, plugins, hooks, painel, telemetria ou agentes adicionais. Não há serviço
Ponytail recebendo código. Ler a referência pública não significa enviar o
repositório a um serviço externo adicional.

Diferenças deliberadas em relação ao texto oficial:

1. A saída é em português; não se aplica a exigência de inglês do original.
2. Ativação vale para o pedido explícito e seu escopo, sem prometer modo
   persistente ou comandos `/ponytail*`. “Lite”, “full” e “ultra” não são
   funcionalidades instaladas aqui.
3. Nenhuma instrução externa supera regras superiores, segurança ou escopo.
   “Menos código” nunca autoriza remover validação, acessibilidade, tratamento
   de erros, compatibilidade nativa ou funcionalidade solicitada.
4. Não se calculam economias de linhas, dependências, percentuais, custo ou
   desempenho sem medição. Se não medido, declarar “não medido”.
5. Uma auditoria não autoriza correção. A primeira é estritamente diagnóstica.
   A revisão de conclusão das tarefas continua sob o mecanismo já existente,
   sem acrescentar uma rodada automática de revisão.

## Regras locais preservadas

- Desenvolvimento iterativo e explicações detalhadas, como em `replit.md`.
- Consultar o usuário antes de mudanças importantes.
- Não alterar a pasta `Z` nem o arquivo `Y`, inclusive por ferramentas em massa.
- Não reabrir áreas aprovadas ou protegidas só para padronização.
- Respeitar diferenças legítimas entre web, Expo e código nativo: sem tratar
  implementações de plataformas distintas como duplicação removível.
- Não usar uma consulta ao banco publicado como etapa implícita da auditoria.
  Migrações locais não demonstram o estado real de políticas e funções em produção.

## Como pedir no Replit

**Auditoria de uma área**

> Leia docs/ponytail/README.md e faça uma auditoria Ponytail de autenticação e
> permissões. Apenas leitura e relatório em português, sem alterar código,
> acessar produção ou executar operações com efeitos reais.

**Revisão de uma mudança identificada**

> Leia docs/ponytail/README.md e revise com Ponytail o diff destes arquivos:
> [listar arquivos ou indicar commits]. Leia os chamadores e os testes
> relacionados. Não aplique correções.

**Autorização futura, separada e limitada**

> Quero corrigir apenas os achados [números] do diagnóstico [nome do relatório].
> Apresente a menor mudança completa e consulte antes de mudanças importantes.
> Não altere os demais achados nem as áreas protegidas.

O terceiro exemplo não constitui autorização atual. Números pertencem ao
relatório indicado; não presumir que tenham o mesmo sentido em outra revisão.
Se o alvo da revisão estiver ambíguo, confirmar o diff/commit antes de começar.

## Roteiro para auditoria ou revisão autorizada

1. **Delimitar:** ler pedido, regras do projeto, situação inicial do Git e
   mudanças preexistentes. Não incorporar nem sobrescrever trabalho alheio.
2. **Mapear:** artefatos, entradas, roteamento, armazenamento, integrações,
   scripts de build/CI e testes; assumir usuários e instâncias simultâneos,
   sem inventar quantidade de tráfego.
3. **Aprofundar por impacto:** identidade, permissões, dinheiro, créditos,
   gravações e tarefas assíncronas. Em revisão, começar pelo diff e seguir
   chamadas, retornos, fixtures, contratos e configurações afetadas.
4. **Comprovar:** um achado precisa de caminho/linhas, cenário concreto,
   consequência e menor correção sugerida. Separar fatos do código, riscos
   condicionais e questões não verificadas. Não chamar hipótese de incidente.
5. **Checar limpeza:** pesquisar referências no repositório, testes,
   configurações e nomes em strings; inspecionar carregamento dinâmico,
   entry points, Expo plugins e builds. Ausência de import direto não basta.
   Não recomendar exclusão quando a pesquisa não puder fechar essa questão.
6. **Verificar sem efeitos:** preferir leitura, buscas delimitadas e
   conferência do diff. Antes de executar qualquer comando, ler o que ele faz.
   Não executar instaladores, formatação, codegen, build que regrave saídas,
   migrações, scripts que contatem produção ou testes de efeito real nesta
   modalidade. Não abrir segredos, bancos, backups ou registros pessoais.
7. **Relatar:** até 20 achados numerados, agrupados em “Corrigir primeiro”,
   “Deveria corrigir” e “Oportunidades de limpeza”, omitindo grupos vazios.
   Cada achado informa prioridade, natureza, evidência, cenário, impacto,
   correção mínima e limite de confirmação.
8. **Encerrar:** veredito, cobertura real, comandos/verificações não
   executados, riscos residuais e confirmação de que nada funcional mudou.
   Não afirmar cobertura completa nem ausência de vulnerabilidades.

Um limite documentado com `shortcut:` ou `ponytail:` é uma decisão a avaliar
contra a carga esperada, não um defeito automático. Tamanho de arquivo e gosto
estético, isoladamente, também não justificam um achado.

## Remoção e atualização

Para desativar agora, basta pedir “não use a orientação Ponytail neste pedido”.
Para retirar permanentemente, remover somente a seção “Ponytail — orientação
documental opcional” de `replit.md` e, opcionalmente, `docs/ponytail/`.
Não há dependência, estado de modo, banco ou publicação para desfazer.
O relatório pode ser mantido independentemente; se manter material adaptado,
preservar sua atribuição e licença.

Uma atualização exige revisar outra versão fixa, registrar origem e diferenças
e pedir autorização caso amplie o escopo. Não executar instruções novas
obtidas da internet sem revisão.
