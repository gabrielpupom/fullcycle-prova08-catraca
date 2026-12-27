import test from 'node:test'
import assert from 'node:assert/strict'
import { Worker, workerData, parentPort, isMainThread } from 'node:worker_threads'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { openDb } from '../src/db.mjs'
import { purchase } from '../src/sales.mjs'

const buy = (db,eventId) => purchase(db,{
  eventId, buyerEmail:'test@example.com', cardNumber:'4000000000000001'
})

if (!isMainThread) {
  const {file,barrier} = workerData
  const db = openDb(file)
  parentPort.on('message', id => {
    parentPort.postMessage('ready')
    Atomics.wait(barrier,0,0)
    const result = buy(db,id)
    parentPort.postMessage(result.status ?? result.error)
  })
} else {
  test('C1 • 30 conexões concorrentes disputam 5 lugares em cada evento', async t => {
    const dir = mkdtempSync(join(tmpdir(),'catraca-load-'))
    const file = join(dir,'test.sqlite')
    const db = openDb(file)
    const barrier = new Int32Array(new SharedArrayBuffer(4))
    const workers = []
    t.after(async () => {
      await Promise.all(workers.map(w => w.terminate()))
      db.close()
      rmSync(dir,{recursive:true})
    })
    const insert = db.prepare("INSERT INTO events VALUES(?,'a','Jazz','2099-05-05T21:00:00Z','Bar',5,10000,?)")
    for (const status of ['draft','cancelled','missing']) {
      if (status !== 'missing') insert.run(status,status)
      assert.deepEqual(buy(db,status),{error:'event_not_available'})
    }
    for (let i=0; i<30; i++) {
      workers.push(new Worker(new URL(import.meta.url),{workerData:{file,barrier}}))
    }
    for (const id of ['E4','E5']) {
      insert.run(id,'published')
      Atomics.store(barrier,0,0)
      let ready = 0
      const results = await Promise.all(workers.map(w => new Promise((resolve,reject) => {
        w.once('error',reject)
        w.once('message',() => {
          w.once('message',result => {
            w.off('error',reject)
            resolve(result)
          })
          if (++ready === workers.length) {
            Atomics.store(barrier,0,1)
            Atomics.notify(barrier,0)
          }
        })
        w.postMessage(id)
      })))
      assert.equal(results.filter(x=>x==='pending').length,5)
      assert.equal(results.filter(x=>x==='sold_out').length,25)
      assert.equal(db.prepare('SELECT COUNT(*) n FROM tickets WHERE eventId=?').get(id).n,5)
    }
  })
}
