import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import { events, offers, owned } from '../src/events.mjs'

function futureLocal(days = 10, time = '20:00') {
  const d = new Date(Date.now() + days * 86400_000)
  const local = new Date(d.getTime() - 3 * 3600_000)
  return `${local.toISOString().slice(0, 10)}T${time}`
}

function pastLocal(days = 1, time = '20:00') {
  const d = new Date(Date.now() - days * 86400_000)
  const local = new Date(d.getTime() - 3 * 3600_000)
  return `${local.toISOString().slice(0, 10)}T${time}`
}

function localToUtcIso(localStr) {
  return new Date(`${localStr}:00-03:00`).toISOString()
}

async function setup(t, wrapHandler) {
  const db = openDb(':memory:')
  const handler = wrapHandler ? ctx => wrapHandler(ctx, events) : events
  const server = createApp(db, [handler]).listen(0, '127.0.0.1')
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
      method: method ?? (data ? 'POST' : 'GET'),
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

  return { db, request, login }
}

async function createEvent(request, cookie, overrides = {}) {
  const startsAt = overrides.startsAt ?? futureLocal(15, '19:30')
  const payload = {
    name: 'Show de Jazz',
    startsAt,
    location: 'Sala Azul',
    capacity: '10',
    price: '49,90',
    ...overrides,
  }
  const res = await request('/organizador', cookie, payload)
  return { res, payload }
}

test('T1 (B1): cria evento válido, abre URL direta, preenche edição e escapa HTML', async t => {
  const { db, request, login } = await setup(t)
  const cookieA = await login('a@example.com')
  const startsAt = futureLocal(12, '20:15')

  const { res } = await createEvent(request, cookieA, {
    name: 'Noite <MPB> & Jazz',
    startsAt,
    location: 'Teatro "Central"',
    capacity: '25',
    price: '49,90',
  })
  assert.equal(res.status, 303)
  const locationHeader = res.headers.get('location')
  assert.match(locationHeader, /^\/organizador\/[^/]+$/)
  const eventId = locationHeader.split('/').pop()

  const row = db.prepare('SELECT * FROM events WHERE id=?').get(eventId)
  assert.ok(row)
  assert.equal(row.ownerId, 'a')
  assert.equal(row.name, 'Noite <MPB> & Jazz')
  assert.equal(row.location, 'Teatro "Central"')
  assert.equal(row.startsAt, localToUtcIso(startsAt))
  assert.equal(row.capacity, 25)
  assert.equal(row.priceCents, 4990)
  assert.equal(row.status, 'draft')

  const detail = await request(locationHeader, cookieA)
  assert.equal(detail.status, 200)
  const html = await detail.text()
  assert.ok(html.includes('Noite &lt;MPB&gt; &amp; Jazz'))
  assert.ok(!html.includes('Noite <MPB> & Jazz'))
  assert.ok(html.includes('Teatro &quot;Central&quot;'))
  assert.ok(html.includes(`value="${startsAt}"`))
  assert.ok(html.includes('value="25"'))
  assert.ok(html.includes('49,90') || html.includes('49.90'))
  assert.ok(html.includes(`/organizador/${eventId}`))

  const list = await request('/organizador', cookieA)
  assert.equal(list.status, 200)
  const listHtml = await list.text()
  assert.ok(listHtml.includes(`href="/organizador/${eventId}"`))

  const { res: resDot } = await createEvent(request, cookieA, {
    name: 'Peça Clássica',
    startsAt: futureLocal(20, '18:00'),
    location: 'Auditório',
    capacity: '8',
    price: '120.5',
  })
  assert.equal(resDot.status, 303)
  const idDot = resDot.headers.get('location').split('/').pop()
  assert.equal(db.prepare('SELECT priceCents FROM events WHERE id=?').get(idDot).priceCents, 12050)
})

test('T1 (B1): rejeita dados inválidos na criação e na edição sem alterar o banco', async t => {
  const { db, request, login } = await setup(t)
  const cookieA = await login('a@example.com')
  const validStart = futureLocal(14, '21:00')

  const invalidCases = [
    ['nome vazio', { name: '   ' }],
    ['local vazio', { location: '' }],
    ['data ontem', { startsAt: pastLocal(1, '20:00') }],
    ['data inválida no calendário', { startsAt: '2027-02-30T20:00' }],
    ['data malformada', { startsAt: 'amanha' }],
    ['lotação zero', { capacity: '0' }],
    ['lotação negativa', { capacity: '-3' }],
    ['lotação fracionária ponto', { capacity: '5.5' }],
    ['lotação fracionária vírgula', { capacity: '5,5' }],
    ['preço zero', { price: '0' }],
    ['preço zero centavos', { price: '0,00' }],
    ['preço negativo', { price: '-10,00' }],
    ['preço com três casas', { price: '10.123' }],
    ['preço vazio', { price: '' }],
  ]

  for (const [label, override] of invalidCases) {
    const { res } = await createEvent(request, cookieA, override)
    assert.equal(res.status, 422, `Criação deveria rejeitar: ${label}`)
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 0)

  const { res: okRes } = await createEvent(request, cookieA, {
    name: 'Evento Original',
    startsAt: validStart,
    location: 'Galpão 1',
    capacity: '12',
    price: '80,00',
  })
  assert.equal(okRes.status, 303)
  const eventId = okRes.headers.get('location').split('/').pop()
  const before = db.prepare('SELECT * FROM events WHERE id=?').get(eventId)

  for (const [label, override] of invalidCases) {
    const res = await request(`/organizador/${eventId}/editar`, cookieA, {
      name: 'Evento Original',
      startsAt: validStart,
      location: 'Galpão 1',
      capacity: '12',
      price: '80,00',
      ...override,
    })
    assert.equal(res.status, 422, `Edição deveria rejeitar: ${label}`)
    assert.deepEqual(db.prepare('SELECT * FROM events WHERE id=?').get(eventId), before, label)
  }
})

test('T2 (B2): offers, publicação, ajuste de lotação com todos os estados de ingresso e evento cancelado', async t => {
  const { db, request, login } = await setup(t)
  const cookieA = await login('a@example.com')
  const startsAt = futureLocal(18, '20:00')

  const { res: createRes } = await createEvent(request, cookieA, {
    name: 'Festival de Verão',
    startsAt,
    location: 'Praça Norte',
    capacity: '5',
    price: '100,00',
  })
  const eventId = createRes.headers.get('location').split('/').pop()

  assert.deepEqual(offers(db), [])

  const pubRes = await request(`/organizador/${eventId}/publicar`, cookieA, {})
  assert.equal(pubRes.status, 303)
  assert.equal(db.prepare('SELECT status FROM events WHERE id=?').get(eventId).status, 'published')

  let currentOffers = offers(db)
  assert.equal(currentOffers.length, 1)
  assert.deepEqual(currentOffers[0], {
    id: eventId,
    name: 'Festival de Verão',
    startsAt: localToUtcIso(startsAt),
    location: 'Praça Norte',
    capacity: 5,
    priceCents: 10000,
    availableSeats: 5,
  })

  const dueAt = Date.now() + 60_000
  const insertTicket = db.prepare(
    'INSERT INTO tickets(id,code,eventId,userId,buyerEmail,priceCents,status,checkedIn,dueAt,approved) VALUES(?,?,?,?,?,?,?,?,?,?)'
  )
  insertTicket.run('t1', 'CODE-0001', eventId, 'p', 'p@example.com', 10000, 'pending', 0, dueAt, 1)
  insertTicket.run('t2', 'CODE-0002', eventId, null, 'ext@example.com', 10000, 'confirmed', 0, dueAt, 1)
  insertTicket.run('t3', 'CODE-0003', eventId, null, 'dec@example.com', 10000, 'declined', 0, dueAt, 0)
  insertTicket.run('t4', 'CODE-0004', eventId, null, 'can@example.com', 10000, 'cancelled', 0, dueAt, 0)
  insertTicket.run('t5', 'CODE-0005', eventId, null, 'ref@example.com', 10000, 'refunded', 0, dueAt, 1)

  assert.equal(offers(db)[0].availableSeats, 3)

  const reduceFail = await request(`/organizador/${eventId}/editar`, cookieA, {
    name: 'Festival de Verão',
    startsAt,
    location: 'Praça Norte',
    capacity: '1',
    price: '120,00',
  })
  assert.equal(reduceFail.status, 409)
  assert.equal(db.prepare('SELECT capacity FROM events WHERE id=?').get(eventId).capacity, 5)

  const reduceOk = await request(`/organizador/${eventId}/editar`, cookieA, {
    name: 'Festival de Verão',
    startsAt,
    location: 'Praça Norte',
    capacity: '3',
    price: '120,00',
  })
  assert.equal(reduceOk.status, 303)
  assert.equal(offers(db)[0].capacity, 3)
  assert.equal(offers(db)[0].availableSeats, 1)
  assert.equal(offers(db)[0].priceCents, 12000)

  const increaseOk = await request(`/organizador/${eventId}/editar`, cookieA, {
    name: 'Festival de Verão',
    startsAt,
    location: 'Praça Norte',
    capacity: '8',
    price: '150,00',
  })
  assert.equal(increaseOk.status, 303)
  assert.equal(offers(db)[0].capacity, 8)
  assert.equal(offers(db)[0].availableSeats, 6)
  assert.equal(db.prepare('SELECT priceCents FROM tickets WHERE id=?').get('t2').priceCents, 10000)

  db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(eventId)
  assert.deepEqual(offers(db), [])

  const editCancelled = await request(`/organizador/${eventId}/editar`, cookieA, {
    name: 'Tentativa',
    startsAt,
    location: 'Outro',
    capacity: '10',
    price: '99,00',
  })
  assert.equal(editCancelled.status, 409)
  assert.equal(db.prepare('SELECT name FROM events WHERE id=?').get(eventId).name, 'Festival de Verão')

  const pubCancelled = await request(`/organizador/${eventId}/publicar`, cookieA, {})
  assert.equal(pubCancelled.status, 409)
  assert.equal(db.prepare('SELECT status FROM events WHERE id=?').get(eventId).status, 'cancelled')
})

test('T3 (BX1): isola eventos de A contra organizador B, participante e visitante e respeita hook de F06', async t => {
  const calls = []
  const { db, request, login } = await setup(t, (ctx, handler) =>
    handler({
      ...ctx,
      operations: (conn, event) => {
        calls.push(event.id)
        return `<section data-ops="${event.id}">Painel F06</section>`
      },
    })
  )
  const cookieA = await login('a@example.com')
  const cookieB = await login('b@example.com')
  const cookieP = await login('p@example.com')
  const startsAt = futureLocal(16, '19:00')

  const { res } = await createEvent(request, cookieA, {
    name: 'Segredo Exclusivo de Ana',
    startsAt,
    location: 'Sala Privada',
    capacity: '6',
    price: '55,00',
  })
  const eventId = res.headers.get('location').split('/').pop()
  const before = db.prepare('SELECT * FROM events WHERE id=?').get(eventId)

  const userA = { id: 'a', role: 'organizer' }
  const userB = { id: 'b', role: 'organizer' }
  const userP = { id: 'p', role: 'participant' }
  assert.equal(owned(db, userA, eventId)?.id, eventId)
  assert.equal(owned(db, userB, eventId), undefined)
  assert.equal(owned(db, userP, eventId), undefined)
  assert.equal(owned(db, null, eventId), undefined)

  const listB = await request('/organizador', cookieB)
  assert.equal(listB.status, 200)
  const listBHtml = await listB.text()
  assert.ok(!listBHtml.includes('Segredo Exclusivo de Ana'))
  assert.ok(!listBHtml.includes(eventId))

  const getB = await request(`/organizador/${eventId}`, cookieB)
  assert.equal(getB.status, 404)
  assert.ok(!(await getB.text()).includes('Segredo Exclusivo de Ana'))

  const editB = await request(`/organizador/${eventId}/editar`, cookieB, {
    name: 'Invasão',
    startsAt,
    location: 'Outro',
    capacity: '20',
    price: '1,00',
  })
  assert.equal(editB.status, 404)
  assert.deepEqual(db.prepare('SELECT * FROM events WHERE id=?').get(eventId), before)

  const pubB = await request(`/organizador/${eventId}/publicar`, cookieB, {})
  assert.equal(pubB.status, 404)
  assert.deepEqual(db.prepare('SELECT * FROM events WHERE id=?').get(eventId), before)

  for (const [label, cookie] of [['participante', cookieP], ['visitante', '']]) {
    assert.equal((await request('/organizador', cookie)).status, 403, label)
    assert.equal((await request(`/organizador/${eventId}`, cookie)).status, 403, label)
    assert.equal((await request('/organizador', cookie, {
      name: 'X', startsAt, location: 'Y', capacity: '1', price: '1',
    })).status, 403, label)
    assert.equal((await request(`/organizador/${eventId}/editar`, cookie, {
      name: 'X', startsAt, location: 'Y', capacity: '1', price: '1',
    })).status, 403, label)
    assert.equal((await request(`/organizador/${eventId}/publicar`, cookie, {})).status, 403, label)
  }

  assert.deepEqual(calls, [])

  const getA = await request(`/organizador/${eventId}`, cookieA)
  assert.equal(getA.status, 200)
  assert.ok((await getA.text()).includes(`data-ops="${eventId}"`))
  assert.deepEqual(calls, [eventId])
})
