import test from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../src/db.mjs'
import { purchase, ticket, settle } from '../src/sales.mjs'

function event(db, id='e', status='published', capacity=5) {
  db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?)')
    .run(id,'a','Jazz','2099-05-05T21:00:00Z','Bar',capacity,10000,status)
}

function order(end='0001', eventId='e') {
  return {eventId,buyerEmail:'p@example.com',cardNumber:'400000000000'+end}
}

test('C2 • gateway preserva terminais, libera recusas e respeita os intervalos', t => {
  const db = openDb()
  t.after(() => db.close())
  event(db)
  const codes = new Set()
  for (const end of ['0001','0002','0003','0004','9999']) {
    const before = Date.now()
    const result = purchase(db,order(end))
    assert.equal(result.status,'pending')
    codes.add(result.code)
    const {dueAt} = db.prepare('SELECT dueAt FROM tickets WHERE id=?').get(result.ticketId)
    const slow = ['0003','0004'].includes(end)
    assert.ok(dueAt >= before + (slow ? 30000 : 2000))
    assert.ok(dueAt <= Date.now() + (slow ? 40000 : 5000))
    settle(db,dueAt-1)
    assert.equal(ticket(db,result.ticketId).status,'pending')
    settle(db,dueAt)
    const expected = ['0001','0003'].includes(end) ? 'confirmed' : 'declined'
    assert.equal(ticket(db,result.ticketId).status,expected)
  }
  assert.equal(codes.size,5)
  db.exec("UPDATE events SET capacity=3 WHERE id='e'")
  const pending = purchase(db,order('0003'))
  assert.equal(pending.status,'pending')
  assert.deepEqual(purchase(db,order()),{error:'sold_out'})
  db.exec(`UPDATE events SET status='cancelled';
    UPDATE tickets SET status='refunded' WHERE status='confirmed';
    UPDATE tickets SET status='cancelled' WHERE status='pending'`)
  settle(db,Date.now()+45000)
  assert.equal(ticket(db,pending.ticketId).status,'cancelled')
  assert.equal(db.prepare("SELECT COUNT(*) n FROM tickets WHERE status='refunded'").get().n,2)
})

test('CX1 • validação, preço e conta de cada canal', t => {
  const db = openDb()
  t.after(() => db.close())
  event(db)
  for (const end of ['1','xxxx','00010']) {
    assert.deepEqual(purchase(db,order(end)),{error:'invalid_request'})
  }
  purchase(db,{...order(),userId:'p'})
  db.exec('UPDATE events SET priceCents=15000')
  purchase(db,order())
  const rows = db.prepare('SELECT priceCents,userId FROM tickets ORDER BY rowid').all()
  assert.deepEqual(rows.map(r=>[r.priceCents,r.userId]),[[10000,'p'],[15000,null]])
})
