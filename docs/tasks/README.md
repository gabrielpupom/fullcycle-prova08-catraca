# Execução por ondas

|Wave|Codex|Antigravity com Gemini CLI|
|---|---|---|
|1|F01, harness, contratos e revisão independente|Aguardar base aprovada|
|2|F03 em feat/f03 e integração|[F02](F02.md) em feat/f02|
|3|F04 e F06, integração e fluxo completo|[F05](F05.md) em feat/f05|

O coordenador abre worktrees irmãs catraca-f02 e catraca-f03 da mesma main aprovada. Cada implementador começa com teste ou módulo funcional pequeno, commita e avisa o SHA. Continuar em paralelo. Antes do último commit confirmar que o outro já iniciou. Preservar os commits no PR, sem rebase, amend ou squash local. Codex revisa, solicita avaliação independente, integra por PR e registra links no README. Repetir para wave 3 após aprovação da 2. Nunca adulterar datas. Na main final clonar em pasta vazia e executar os passos 1–18 do enunciado, inclusive cartões lentos, carga repetida, down e nova subida.
