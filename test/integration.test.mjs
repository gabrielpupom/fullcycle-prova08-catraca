import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import { events, offers } from '../src/events.mjs'
import { purchase, settle } from '../src/sales.mjs'

test('R03 e R05 • preço e lotação entre gestão e reserva', async t => {
  const db = openDb()
  const server = createApp(db,[events]).listen(0,'127.0.0.1')
  t.after(() => { server.close(); db.close() })
  await once(server,'listening')
  let cookie = ''
  const post = (path,fields) => fetch('http://127.0.0.1:'+server.address().port+path,{
    method:'POST',body:new URLSearchParams(fields),headers:{cookie},redirect:'manual'
  })
  const login = await post('/login',{email:'a@example.com',password:'Catraca123'})
  cookie = login.headers.get('set-cookie').split(';')[0]
  const form = {name:'Jazz',location:'Bar',capacity:2,price:'100',startsAt:'2099-02-01T21:00'}
  const path = (await post('/organizador',form)).headers.get('location')
  assert.deepEqual(offers(db),[])
  assert.equal((await post(path+'/publicar')).status,303)
  const eventId = offers(db)[0].id
  const buy = end => purchase(db,{eventId,cardNumber:'400000000000'+end,buyerEmail:'p@example.com'})
  assert.equal(buy('0001').status,'pending')
  assert.equal(buy('0004').status,'pending')
  settle(db,Date.now()+5000)
  assert.equal(offers(db)[0].availableSeats,0)
  assert.equal((await post(path+'/editar',{...form,capacity:1})).status,409)
  settle(db,Date.now()+45000)
  assert.equal(offers(db)[0].availableSeats,1)
  assert.equal((await post(path+'/editar',{...form,price:'150,00'})).status,303)
  assert.equal(buy('0001').status,'pending')
  settle(db,Date.now()+5000)
  assert.equal(db.prepare("SELECT sum(priceCents) total FROM tickets WHERE status='confirmed'").get().total,25000)
})
