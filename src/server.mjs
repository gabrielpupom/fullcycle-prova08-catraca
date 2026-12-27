import { partner } from './partner.mjs'
import { shop } from './shop.mjs'
import { operate, operations } from './operations.mjs'
import { events } from './events.mjs'
import { settle } from './sales.mjs'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { openDb, hash, matches } from './db.mjs'
import { authForm, layout } from './web.mjs'

function account({ db, path, method, form, html, redirect, res }, sid) {
  const register = path === '/cadastro'
  if (method === 'GET') return html(authForm(register))
  if (method !== 'POST') return html('Método inválido', 405)
  const email = form.email?.trim().toLowerCase()
  const name = form.name?.trim()
  const { password } = form
  if (!password || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (register && !name)) {
    return html('Preencha os dados corretamente.', 422)
  }
  let user = db.prepare('SELECT * FROM users WHERE email=?').get(email)
  if (register) {
    if (user) return html('E-mail já cadastrado', 409)
    user = { id: randomUUID(), role: 'participant' }
    db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(user.id,name,email,hash(password),user.role)
  } else if (!user || !matches(password,user.password)) {
    return html('E-mail ou senha inválidos', 401)
  }
  const id = randomUUID()
  db.prepare('DELETE FROM sessions WHERE id=? OR expires<=?').run(sid, Date.now())
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(id,user.id,Date.now()+86400000)
  res.setHeader('Set-Cookie', 'sid='+id+'; HttpOnly; Path=/; SameSite=Lax')
  redirect(user.role === 'organizer' ? '/organizador' : '/')
}

export function createApp(db, handlers = []) {
  const server = createServer(async (req,res) => {
    try {
      res.setHeader('Cache-Control','no-store')
      const path = new URL(req.url,'http://localhost').pathname
      const { method } = req
      const sid = req.headers.cookie?.match(/(?:^|;\s*)sid=([^;]+)/)?.[1] ?? ''
      const user = db.prepare(`SELECT u.id,u.name,u.email,u.role FROM users u
        JOIN sessions s ON s.userId=u.id WHERE s.id=? AND expires>?`).get(sid, Date.now()) ?? null
      function html(body, status=200) {
        res.writeHead(status, {'Content-Type':'text/html; charset=utf-8'})
        res.end(layout(user,body))
      }
      function redirect(location) {
        res.writeHead(303, {Location:location})
        res.end()
      }
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size <= 65536) chunks.push(chunk)
      }
      req.rawBody = size > 65536 ? '' : Buffer.concat(chunks).toString()
      const form = Object.fromEntries(new URLSearchParams(req.rawBody))
      const ctx = {db,req,res,path,method,user,form,html,redirect}
      if (path === '/login' || path === '/cadastro') return account(ctx,sid)
      if (path === '/sair' && method === 'POST') {
        db.prepare('DELETE FROM sessions WHERE id=?').run(sid)
        res.setHeader('Set-Cookie','sid=; Max-Age=0; HttpOnly; Path=/; SameSite=Lax')
        return redirect('/')
      }
      if (/^\/organizador(\/|$)/.test(path) && user?.role !== 'organizer') {
        return html('Acesso restrito',403)
      }
      for (const handler of handlers) if (handler(ctx) || res.writableEnded) return
      if (method === 'GET' && path === '/') return html('<h1>Eventos</h1>')
      if (method === 'GET' && path === '/organizador') return html('<h1>Meus eventos</h1>')
      html('Página não encontrada',404)
    } catch (error) {
      console.error(error.name, error.code)
      if (!res.headersSent) res.writeHead(500)
      res.end('Erro interno')
    }
  })

  // Retoma pagamentos vencidos durante uma parada, mesmo sem tráfego HTTP.
  server.on('listening', () => {
    settle(db)
    const timer = setInterval(() => settle(db), 200)
    server.once('close', () => clearInterval(timer))
  })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const manage = ctx => events({ ...ctx, operations })
  createApp(openDb(process.env.DB_FILE), [partner, shop, operate, manage]).listen(3080)
}
