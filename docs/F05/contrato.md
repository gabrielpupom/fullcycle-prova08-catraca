# F05 • Vitrine • contrato

Pré-requisitos mínimos para avaliação local são Git, Docker e checkout limpo do SHA. Executar na raiz `docker compose run --rm --no-deps app node --test`. Conferir os casos abaixo nos testes e exercitar lacunas com sondas independentes em banco descartável. Registrar evidência por item. O código entre parênteses aponta ao PRD.

- T1 (E1) Comprar uma unidade e conferir código, evento e os cinco rótulos com fixtures na carteira.
- T2 (EX1) Negar compra e carteira a visitante e organizador. Outro participante e compra externa de mesmo email não aparecem.
- T3 (EX2) Verificar vitrine anônima sem rascunho e cancelado. Lotado mostra Ingressos esgotados inclusive se esgotar entre GET e POST.
- T4 (EX3) Rejeitar cartão inválido. Ver pendente antes de settle, confirmado após 0001 e recusado após 0002 com vaga restaurada.
