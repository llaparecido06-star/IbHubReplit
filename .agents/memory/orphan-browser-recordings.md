---
name: Gravações órfãs de testes
description: Recursos de gravação podem sobreviver ao cancelamento do navegador e prejudicar validações.
---
Ao cancelar uma validação de navegador, não presuma que a gravação foi encerrada.
Se um typecheck sem diagnóstico termina com código -1, confira pressão de memória
e processos antes de alterar código ou repetir verificações.

**Why:** Neste ambiente, duas gravações ffmpeg com pai PID 1 sobreviveram a testes
cancelados, consumindo juntas mais de 3 GB de uma máquina de 8 GB. O typecheck
voltou a concluir após encerrar somente esses gravadores órfãos identificados.

**How to apply:** Peça ao tester para fechar navegador/contexto e gravação ao
final. Em caso de falha, confirme comando, pai e tempo de execução antes de
encerrar um processo órfão específico. Não encerre indiscriminadamente Xvnc,
Chrome, servidores nem processos de outros agentes. Evite typechecks pesados
simultâneos à gravação quando houver pouca memória.
