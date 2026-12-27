import { randomBytes, randomUUID } from 'node:crypto'
import { atomic } from './db.mjs'

function validEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return false
  const parts = value.split('@')
  if (parts.length !== 2) return false
  const [name, domain] = parts
  return name.length <= 64 && /^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*$/i.test(name)
    && domain.includes('.') && domain.split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
}

export function purchase(db, {eventId, buyerEmail, cardNumber, userId = null}) {
  if (!validEmail(buyerEmail) || typeof cardNumber !== 'string' || !/^[0-9]{16}$/.test(cardNumber)) {
    return {error:'invalid_request'}
  }
  const end = cardNumber.slice(-4)
  const delay = ['0003','0004'].includes(end) ? 35000 : 3000
  const approved = Number(['0001','0003'].includes(end))
  return atomic(db, () => {
    const event = db.prepare(`SELECT capacity,priceCents FROM events
      WHERE id=? AND status='published'`).get(eventId)
    if (!event) return {error:'event_not_available'}
    const { occupied } = db.prepare(`SELECT COUNT(*) occupied FROM tickets
      WHERE eventId=? AND status IN ('pending','confirmed')`).get(eventId)
    if (occupied >= event.capacity) return {error:'sold_out'}

    const ticketId = randomUUID()
    let code
    do {
      code = randomBytes(5).toString('hex').toUpperCase()
    } while (db.prepare('SELECT 1 FROM tickets WHERE code=?').get(code))
    db.prepare(`INSERT INTO tickets(id,code,eventId,userId,buyerEmail,priceCents,dueAt,approved)
      VALUES(?,?,?,?,?,?,?,?)`).run(ticketId,code,eventId,userId,buyerEmail,event.priceCents,
        Date.now()+delay,approved)
    return {ticketId,code,status:'pending'}
  })
}

export function ticket(db,id) {
  const row = db.prepare(`SELECT id ticketId,code,eventId,status,checkedIn
    FROM tickets WHERE id=?`).get(id)
  if (row) return {...row,checkedIn:Boolean(row.checkedIn)}
}

export function settle(db,now=Date.now()) {
  return db.prepare(`UPDATE tickets
    SET status=CASE WHEN approved=1 THEN 'confirmed' ELSE 'declined' END
    WHERE status='pending' AND dueAt<=?
      AND EXISTS (SELECT 1 FROM events WHERE id=tickets.eventId AND status='published')`)
    .run(now).changes
}
