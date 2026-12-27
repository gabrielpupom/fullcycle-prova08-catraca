import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { openDb } from '../src/db.mjs'
import { createApp } from '../src/server.mjs'

test('F01 seed repetível, perfis, cadastro, sessão revogada e acesso direto', async t => {
  const dir = mkdtempSync(join(tmpdir(),'catraca-'))
  const file = join(dir,'test.sqlite')
  openDb(file).close()
  const db = openDb(file)
  const app = createApp(db).listen(0,'127.0.0.1')
  t.after(() => { app.close(); db.close(); rmSync(dir,{recursive:true}) })
  await once(app,'listening')
  const request = (path,cookie='',data) => fetch('http://127.0.0.1:'+app.address().port+path, {
    headers:{cookie}, redirect:'manual', method:data?'POST':'GET',
    body:data && new URLSearchParams(data)
  })
  assert.equal((await request('/organizador')).status,403)
  assert.equal((await request('/login','',{email:'a@example.com',password:'x'})).status,401)
  for (const id of ['a','b','p','new']) {
    const signup = id === 'new'
    const response = await request(signup?'/cadastro':'/login','',{
      email:id+'@example.com',password:'Catraca123',name:'Nova',role:'organizer'
    })
    assert.equal(response.status,303)
    const cookie = response.headers.get('set-cookie').split(';')[0]
    const allowed = ['a','b'].includes(id)
    assert.equal((await request('/organizador',cookie)).status,allowed?200:403)
    if (!allowed) assert.equal((await request('/organizador/private',cookie)).status,403)
    assert.equal((await request('/sair',cookie,{})).status,303)
    assert.equal((await request('/organizador',cookie)).status,403)
    assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n,0)
  }
  assert.equal(db.prepare('SELECT role FROM users WHERE email=?').get('new@example.com').role,'participant')
})
