# Catraca

MVP local para bilheteria de pequenos eventos. Em construção. Confira [o estado](estado.json) antes de testar.

## Como rodar

Linux ou macOS, Git e Docker com Compose v2. Na raiz do clone execute um comando por operação.

|Operação|Comando|
|---|---|
|Subir com seed| `docker compose up -d --wait` |
|Derrubar preservando dados| `docker compose down` |
|Gates com testes automatizados| `docker compose run --rm --no-deps app node --test` |

## Endereços e credenciais locais

WEB e API usam http://localhost:3080. Gestão em /organizador. A API usa o prefixo /api/partner e o cabeçalho X-Api-Key com valor `catraca-local`.

|Perfil|E-mail|Senha|
|---|---|---|
|Organizador A|a@example.com|Catraca123|
|Organizador B|b@example.com|Catraca123|
|Participante|p@example.com|Catraca123|

## Mapa dos artefatos

[PRD](docs/PRD.md) · [Estado](estado.json) · [AGENTS](AGENTS.md) · [Divisão](docs/tasks/README.md)

Cada pasta contém spec.md, plano.md e contrato.md. As avaliações entram em relatorios/ conforme a execução.

[F01 Identidade](docs/F01) · [F02 Eventos](docs/F02) · [F03 Reservas](docs/F03) · [F04 Parceiros](docs/F04) · [F05 Vitrine](docs/F05) · [F06 Operação](docs/F06)

Wave 2 em paralelo • [F02 Gestão de eventos](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/2) e [F03 Reservas e gateway](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/1).

## Decisões

Node.js 24 com HTTP, testes e SQLite nativos reduz dependências e permite servir HTML e JSON no mesmo processo. Para R07, toda operação que disputa vagas adquire a escrita antes de ler a ocupação com [BEGIN IMMEDIATE](https://www.sqlite.org/lang_transaction.html). SQLite só permite um escritor por vez. A próxima reserva lê a anterior já confirmada no banco. O teste de carga deve repetir 30 pedidos para cinco lugares em eventos distintos.

O desenho do gateway guarda vencimento e resultado simulado, sem cartão. Um processamento periódico aplica somente respostas ainda pendentes, inclusive após reinício. A avaliação usa um agente Codex novo sem contexto do implementador e um commit identificado por tentativa.
