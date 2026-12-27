# F02 • Eventos • contrato

Pré-requisitos mínimos para avaliação local são Git, Docker e checkout limpo do SHA. Executar na raiz `docker compose run --rm --no-deps app node --test`. Conferir os casos abaixo nos testes e exercitar lacunas com sondas independentes em banco descartável. Registrar evidência por item. O código entre parênteses aponta ao PRD.

- T1 (B1) Criar evento válido e abrir URL da gestão. Rejeitar na criação e edição ontem, vazio, zero, fração de lugar ou preço negativo, sem alterar dados.
- T2 (B2) Verificar offers antes e depois de publicar. Com pendente e confirmado rejeitar lotação 1 e aceitar 3, ignorando recusado. Cancelado ausente e imutável.
- T3 (BX1) Tentar lista, URL, edição e publicação com B, participante e visitante. Sem dados de A e sem mutação.
