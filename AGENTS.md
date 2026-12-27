# Catraca

Leia README.md, docs/PRD.md, estado.json e docs/FNN/{spec,plano,contrato}.md antes de editar. Instruções de execução em docs/tasks/. Relatórios em docs/FNN/relatorios/.

- Subir com `docker compose up -d --wait`, derrubar com `docker compose down`, gates com `docker compose run --rm --no-deps app node --test`. Testes usam SQLite isolado. Em worktree use node --test com Node 24 ou defina COMPOSE_PROJECT_NAME e PORT próprios.
- Node 24 ESM, sem pacotes externos. Use centavos inteiros, SQL parametrizado, escape de HTML e autorização no servidor. Nunca persista ou registre cartão. Mutação de estoque em transação síncrona BEGIN IMMEDIATE. Não aguarde rede em transação.
- Respeite as ondas e os arquivos atribuídos. Um worktree e PR por feature paralela. Faça commits reais de progresso, preserve histórico e horários. Sem merge pelo implementador paralelo.
- Só o coordenador Codex integra, atualiza estado e solicita avaliação Codex com contexto vazio por feature e tentativa. Avaliador executa contrato contra SHA fixo, registra data, SHA, ferramenta, modelo, veredito e evidência por item em arquivo novo. Nunca alterar relatório commitado. Se falhar, corrigir em outro commit e reavaliar. Não marcar concluída sem aprovação e integração.
