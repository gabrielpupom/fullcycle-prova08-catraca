import { offers } from './events.mjs'
import { purchase, ticket } from './sales.mjs'

const errors = {invalid_request:422, event_not_available:404, sold_out:409}

export function partner({db,path,method,req,res}) {
  if (!path.startsWith('/api/partner/')) return false
  function send(status,body) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(body))
    return true
  }
  if (req.headers['x-api-key'] !== 'catraca-local') return send(401,{error:'unauthorized'})

  if (method==='GET' && path==='/api/partner/events') {
    return send(200,offers(db).map(({id,name,startsAt,priceCents,availableSeats}) =>
      ({id,name,startsAt,priceCents,availableSeats})))
  }
  const lookup = path.match(/^\/api\/partner\/tickets\/([^/]+)$/)
  if (method==='GET' && lookup) {
    const row = ticket(db,lookup[1])
    return row ? send(200,row) : send(404,{error:'ticket_not_found'})
  }
  const order = path.match(/^\/api\/partner\/events\/([^/]+)\/purchases$/)
  if (method==='POST' && order) {
    let body
    try {
      body = JSON.parse(req.rawBody)
    } catch {
      return send(422,{error:'invalid_request'})
    }
    const result = purchase(db,{
      eventId:order[1], buyerEmail:body?.buyerEmail, cardNumber:body?.cardNumber
    })
    return send(result.error ? errors[result.error] : 202,result)
  }
  return send(404,{error:'not_found'})
}
