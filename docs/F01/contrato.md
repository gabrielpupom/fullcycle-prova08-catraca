# F01 • Identidade • contrato

Pré-requisitos mínimos para avaliação local são Git, Docker e checkout limpo do SHA. Executar na raiz `docker compose run --rm --no-deps app node --test`. Conferir os casos abaixo nos testes e exercitar lacunas com sondas independentes em banco descartável. Registrar evidência por item. O código entre parênteses aponta ao PRD.

- T1 (A1) Reabrir a base, autenticar as três contas, cadastrar com role organizer e obter participant. Após sair, cookie antigo perde acesso.
- T2 (A2) GET /organizador retorna 403 para visitante e participante, 200 para organizador.
