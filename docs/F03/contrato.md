# F03 • Reservas • contrato

Pré-requisitos mínimos para avaliação local são Git, Docker e checkout limpo do SHA. Executar na raiz `docker compose run --rm --no-deps app node --test`. Conferir os casos abaixo nos testes e exercitar lacunas com sondas independentes em banco descartável. Registrar evidência por item. O código entre parênteses aponta ao PRD.

- T1 (C1) Disparar duas séries de 30 reservas em eventos distintos de 5 vagas. Exigir 5 pending e 25 sold_out por série. Rascunho, ausente e cancelado retornam event_not_available.
- T2 (C2) Comparar códigos e testar 0001 a 0004 e outro final antes e depois do vencimento com relógio controlado. Conferir liberação na recusa e preservação de cancelled e refunded.
- T3 (CX1) Rejeitar cartão curto e não numérico sem linha. Comprar a 10000 e 15000 centavos e verificar snapshots e userId de cada canal.
