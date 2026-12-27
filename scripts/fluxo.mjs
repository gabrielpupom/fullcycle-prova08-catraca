// Exercita somente HTTP, com relógio real. Use uma instância descartável.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const base = process.env.WEB ?? 'http://127.0.0.1:3080'
const run = Date.now()
const key = 'catraca-local'
const card = end => '400000000000'+end
const future = new Date(run+31*86400000).toISOString().slice(0,10)+'T20:00'
const path = id => '/organizador/'+id
const order = id => '/events/'+id+'/purchases'
const data = end => ({buyerEmail:'p@example.com',cardNumber:card(end)})
async function web(url,cookie='',form,status=form?303:200) {
  const response = await fetch(base+url,{redirect:'manual',headers:{cookie},
    method:form?'POST':'GET',body:form?new URLSearchParams(form):undefined})
  assert.equal(response.status,status,url)
  return {html:await response.text(),cookie:response.headers.get('set-cookie')?.split(';')[0],
    location:response.headers.get('location')}
}
async function api(url,body,status=body?202:200,token=key) {
  const headers={'Content-Type':'application/json'}
  if (token) headers['X-Api-Key']=token
  const response=await fetch(base+'/api/partner'+url,{
    headers,method:body?'POST':'GET',body:JSON.stringify(body)
  })
  assert.equal(response.status,status,url)
  return response.json()
}
const find=async id=>(await api('/events')).find(e=>e.id===id)
const ticket=async t=>api('/tickets/'+t.ticketId)
async function buy(id,end) {
  const sale=await api(order(id),data(end))
  assert.equal(sale.status,'pending')
  assert.ok(sale.code && sale.ticketId)
  return sale
}
const login=async id=>(await web('/login','',{email:id+'@example.com',password:'Catraca123'})).cookie
const a=await login('a'), b=await login('b'), p=await login('p')
const fields=(name,capacity,price)=>({name:name+'-'+run,startsAt:future,location:'Bar',capacity,price})
async function create(owner,form,publish=true) {
  const id=(await web('/organizador',owner,form)).location.split('/').pop()
  if (publish) await web(path(id)+'/publicar',owner,{})
  return id
}
async function panel(id,expected) {
  const page=(await web(path(id),a)).html
  assert.deepEqual(Array.from(page.matchAll(/<dd>(.*?)<\/dd>/g),m=>m[1]),expected)
}
async function check(id,code,message) {
  const page=(await web(path(id)+'/checkin',a,{code},200)).html
  assert.ok(page.includes('<strong>'+message+'</strong>'),message)
}
const e1=await create(a,fields('E1',2,100),false)
assert.ok(!(await web('/')).html.includes('E1-'+run))
assert.equal(await find(e1),undefined)
await web('/organizador',a,{...fields('Ontem',1,10),startsAt:'2000-01-01T20:00'},422)
await web(path(e1)+'/publicar',a,{})
assert.ok((await web('/')).html.includes('E1-'+run))
const event=await find(e1)
assert.equal(event.availableSeats,2)
assert.equal(event.priceCents,10000)
const user=(await web('/cadastro','',{name:'Visitante',email:run+'@example.com',password:'Catraca123'})).cookie
assert.equal((await web('/comprar/'+e1,user,{cardNumber:card('0001')})).location,'/ingressos')
const wallet=async ()=>(await web('/ingressos',user)).html
const initial=await wallet()
assert.ok(initial.includes('E1-'+run) && initial.includes('pendente'))
const c1=initial.match(/Código:<\/strong> (\w+)/)[1]
await sleep(4000)
assert.ok((await wallet()).includes('confirmado'))
const t2=await buy(e1,'0004')
assert.equal((await find(e1)).availableSeats,0)
assert.deepEqual(await api(order(e1),data('0001'),409),{error:'sold_out'})
assert.ok((await web('/',user)).html.includes('Ingressos esgotados'))
console.log('2–7 OK • aguardando recusa lenta')
await sleep(45000)
assert.equal((await ticket(t2)).status,'declined')
assert.equal((await find(e1)).availableSeats,1)
const t3=await buy(e1,'0001')
await sleep(4000)
assert.equal((await ticket(t3)).status,'confirmed')
await web(path(e1)+'/editar',a,fields('E1',1,100),409)
await web(path(e1)+'/editar',a,fields('E1',3,150))
const t4=await buy(e1,'0001')
await sleep(4000)
assert.equal((await ticket(t4)).status,'confirmed')
await panel(e1,['3','0','0','0','R$ 350,00','0'])
await check(e1,c1,'Entrada liberada')
await check(e1,c1,'Ingresso já utilizado')
await check(e1,t2.code,'Ingresso não confirmado')
await check(e1,'ZZZZZZZZ','Ingresso inválido para este evento')
await panel(e1,['3','0','1','0','R$ 350,00','0'])
assert.ok(!(await web('/organizador',b)).html.includes('E1-'+run))
for (const who of [b,p,'']) {
  const page=(await web(path(e1),who,undefined,who===b?404:403)).html
  assert.ok(!page.includes('E1-'+run) && !page.includes('<dd>'))
}
const e2=await create(b,fields('E2',1,20))
const cross=await buy(e2,'0001')
await check(e1,cross.code,'Ingresso inválido para este evento')
const e3=await create(a,fields('E3',5,50))
await web(path(e3),a)
const t5=await buy(e3,'0003'), t6=await buy(e3,'0001')
await sleep(4000)
assert.equal((await ticket(t6)).status,'confirmed')
await web(path(e3)+'/cancelar',a,{})
assert.equal(await find(e3),undefined)
assert.ok(!(await web('/')).html.includes('E3-'+run))
assert.deepEqual(await api(order(e3),data('0001'),404),{error:'event_not_available'})
assert.equal((await ticket(t6)).status,'refunded')
assert.equal((await ticket(t5)).status,'cancelled')
await web(path(e3)+'/editar',a,fields('E3',10,10),409)
await web(path(e3)+'/publicar',a,{},409)
console.log('8–13 OK • aguardando resposta tardia')
await sleep(41000)
assert.equal((await ticket(t5)).status,'cancelled')
assert.equal((await ticket(t6)).status,'refunded')
assert.ok((await web(path(e3),a)).html.includes('Evento cancelado'))
await panel(e3,['0','0','0','0','R$ 0,00','1'])
for (const name of ['E4','E5','E6','E7']) {
  const id=await create(a,fields(name,5,10))
  const codes=await Promise.all(Array.from({length:30},async (_,i)=>{
    const response=await fetch(base+'/api/partner'+order(id),{method:'POST',
      headers:{'Content-Type':'application/json','X-Api-Key':key},
      body:JSON.stringify({...data('0001'),buyerEmail:'carga'+i+'@example.com'})})
    const result=await response.json()
    if (response.status===409) assert.equal(result.error,'sold_out')
    return response.status
  }))
  assert.equal(codes.filter(c=>c===202).length,5)
  assert.equal(codes.filter(c=>c===409).length,25)
  await sleep(4000)
  await panel(id,['5','0','0','0','R$ 50,00','0'])
  console.log(name,'5 × 202, 25 × 409, painel OK')
}
for (const token of [null,'bad']) {
  for (const [url,body] of [['/events'],[order(e1),data('0001')],['/tickets/x']]) {
    assert.deepEqual(await api(url,body,401,token),{error:'unauthorized'})
  }
}
assert.deepEqual(await api(order(e1),{...data('0001'),cardNumber:'123'},422),{error:'invalid_request'})
assert.deepEqual(await api('/tickets/x',undefined,404),{error:'ticket_not_found'})
console.log('14–16 OK')
