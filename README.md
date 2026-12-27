# Catraca

MVP local para bilheteria de pequenos eventos. Vendas pela vitrine e pela API compartilham lotação, portaria e painel.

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

Cada pasta contém spec.md, plano.md e contrato.md. Os relatórios ficam em relatorios/. O arquivo de estado aponta à última avaliação de cada feature.

[F01 Identidade](docs/F01) · [F02 Eventos](docs/F02) · [F03 Reservas](docs/F03) · [F04 Parceiros](docs/F04) · [F05 Vitrine](docs/F05) · [F06 Operação](docs/F06)

Wave 2 em paralelo • [F02 Gestão de eventos](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/2) e [F03 Reservas e gateway](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/1).

## Decisões

Node.js 24 com HTTP, testes e SQLite nativos reduz dependências e permite servir HTML e JSON no mesmo processo. Para R07, toda operação que disputa vagas adquire a escrita antes de ler a ocupação com [BEGIN IMMEDIATE](https://www.sqlite.org/lang_transaction.html). SQLite só permite um escritor por vez. A próxima reserva lê a anterior já confirmada no banco. O teste de carga repete 30 pedidos para cinco lugares em eventos distintos.

O desenho do gateway guarda vencimento e resultado simulado, sem cartão. Um processamento periódico aplica somente respostas ainda pendentes, inclusive após reinício. A avaliação usa um agente Codex novo sem contexto do implementador e um commit identificado por tentativa.

O servidor consulta pagamentos a cada 200 ms e na inicialização. Ao cancelar, a mesma transação retira o evento da oferta, estorna confirmados e cancela pendentes. O painel considera o preço gravado em cada ingresso e só conta check-ins de confirmados.

## Testar o produto

A seed fornece as contas. Entre como organizador e crie um evento com data futura, depois publique. Abra outra sessão como participante. Cada compra gera um ingresso. Recarregue Meus ingressos para acompanhar o resultado. Use apenas cartões fictícios de 16 dígitos, por exemplo `4000000000000001`.

|Final|Resultado|Espera aproximada|
|---|---|---|
|0001|Confirmado|3 s|
|0002 ou demais finais sem regra específica|Recusado|3 s|
|0003|Confirmado|35 s|
|0004|Recusado|35 s|

```sh
export WEB=http://localhost:3080
export API=$WEB
export KEY=catraca-local
curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"
```

Em uma instância descartável já iniciada, execute `node scripts/fluxo.mjs` com Node LTS para reproduzir os passos 2 a 16 por HTTP. O script leva cerca de dois minutos e cria dados de teste. Ele usa o gateway padrão e repete a rajada em quatro eventos. Os gates da tabela inicial usam bases isoladas e independem do servidor em execução.

## Histórico e avaliação

Na wave 2, o primeiro commit de F03 foi às 10h57, o de F02 às 11h06 e ambas tiveram commits de implementação posteriores às 11h07 de 27/12/2026 em Brasília. Os PRs acima preservam as listas de commits.

Wave 3 • [API](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/3) · [Vitrine](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/4) · [Operação](https://github.com/gabrielpupom/fullcycle-prova08-catraca/pull/5).

Cada avaliação parte de uma sessão Codex com contexto vazio, executa o contrato e registra sondas próprias. A [primeira avaliação da vitrine](docs/F05/relatorios/01.md) encontrou aceitação de cartão com espaço. A correção tem teste de regressão e [nova avaliação](docs/F05/relatorios/02.md). Para conferir o histórico de um relatório, use `git log --format="%h %ad" --date=iso -- docs/F05/relatorios/01.md`.
