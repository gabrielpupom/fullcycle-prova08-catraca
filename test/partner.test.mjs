import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import { purchase } from '../src/sales.mjs'
import { partner } from '../src/partner.mjs'

const body = {buyerEmail:'p@example.com',cardNumber:'4000000000000001'}
const startsAt = '2099-05-05T21:00:00Z'
async function setup(t) {
  const db = openDb()
  const app = createApp(db,[partner]).listen(0,'127.0.0.1')
  t.after(()=>{app.close(); db.close()})
  await once(app,'listening')
  function insert(id,capacity=1,status='published') {
    db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?)')
      .run(id,'a','Jazz',startsAt,'Bar',capacity,10000,status)
  }
  insert('e')
  insert('draft',1,'draft')
  insert('cancelled',1,'cancelled')
  async function api(path,data,key='catraca-local') {
    const headers = {'Content-Type':'application/json'}
    if (key) headers['X-Api-Key']=key
    const response = await fetch('http://127.0.0.1:'+app.address().port+'/api/partner'+path,{
      headers,method:data===undefined?'GET':'POST',
      body:typeof data==='string'?data:JSON.stringify(data)
    })
    return [response.status,await response.json()]
  }
  return {db,insert,api}
}

test('D1 • autenticação e precedência de erros',async t=>{
  const {api}=await setup(t)
  for (const key of [null,'bad']) {
    for (const [path,data] of [['/events'],['/tickets/x'],['/events/x/purchases','{']]) {
      assert.deepEqual(await api(path,data,key),[401,{error:'unauthorized'}])
    }
  }
  for (const data of ['{',null,{},[],{...body,buyerEmail:'a@b'},{...body,cardNumber:123},{...body,cardNumber:'123'}]) {
    assert.deepEqual(await api('/events/x/purchases',data),[422,{error:'invalid_request'}])
  }
  for (const id of ['x','draft','cancelled']) {
    assert.deepEqual(await api('/events/'+id+'/purchases',body),[404,{error:'event_not_available'}])
  }
  assert.deepEqual(await api('/tickets/x'),[404,{error:'ticket_not_found'}])
})

test('DX2 e DX3 • oferta e consulta de ambos os canais',async t=>{
  const {api,db,insert}=await setup(t)
  const event={id:'e',name:'Jazz',priceCents:10000,startsAt,availableSeats:1}
  assert.deepEqual(await api('/events'),[200,[event]])
  const [status,result]=await api('/events/e/purchases',{...body,userId:'p'})
  assert.equal(status,202)
  assert.deepEqual(Object.keys(result).sort(),['code','status','ticketId'])
  assert.equal(result.status,'pending')
  assert.equal(db.prepare('SELECT userId FROM tickets').get().userId,null)
  assert.deepEqual(await api('/events'),[200,[{...event,availableSeats:0}]])
  assert.deepEqual(await api('/events/e/purchases',body),[409,{error:'sold_out'}])
  insert('web')
  const web=purchase(db,{...body,userId:'p',eventId:'web'})
  for (const [eventId,sale] of [['e',result],['web',web]]) {
    assert.deepEqual(await api('/tickets/'+sale.ticketId),[200,{...sale,eventId,checkedIn:false}])
  }
})

test('DX3 • 30 requisições simultâneas para 5 vagas, duas rodadas',async t=>{
  const {api,insert}=await setup(t)
  for (const id of ['E4','E5']) {
    insert(id,5)
    const results=await Promise.all(Array.from({length:30},()=>api('/events/'+id+'/purchases',body)))
    assert.equal(results.filter(([s])=>s===202).length,5)
    assert.equal(results.filter(([s,v])=>s===409 && v.error==='sold_out').length,25)
  }
})
