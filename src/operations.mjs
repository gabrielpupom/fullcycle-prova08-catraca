import { atomic } from './db.mjs'
import { owned, events } from './events.mjs'
import { esc } from './web.mjs'

export function operations(db,event,notice='') {
  const row = db.prepare(`SELECT
    COUNT(*) FILTER (WHERE status='confirmed') confirmed,
    COUNT(*) FILTER (WHERE status='pending') pending,
    COUNT(*) FILTER (WHERE status='confirmed' AND checkedIn=1) entries,
    COALESCE(SUM(priceCents) FILTER (WHERE status='confirmed'),0) revenue,
    COUNT(*) FILTER (WHERE status='refunded') refunded
    FROM tickets WHERE eventId=?`).get(event.id)
  const seats = event.status==='cancelled' ? 0 : event.capacity-row.confirmed-row.pending
  const revenue = (row.revenue/100).toFixed(2).replace('.',',')
  const path = '/organizador/'+esc(event.id)
  const panel = `<section><h2>Painel</h2><dl>
    <dt>Confirmados</dt><dd>${row.confirmed}</dd>
    <dt>Pendentes</dt><dd>${row.pending}</dd>
    <dt>Check-ins</dt><dd>${row.entries}</dd>
    <dt>Vagas disponíveis</dt><dd>${seats}</dd>
    <dt>Receita</dt><dd>R$ ${revenue}</dd>
    <dt>Estornados</dt><dd>${row.refunded}</dd>
    </dl></section>`
  const result = notice ? `<p role="status"><strong>${esc(notice)}</strong></p>` : ''
  if (event.status==='cancelled') return panel + (result || '<p>Evento cancelado</p>')
  if (event.status==='draft') return panel
  return panel + `<section><h2>Check-in</h2>${result}
    <form action="${path}/checkin" method="post">
      <label>Código do ingresso <input name="code" autocomplete="off" required></label>
      <button>Verificar entrada</button>
    </form></section>
    <form action="${path}/cancelar" method="post">
      <p>O cancelamento é irreversível e estorna os ingressos confirmados.</p>
      <button>Cancelar evento</button>
    </form>`
}

function checkIn(db,event,code) {
  const pass = db.prepare('SELECT id,status,checkedIn FROM tickets WHERE eventId=? AND code=?')
    .get(event.id,code)
  if (!pass) return 'Ingresso inválido para este evento'
  if (event.status==='cancelled') return 'Evento cancelado'
  if (pass.status!=='confirmed') return 'Ingresso não confirmado'
  if (pass.checkedIn) return 'Ingresso já utilizado'
  db.prepare('UPDATE tickets SET checkedIn=1 WHERE id=?').run(pass.id)
  return 'Entrada liberada'
}

export function operate(ctx) {
  const {db,user,method,path,form,html,redirect} = ctx
  const match = path.match(/^\/organizador\/([^/]+)\/(checkin|cancelar)$/)
  if (!match || method!=='POST') return false
  const [,id,action] = match
  const result = atomic(db,()=>{
    const event = owned(db,user,id)
    if (!event) return {error:'Evento não encontrado',status:404}
    if (action==='checkin') return {notice:checkIn(db,event,form.code?.trim() ?? '')}
    if (event.status!=='published') return {error:'Somente eventos publicados podem ser cancelados',status:409}
    db.prepare("UPDATE events SET status='cancelled' WHERE id=?").run(id)
    db.prepare(`UPDATE tickets SET status=CASE WHEN status='confirmed' THEN 'refunded' ELSE 'cancelled' END
      WHERE eventId=? AND status IN ('confirmed','pending')`).run(id)
    return {}
  })
  const detail = '/organizador/'+id
  if (result.error) html(result.error,result.status)
  else if (result.notice) events({...ctx,method:'GET',path:detail,
    operations:(db,event)=>operations(db,event,result.notice)})
  else redirect(detail)
  return true
}
