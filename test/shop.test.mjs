import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import { settle } from '../src/sales.mjs'
import { offers } from '../src/events.mjs'
import { shop } from '../src/shop.mjs'

async function setup(t) {
  const db = openDb(':memory:')
  const server = createApp(db, [shop]).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    db.close()
  })
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`

  async function request(path, cookie = '', data = undefined, method = undefined) {
    const opts = {
      headers: cookie ? { cookie } : {},
      redirect: 'manual',
      method: method ?? (data !== undefined ? 'POST' : 'GET'),
    }
    if (data !== undefined) {
      opts.body = new URLSearchParams(data)
    }
    return fetch(base + path, opts)
  }

  async function login(email, password = 'Catraca123') {
    const res = await request('/login', '', { email, password })
    assert.equal(res.status, 303)
    return res.headers.get('set-cookie').split(';')[0]
  }

  function insertEvent({
    id = randomUUID(),
    ownerId = 'a',
    name = 'Show Teste',
    startsAt = new Date(Date.now() + 10 * 86400_000).toISOString(),
    location = 'Sala Central',
    capacity = 5,
    priceCents = 4990,
    status = 'published',
  } = {}) {
    db.prepare(
      'INSERT INTO events(id,ownerId,name,startsAt,location,capacity,priceCents,status) VALUES(?,?,?,?,?,?,?,?)'
    ).run(id, ownerId, name, startsAt, location, capacity, priceCents, status)
    return id
  }

  return { db, request, login, insertEvent }
}

test('T1 (E1): compra unitária mostra evento, código e os cinco rótulos exatos na carteira', async t => {
  const { db, request, login, insertEvent } = await setup(t)
  const cookieP = await login('p@example.com')
  const eventId = insertEvent({
    name: 'Noite <Indie> & Rock',
    location: 'Palco "Principal"',
    capacity: 10,
    priceCents: 7500,
  })

  const buyRes = await request(`/comprar/${eventId}`, cookieP, { cardNumber: '4111111111110001' })
  assert.equal(buyRes.status, 303)
  assert.equal(buyRes.headers.get('location'), '/ingressos')

  const created = db.prepare('SELECT * FROM tickets WHERE eventId=? AND userId=?').get(eventId, 'p')
  assert.ok(created)
  assert.equal(created.status, 'pending')
  assert.equal(created.priceCents, 7500)

  const walletFirst = await request('/ingressos', cookieP)
  assert.equal(walletFirst.status, 200)
  const walletFirstHtml = await walletFirst.text()
  assert.ok(walletFirstHtml.includes('Noite &lt;Indie&gt; &amp; Rock'))
  assert.ok(!walletFirstHtml.includes('Noite <Indie> & Rock'))
  assert.ok(walletFirstHtml.includes('Palco &quot;Principal&quot;'))
  assert.ok(walletFirstHtml.includes(created.code))
  assert.ok(walletFirstHtml.includes('pendente'))

  // Fixtures em todos os cinco estados para Paula
  const dueAt = Date.now() + 60_000
  const insertTicket = db.prepare(
    'INSERT INTO tickets(id,code,eventId,userId,buyerEmail,priceCents,status,checkedIn,dueAt,approved) VALUES(?,?,?,?,?,?,?,?,?,?)'
  )
  insertTicket.run('fx-conf', 'CODE-CONF', eventId, 'p', 'p@example.com', 7500, 'confirmed', 0, dueAt, 1)
  insertTicket.run('fx-decl', 'CODE-DECL', eventId, 'p', 'p@example.com', 7500, 'declined', 0, dueAt, 0)
  insertTicket.run('fx-canc', 'CODE-CANC', eventId, 'p', 'p@example.com', 7500, 'cancelled', 0, dueAt, 0)
  insertTicket.run('fx-refu', 'CODE-REFU', eventId, 'p', 'p@example.com', 7500, 'refunded', 0, dueAt, 1)

  const walletReload = await request('/ingressos', cookieP)
  assert.equal(walletReload.status, 200)
  const html = await walletReload.text()
  for (const [code, label] of [
    [created.code, 'pendente'],
    ['CODE-CONF', 'confirmado'],
    ['CODE-DECL', 'recusado'],
    ['CODE-CANC', 'cancelado'],
    ['CODE-REFU', 'estornado'],
  ]) {
    assert.ok(html.includes(code), `Falta código ${code}`)
    assert.ok(html.includes(label), `Falta rótulo ${label}`)
  }
})

test('T2 (EX1): restringe compra e carteira a participante e isola outro usuário e compra externa de mesmo e-mail', async t => {
  const { db, request, login, insertEvent } = await setup(t)
  const cookieA = await login('a@example.com')
  const cookieP = await login('p@example.com')

  const signupQ = await request('/cadastro', '', {
    name: 'Queila',
    email: 'q@example.com',
    password: 'Catraca123',
  })
  assert.equal(signupQ.status, 303)
  const cookieQ = signupQ.headers.get('set-cookie').split(';')[0]
  const userQ = db.prepare('SELECT id FROM users WHERE email=?').get('q@example.com')

  const eventId = insertEvent({ name: 'Encontro Tech', capacity: 5, priceCents: 3000 })

  // Visitante e organizador não acessam compra nem carteira
  for (const [label, cookie] of [['visitante', ''], ['organizador', cookieA]]) {
    assert.equal((await request('/ingressos', cookie)).status, 403, `carteira ${label}`)
    assert.equal(
      (await request(`/comprar/${eventId}`, cookie, { cardNumber: '4111111111110001' })).status,
      403,
      `compra ${label}`
    )
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0)

  // Compra de outro participante (Queila)
  const buyQ = await request(`/comprar/${eventId}`, cookieQ, { cardNumber: '4111111111110001' })
  assert.equal(buyQ.status, 303)
  const ticketQ = db.prepare('SELECT code FROM tickets WHERE userId=?').get(userQ.id)
  assert.ok(ticketQ)

  // Compra externa (parceiro, userId = null) com mesmo e-mail de Paula
  db.prepare(
    'INSERT INTO tickets(id,code,eventId,userId,buyerEmail,priceCents,status,checkedIn,dueAt,approved) VALUES(?,?,?,?,?,?,?,?,?,?)'
  ).run('ext-1', 'PARTNER-SAME-EMAIL', eventId, null, 'p@example.com', 3000, 'confirmed', 0, Date.now() + 60_000, 1)

  const walletP = await request('/ingressos', cookieP)
  assert.equal(walletP.status, 200)
  const htmlP = await walletP.text()
  assert.ok(!htmlP.includes(ticketQ.code), 'Ingresso de outro participante não deve aparecer')
  assert.ok(!htmlP.includes('PARTNER-SAME-EMAIL'), 'Compra externa com mesmo e-mail não deve aparecer')
})

test('T3 (EX2): vitrine pública oculta rascunho/cancelado e indica Ingressos esgotados inclusive na disputa final', async t => {
  const { db, request, login, insertEvent } = await setup(t)
  const pubId = insertEvent({ name: 'Evento Publicado', location: 'Arena 1', capacity: 1, priceCents: 5500, status: 'published' })
  insertEvent({ name: 'Rascunho Secreto', status: 'draft' })
  insertEvent({ name: 'Evento Cancelado', status: 'cancelled' })

  // Vitrine anônima
  const anon = await request('/')
  assert.equal(anon.status, 200)
  const anonHtml = await anon.text()
  assert.ok(anonHtml.includes('Evento Publicado'))
  assert.ok(anonHtml.includes('Arena 1'))
  assert.ok(anonHtml.includes('55,00'))
  assert.ok(anonHtml.includes('href="/login"'))
  assert.ok(!anonHtml.includes(`/comprar/${pubId}`))
  assert.ok(!anonHtml.includes('Rascunho Secreto'))
  assert.ok(!anonHtml.includes('Evento Cancelado'))

  // Participante vê formulário e disputa a última vaga
  const cookieP = await login('p@example.com')
  const homeP = await request('/', cookieP)
  assert.equal(homeP.status, 200)
  assert.ok((await homeP.text()).includes(`action="/comprar/${pubId}"`))

  const firstBuy = await request(`/comprar/${pubId}`, cookieP, { cardNumber: '4111111111110001' })
  assert.equal(firstBuy.status, 303)

  // Esgotamento entre GET e POST
  const secondBuy = await request(`/comprar/${pubId}`, cookieP, { cardNumber: '4111111111110001' })
  assert.equal(secondBuy.status, 409)
  assert.ok((await secondBuy.text()).includes('Ingressos esgotados'))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE eventId=?').get(pubId).n, 1)

  // Vitrine passa a mostrar Ingressos esgotados sem botão de compra
  const afterSoldOut = await request('/', cookieP)
  const soldOutHtml = await afterSoldOut.text()
  assert.ok(soldOutHtml.includes('Ingressos esgotados'))
  assert.ok(!soldOutHtml.includes(`action="/comprar/${pubId}"`))
})

test('T4 (EX3): rejeita cartão inválido, exibe pendente antes de settle, confirma 0001 e recusa 0002 liberando vaga', async t => {
  const { db, request, login, insertEvent } = await setup(t)
  const cookieP = await login('p@example.com')

  const evApprove = insertEvent({ name: 'Show Aprovado', capacity: 1, priceCents: 4000 })
  const evDecline = insertEvent({ name: 'Show Recusado', capacity: 1, priceCents: 4000 })

  // Cartão inválido não grava e não ecoa número
  for (const bad of ['', '1234', '411111111111abcd', '41111111111111119', ' 4000000000000001', '4000000000000001 ']) {
    const res = await request(`/comprar/${evApprove}`, cookieP, { cardNumber: bad })
    assert.equal(res.status, 422)
    const body = await res.text()
    if (bad.length >= 4) assert.ok(!body.includes(bad), 'Não deve ecoar cartão')
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 0)

  // Compra com final 0001 (aprova após settle)
  assert.equal(
    (await request(`/comprar/${evApprove}`, cookieP, { cardNumber: '4111111111110001' })).status,
    303
  )
  // Compra com final 0002 (recusa após settle e libera vaga)
  assert.equal(
    (await request(`/comprar/${evDecline}`, cookieP, { cardNumber: '4111111111110002' })).status,
    303
  )

  const tApprove = db.prepare('SELECT code,status FROM tickets WHERE eventId=?').get(evApprove)
  const tDecline = db.prepare('SELECT code,status FROM tickets WHERE eventId=?').get(evDecline)
  assert.equal(tApprove.status, 'pending')
  assert.equal(tDecline.status, 'pending')
  assert.equal(offers(db).find(o => o.id === evDecline).availableSeats, 0)

  const beforeSettleHtml = await (await request('/ingressos', cookieP)).text()
  assert.ok(beforeSettleHtml.includes(tApprove.code))
  assert.ok(beforeSettleHtml.includes(tDecline.code))
  assert.ok(beforeSettleHtml.includes('pendente'))

  // Simula vencimento com settle
  settle(db, Date.now() + 10_000)

  const afterApprove = db.prepare('SELECT status FROM tickets WHERE eventId=?').get(evApprove).status
  const afterDecline = db.prepare('SELECT status FROM tickets WHERE eventId=?').get(evDecline).status
  assert.equal(afterApprove, 'confirmed')
  assert.equal(afterDecline, 'declined')

  const afterSettleHtml = await (await request('/ingressos', cookieP)).text()
  assert.ok(afterSettleHtml.includes('confirmado'))
  assert.ok(afterSettleHtml.includes('recusado'))

  // Vaga restaurada após recusa
  assert.equal(offers(db).find(o => o.id === evApprove).availableSeats, 0)
  assert.equal(offers(db).find(o => o.id === evDecline).availableSeats, 1)
  const homeAfter = await (await request('/')).text()
  assert.ok(homeAfter.includes('Show Recusado'))
  assert.ok(homeAfter.includes('Ingressos esgotados'))
})
