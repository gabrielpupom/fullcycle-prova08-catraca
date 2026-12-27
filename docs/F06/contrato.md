# F06 • Operação • contrato

Pré-requisitos mínimos para avaliação local são Git, Docker e checkout limpo do SHA. Executar na raiz `docker compose run --rm --no-deps app node --test`. Conferir os casos abaixo nos testes e exercitar lacunas com sondas independentes em banco descartável. Registrar evidência por item. O código entre parênteses aponta ao PRD.

- T1 (G1) Em ordem testar inexistente ou de outro evento → Ingresso inválido para este evento, cancelado → Evento cancelado, não confirmado → Ingresso não confirmado, repetido → Ingresso já utilizado, sucesso → Entrada liberada. Duas tentativas simultâneas dão um sucesso.
- T2 (GX2) Negar POST de outro dono e cancelamento de rascunho. Ao cancelar publicado conferir offers, bloqueio de edição, republicação, compra e entrada.
- T3 (GX3) Com 3 confirmados de ambos canais a 100,100,150 reais, 1 check-in e 1 pendente em 5 lugares exigir painel 3,1,1,1,R$ 350,00,0 na ordem Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados. Cancelar e exigir 0,0,0,0,R$ 0,00,3, tickets refunded e cancelled imediatamente e após settle.
