# Catraca • PRD do MVP

Uma casa pequena precisa vender pela web e por parceiros sem prometer o mesmo lugar duas vezes. O organizador controla a porta e acompanha a receita de cada evento. Visitantes consultam a programação sem conta.

## Grafo e ondas

Cada seta sai do provedor para o consumidor. A coluna Consome enumera todas as arestas diretas.

|Wave|ID|Entrega / provê|Consome|
|---|---|---|---|
|1|F01|Identidade, sessão, autorização, esquema e transação|—|
|2|F02|Gestão, publicação, leitura de oferta e proteção do evento|F01|
|2|F03|Reserva atômica, consulta de ingresso e gateway|F01|
|3|F04|API de parceiros|F02, F03|
|3|F05|Vitrine e carteira|F01, F02, F03|
|3|F06|Portaria, cancelamento e painel|F02, F03|

```mermaid
graph LR
F01 --> F02
F01 --> F03
F01 --> F05
F02 --> F04
F03 --> F04
F02 --> F05
F03 --> F05
F02 --> F06
F03 --> F06
```

Só iniciar a próxima onda após integrar e aprovar a anterior. Na mesma onda usar fixtures para irmãos. A integração dos canais é verificada na main. Cada X abaixo identifica o provedor pelo número após X e pertence à feature da seção.

## Aceite

### F01
- A1 (R13) Seed repetível preserva dois organizadores e um participante. Cadastro público cria apenas participante, login identifica a conta e saída invalida a sessão.
- A2 (R13) Área restrita rejeita visitante e participante. Organizador autenticado entra.

### F02
- B1 (R01, R04) Criar e editar por URL própria exige nome, local, início futuro, lotação inteira positiva e preço positivo.
- B2 (R02, R03) Rascunho ausente da oferta aparece ao publicar. Aumentar lotação funciona e reduzir abaixo dos pendentes mais confirmados falha.
- BX1 (R13) Sessão de outro organizador não lista, lê nem opera o evento. Visitante e participante também não acessam.

### F03
- C1 (R05, R06, R07) Uma reserva retorna pendente imediatamente. Só publicado aceita. Em duas rajadas de 30 para 5 lugares há 5 sucessos e 25 esgotados em cada.
- C2 (R08, R09, R11) Código único. Finais 0001/0002 aprovam/recusam em 2–5 s, 0003/0004 em 30–40 s, demais recusam em 2–5 s. Recusa libera vaga e resposta tardia preserva estados finais.
- CX1 (R03, R06) Transação de F01 preserva preço da compra e vínculo opcional com participante. Cartão diferente de 16 dígitos não grava nada.

### F04
- D1 (R06, R07) Respostas e precedência conforme contrato HTTP, incluindo chave nas três rotas.
- DX2 (R02, R05) GET lista somente oferta de F02 com vagas e preço atuais.
- DX3 (R06, R07, R09) POST usa reserva comum sem vínculo e GET consulta ambos os canais. Rajadas HTTP respeitam a lotação.

### F05
- E1 (R06, R09) Compra unitária mostra evento, código e rótulo em Meus ingressos.
- EX1 (R13, R09) Só participante compra e vê apenas sua carteira, sem compras externas do mesmo e-mail.
- EX2 (R02, R05, R07) Vitrine pública reflete oferta e indica Ingressos esgotados se cheia.
- EX3 (R06, R08) Compra mostra pendente sem esperar, depois confirmado ou recusado ao recarregar. Recusa restaura disponibilidade.

### F06
- G1 (R10) Check-in por código segue a ordem e mensagens exatas do contrato, serializa tentativas e mantém status separado.
- GX2 (R04, R11, R13) Na gestão só o dono cancela publicado. Operação irreversível retira da oferta e bloqueia venda, edição, publicação e entrada.
- GX3 (R03, R05, R11, R12) Painel agrega os dois canais pelo preço histórico. Em até 10 s cancelamento estorna confirmados e cancela pendentes, mesmo após respostas tardias.

## Fora de escopo

Deploy, pagamento real, notificações, app móvel, cadastro público de organizador, compras em lote, assentos, transferência, cancelamento individual e atualizações em tempo real. Horários de formulário em Brasília (UTC−03).
