import { offers } from './events.mjs'
import { purchase } from './sales.mjs'
import { esc } from './web.mjs'

const BRASILIA_OFFSET_MS = 3 * 3600_000

const STATUS_LABELS = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
}

function formatPrice(priceCents) {
  return (priceCents / 100).toFixed(2).replace('.', ',')
}

function formatDate(isoUtc) {
  const local = new Date(Date.parse(isoUtc) - BRASILIA_OFFSET_MS).toISOString()
  const [datePart, timePart] = local.split('T')
  const [y, m, d] = datePart.split('-')
  return `${d}/${m}/${y} ${timePart.slice(0, 5)} (UTC−03)`
}

function renderStorefront(db, user, notice = '') {
  const list = offers(db)
  const alert = notice ? `<p role="alert"><strong>${esc(notice)}</strong></p>` : ''
  const cards = list.length
    ? list
        .map(event => {
          const soldOut = event.availableSeats <= 0
          const availability = soldOut
            ? '<p><strong>Ingressos esgotados</strong></p>'
            : `<p>${event.availableSeats} ${event.availableSeats === 1 ? 'vaga disponível' : 'vagas disponíveis'}</p>`
          let action = ''
          if (!soldOut) {
            if (!user) {
              action = '<p><a href="/login">Entrar para comprar</a></p>'
            } else if (user.role === 'participant') {
              action = `<form method="post" action="/comprar/${esc(event.id)}">
                <label>Cartão (16 dígitos) <input name="cardNumber" inputmode="numeric" pattern="[0-9]{16}" maxlength="16" autocomplete="off" required></label>
                <button>Comprar</button>
              </form>`
            }
          }
          return `<article>
            <h2>${esc(event.name)}</h2>
            <p>${esc(formatDate(event.startsAt))} · ${esc(event.location)}</p>
            <p><strong>R$ ${esc(formatPrice(event.priceCents))}</strong></p>
            ${availability}
            ${action}
          </article>`
        })
        .join('')
    : '<p>Nenhum evento disponível no momento.</p>'
  return `<h1>Eventos</h1>${alert}${cards}`
}

function renderWallet(db, user) {
  const tickets = db
    .prepare(
      `SELECT t.id, t.code, t.status, t.priceCents,
              e.name AS eventName, e.startsAt, e.location
       FROM tickets t
       JOIN events e ON e.id = t.eventId
       WHERE t.userId = ?
       ORDER BY t.rowid DESC`
    )
    .all(user.id)

  const items = tickets.length
    ? tickets
        .map(item => {
          const statusLabel = STATUS_LABELS[item.status] ?? item.status
          return `<article>
            <h2>${esc(item.eventName)}</h2>
            <p>${esc(formatDate(item.startsAt))} · ${esc(item.location)}</p>
            <p><strong>Código:</strong> ${esc(item.code)} · <strong>Status:</strong> ${esc(statusLabel)}</p>
            <p>Valor: R$ ${esc(formatPrice(item.priceCents))}</p>
          </article>`
        })
        .join('')
    : '<p>Você ainda não possui ingressos.</p>'

  return `<h1>Meus ingressos</h1>${items}`
}

export function shop(ctx) {
  const { db, path, method, user, form, html, redirect } = ctx

  if (path === '/') {
    if (method !== 'GET') {
      html('Método inválido', 405)
      return true
    }
    html(renderStorefront(db, user))
    return true
  }

  if (path === '/ingressos') {
    if (method !== 'GET') {
      html('Método inválido', 405)
      return true
    }
    if (user?.role !== 'participant') {
      html('Acesso restrito a participantes.', 403)
      return true
    }
    html(renderWallet(db, user))
    return true
  }

  const buyMatch = path.match(/^\/comprar\/([^/]+)$/)
  if (!buyMatch) return false

  if (method !== 'POST') {
    html('Método inválido', 405)
    return true
  }
  if (user?.role !== 'participant') {
    html('Acesso restrito a participantes.', 403)
    return true
  }

  const eventId = buyMatch[1]
  const cardNumber = String(form.cardNumber ?? '').trim()
  const result = purchase(db, {
    eventId,
    buyerEmail: user.email,
    cardNumber,
    userId: user.id,
  })

  if (result.error === 'invalid_request') {
    html(
      `${renderStorefront(db, user, 'Informe um número de cartão válido com 16 dígitos.')}`,
      422
    )
    return true
  }
  if (result.error === 'event_not_available') {
    html(renderStorefront(db, user, 'Evento não disponível para venda.'), 404)
    return true
  }
  if (result.error === 'sold_out') {
    html(renderStorefront(db, user, 'Ingressos esgotados'), 409)
    return true
  }

  redirect('/ingressos')
  return true
}
