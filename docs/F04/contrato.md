# F04 • Parceiros • contrato

Pré-requisitos mínimos para avaliação local são Git, Docker e checkout limpo do SHA. Executar na raiz `docker compose run --rm --no-deps app node --test`. Conferir os casos abaixo nos testes e exercitar lacunas com sondas independentes em banco descartável. Registrar evidência por item. O código entre parênteses aponta ao PRD.

- T1 (D1) Nas três rotas sem chave e com chave incorreta exigir 401 unauthorized. POST inválido inclusive JSON, e-mail ou cartão antes de evento 422 invalid_request, indisponível 404 event_not_available, cheio 409 sold_out. GET ticket ausente 404 ticket_not_found. Erros somente {error}.
- T2 (DX2) GET /events 200 array somente publicados com id,name,startsAt,priceCents,availableSeats. Verificar redução ao reservar.
- T3 (DX3) POST /events/:id/purchases com buyerEmail,cardNumber dá 202 ticketId,code,status pending sem userId. GET /tickets/:id 200 com estes campos mais eventId e checkedIn booleano nos dois canais. Duas séries 30 para 5 com 5x202 e 25x409.
