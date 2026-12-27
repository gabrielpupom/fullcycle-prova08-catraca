import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'
import { purchase, ticket } from '../src/sales.mjs'

test('C2 • reinício retoma vencidos e processa novas respostas sem requisições', async t => {
  const dir = mkdtempSync(join(tmpdir(),'gateway-'))
  const file = join(dir,'gateway.sqlite')
  let db = openDb(file)
  let app
  t.after(async () => {
    if (app?.listening) {
      app.close()
      await once(app,'close')
    }
    db.close()
    rmSync(dir,{recursive:true})
  })
  db.exec("INSERT INTO events VALUES('e','a','Jazz','2099-01-01T21:00:00Z','Bar',5,10000,'published')")
  const buy = end => purchase(db,{
    buyerEmail:'p@example.com', eventId:'e', cardNumber:'400000000000'+end
  }).ticketId
  const overdue = buy('0001')
  const later = buy('0002')
  db.prepare('UPDATE tickets SET dueAt=0 WHERE id=?').run(overdue)
  db.close()
  db = openDb(file)
  app = createApp(db).listen(0,'127.0.0.1')
  await once(app,'listening')
  assert.equal(ticket(db,overdue).status,'confirmed')
  assert.equal(ticket(db,later).status,'pending')
  db.prepare('UPDATE tickets SET dueAt=0 WHERE id=?').run(later)
  const deadline = Date.now()+3000
  while (ticket(db,later).status === 'pending' && Date.now()<deadline) await sleep(50)
  assert.equal(ticket(db,later).status,'declined')
})
