import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import { events, offers } from '../src/events.mjs'
import { purchase, settle, ticket } from '../src/sales.mjs'
import { operations, operate } from '../src/operations.mjs'

test('G1, GX2, GX3 • autorização, entrada única, painel e cancelamento',async t=>{
  const db=openDb()
  const app=createApp(db,[operate,ctx=>events({...ctx,operations})]).listen(0,'127.0.0.1')
  t.after(()=>{app.close();db.close()})
  await once(app,'listening')
  const base='http://127.0.0.1:'+app.address().port
  async function login(id) {
    const r=await fetch(base+'/login',{method:'POST',redirect:'manual',
      body:new URLSearchParams({email:id+'@example.com',password:'Catraca123'})})
    return r.headers.get('set-cookie').split(';')[0]
  }
  const a=await login('a'), b=await login('b')
  async function request(action='',code='',cookie=a,id='e') {
    return fetch(base+'/organizador/'+id+action,{headers:{cookie},redirect:'manual',
      method:action?'POST':'GET',body:action?new URLSearchParams({code}):undefined})
  }
  const check=async code=>(await request('/checkin',code)).text()
  for (const id of ['e','other','draft']) {
    db.prepare("INSERT INTO events VALUES(?,'a','Jazz','2099-01-01T21:00:00Z','Bar',5,10000,?)")
      .run(id,id==='draft'?'draft':'published')
  }
  const buy=(end='0001',userId=null,eventId='e')=>purchase(db,{
    eventId,userId,buyerEmail:'p@example.com',cardNumber:'400000000000'+end
  })
  const first=buy('0001','p')
  const second=buy()
  const other=buy('0001',null,'other')
  db.exec('UPDATE events SET priceCents=15000')
  const third=buy()
  const slow=buy('0003')
  settle(db,Date.now()+5000)
  assert.equal((await request('/cancelar','',a,'draft')).status,409)
  for (const action of ['/cancelar','/checkin']) assert.equal((await request(action,first.code,b)).status,404)
  for (const code of ['ZZZZZZZZ',other.code]) assert.match(await check(code),/Ingresso inválido para este evento/)
  assert.match(await check(slow.code),/Ingresso não confirmado/)
  const attempts=await Promise.all([check(first.code),check(first.code)])
  assert.equal(attempts.filter(s=>s.includes('Entrada liberada')).length,1)
  assert.equal(attempts.filter(s=>s.includes('Ingresso já utilizado')).length,1)
  assert.equal(ticket(db,first.ticketId).checkedIn,true)
  const panel=async()=>Array.from((await (await request()).text()).matchAll(/<dd>(.*?)<\/dd>/g),m=>m[1])
  assert.deepEqual(await panel(),['3','1','1','1','R$ 350,00','0'])
  assert.equal((await request('/cancelar')).status,303)
  assert.equal(offers(db).some(e=>e.id==='e'),false)
  assert.equal(buy().error,'event_not_available')
  for (const action of ['/publicar','/editar','/cancelar']) assert.equal((await request(action)).status,409)
  assert.match(await check(other.code),/Ingresso inválido para este evento/)
  assert.match(await check(first.code),/Evento cancelado/)
  for (const after of [false,true]) {
    if (after) settle(db,Date.now()+45000)
    assert.deepEqual(await panel(),['0','0','0','0','R$ 0,00','3'])
    for (const sale of [first,second,third]) assert.equal(ticket(db,sale.ticketId).status,'refunded')
    assert.equal(ticket(db,slow.ticketId).status,'cancelled')
  }
})
