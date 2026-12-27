import { randomUUID } from 'node:crypto'
import { atomic } from './db.mjs'
import { esc } from './web.mjs'

const BRASILIA_OFFSET_MS = 3 * 3600_000

const STATUS_LABELS = {
  draft: 'Rascunho',
  published: 'Publicado',
  cancelled: 'Cancelado',
}

function parseStartsAt(raw) {
  const value = String(raw ?? '').trim()
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) return { error: 'Informe uma data e hora válidas.' }
  const [, y, m, d, hh, mm, ss = '00'] = match
  const year = Number(y)
  const month = Number(m)
  const day = Number(d)
  const hour = Number(hh)
  const minute = Number(mm)
  const second = Number(ss)
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return { error: 'Data inexistente no calendário.' }
  }
  const date = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}-03:00`)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    return { error: 'A data de início deve estar no futuro.' }
  }
  return { value: date.toISOString() }
}

function parseCapacity(raw) {
  const value = String(raw ?? '').trim()
  if (!/^\d+$/.test(value)) return { error: 'Lotação deve ser um número inteiro positivo.' }
  const capacity = Number(value)
  if (!Number.isSafeInteger(capacity) || capacity <= 0) {
    return { error: 'Lotação deve ser um número inteiro positivo.' }
  }
  return { value: capacity }
}

function parsePriceCents(raw) {
  const value = String(raw ?? '').trim()
  if (!/^\d+([.,]\d{1,2})?$/.test(value)) {
    return { error: 'Preço deve ser positivo, com até duas casas decimais.' }
  }
  const [reaisPart, centsPart = ''] = value.replace(',', '.').split('.')
  const priceCents = Number(reaisPart) * 100 + Number(centsPart.padEnd(2, '0'))
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
    return { error: 'Preço deve ser maior que zero.' }
  }
  return { value: priceCents }
}

function parseEventForm(form = {}) {
  const name = String(form.name ?? '').trim()
  if (!name) return { error: 'Informe o nome do evento.' }
  const location = String(form.location ?? '').trim()
  if (!location) return { error: 'Informe o local do evento.' }
  const startsAt = parseStartsAt(form.startsAt)
  if (startsAt.error) return startsAt
  const capacity = parseCapacity(form.capacity)
  if (capacity.error) return capacity
  const priceCents = parsePriceCents(form.price)
  if (priceCents.error) return priceCents
  return {
    data: {
      name,
      startsAt: startsAt.value,
      location,
      capacity: capacity.value,
      priceCents: priceCents.value,
    },
  }
}

function toLocalInput(isoUtc) {
  return new Date(Date.parse(isoUtc) - BRASILIA_OFFSET_MS).toISOString().slice(0, 16)
}

function formatDateDisplay(isoUtc) {
  const local = new Date(Date.parse(isoUtc) - BRASILIA_OFFSET_MS).toISOString()
  const [datePart, timePart] = local.split('T')
  const [y, m, d] = datePart.split('-')
  return `${d}/${m}/${y} ${timePart.slice(0, 5)} (UTC−03)`
}

function formatPriceInput(priceCents) {
  return (priceCents / 100).toFixed(2).replace('.', ',')
}

function occupiedSeats(db, eventId) {
  return db
    .prepare("SELECT COUNT(*) AS n FROM tickets WHERE eventId=? AND status IN ('pending','confirmed')")
    .get(eventId).n
}

function availableSeatsFor(db, event) {
  if (event.status === 'cancelled') return 0
  return Math.max(0, event.capacity - occupiedSeats(db, event.id))
}

function eventForm(action, buttonLabel, values = {}) {
  return `<form method="post" action="${esc(action)}">
    <label>Nome <input name="name" value="${esc(values.name ?? '')}" required></label>
    <label>Início (Brasília, UTC−03) <input type="datetime-local" name="startsAt" value="${esc(values.startsAt ?? '')}" required></label>
    <label>Local <input name="location" value="${esc(values.location ?? '')}" required></label>
    <label>Lotação <input type="number" name="capacity" min="1" step="1" value="${esc(values.capacity ?? '')}" required></label>
    <label>Preço (R$) <input type="text" inputmode="decimal" name="price" placeholder="49,90" value="${esc(values.price ?? '')}" required></label>
    <button>${esc(buttonLabel)}</button>
  </form>`
}

function renderList(db, user, error = '', formValues = {}) {
  const list = db
    .prepare('SELECT * FROM events WHERE ownerId=? ORDER BY startsAt, id')
    .all(user.id)
  const items = list.length
    ? list
        .map(event => {
          const available = availableSeatsFor(db, event)
          return `<article>
            <h2><a href="/organizador/${esc(event.id)}">${esc(event.name)}</a></h2>
            <p>${esc(STATUS_LABELS[event.status] ?? event.status)} · ${esc(formatDateDisplay(event.startsAt))} · ${esc(event.location)}</p>
            <p>Preço: R$ ${esc(formatPriceInput(event.priceCents))} · Vagas: ${available}/${event.capacity}</p>
          </article>`
        })
        .join('')
    : '<p>Nenhum evento cadastrado ainda.</p>'
  const notice = error ? `<p role="alert"><strong>${esc(error)}</strong></p>` : ''
  return `<h1>Meus eventos</h1>
    ${notice}
    <section>
      <h2>Criar evento</h2>
      ${eventForm('/organizador', 'Criar evento', formValues)}
    </section>
    <section>
      <h2>Eventos cadastrados</h2>
      ${items}
    </section>`
}

function renderDetail(db, event, { error = '', formValues = null, operationsHtml = '' } = {}) {
  const available = availableSeatsFor(db, event)
  const values = formValues ?? {
    name: event.name,
    startsAt: toLocalInput(event.startsAt),
    location: event.location,
    capacity: String(event.capacity),
    price: formatPriceInput(event.priceCents),
  }
  const notice = error ? `<p role="alert"><strong>${esc(error)}</strong></p>` : ''
  const url = `/organizador/${event.id}`
  const publishSection =
    event.status === 'draft'
      ? `<form method="post" action="${esc(url)}/publicar"><button>Publicar evento</button></form>`
      : ''
  const editSection =
    event.status === 'cancelled'
      ? '<p>Este evento está cancelado e não pode ser editado nem publicado.</p>'
      : `<section>
          <h2>Editar evento</h2>
          ${eventForm(`${url}/editar`, 'Salvar alterações', values)}
        </section>`
  return `<p><a href="/organizador">← Meus eventos</a></p>
    <h1>${esc(event.name)}</h1>
    ${notice}
    <article>
      <p><strong>Status:</strong> ${esc(STATUS_LABELS[event.status] ?? event.status)}</p>
      <p><strong>Link direto:</strong> <a href="${esc(url)}">${esc(url)}</a></p>
      <p><strong>Início:</strong> ${esc(formatDateDisplay(event.startsAt))}</p>
      <p><strong>Local:</strong> ${esc(event.location)}</p>
      <p><strong>Lotação:</strong> ${event.capacity} (${available} disponíveis)</p>
      <p><strong>Preço:</strong> R$ ${esc(formatPriceInput(event.priceCents))}</p>
      ${publishSection}
    </article>
    ${editSection}
    ${operationsHtml}`
}

export function owned(db, user, id) {
  if (!user || user.role !== 'organizer' || !id) return undefined
  return db.prepare('SELECT * FROM events WHERE id=? AND ownerId=?').get(id, user.id)
}

export function offers(db) {
  return db
    .prepare(
      `SELECT e.id, e.name, e.startsAt, e.location, e.capacity, e.priceCents,
        MAX(0, e.capacity - COUNT(t.id)) AS availableSeats
       FROM events e
       LEFT JOIN tickets t ON t.eventId = e.id AND t.status IN ('pending', 'confirmed')
       WHERE e.status = 'published'
       GROUP BY e.id
       ORDER BY e.startsAt, e.id`
    )
    .all()
    .map(row => ({ ...row }))
}

export function events(ctx) {
  const { db, path, method, user, form, html, redirect } = ctx

  const isRoot = path === '/organizador'
  const detailMatch = path.match(/^\/organizador\/([^/]+)$/)
  const actionMatch = path.match(/^\/organizador\/([^/]+)\/(editar|publicar)$/)

  if (!isRoot && !detailMatch && !actionMatch) return false

  if (user?.role !== 'organizer') {
    html('Acesso restrito', 403)
    return true
  }

  if (isRoot) {
    if (method === 'GET') {
      html(renderList(db, user))
      return true
    }
    if (method === 'POST') {
      const parsed = parseEventForm(form)
      if (parsed.error) {
        html(renderList(db, user, parsed.error, form), 422)
        return true
      }
      const id = randomUUID()
      const { name, startsAt, location, capacity, priceCents } = parsed.data
      atomic(db, () => {
        db.prepare(
          "INSERT INTO events(id,ownerId,name,startsAt,location,capacity,priceCents,status) VALUES(?,?,?,?,?,?,?,'draft')"
        ).run(id, user.id, name, startsAt, location, capacity, priceCents)
      })
      redirect(`/organizador/${id}`)
      return true
    }
    html('Método inválido', 405)
    return true
  }

  if (detailMatch) {
    if (method !== 'GET') {
      html('Método inválido', 405)
      return true
    }
    const id = detailMatch[1]
    const event = owned(db, user, id)
    if (!event) {
      html('Evento não encontrado', 404)
      return true
    }
    const operationsHtml = ctx.operations?.(db, event) ?? ''
    html(renderDetail(db, event, { operationsHtml }))
    return true
  }

  const [, id, action] = actionMatch
  if (method !== 'POST') {
    html('Método inválido', 405)
    return true
  }

  if (action === 'editar') {
    const outcome = atomic(db, () => {
      const event = owned(db, user, id)
      if (!event) return { status: 404, error: 'Evento não encontrado' }
      if (event.status === 'cancelled') {
        return { status: 409, event, error: 'Evento cancelado não pode ser editado.' }
      }
      const parsed = parseEventForm(form)
      if (parsed.error) {
        return { status: 422, event, error: parsed.error, formValues: form }
      }
      const active = occupiedSeats(db, id)
      if (parsed.data.capacity < active) {
        return {
          status: 409,
          event,
          error: `Lotação não pode ser menor que os ingressos pendentes e confirmados (${active}).`,
          formValues: form,
        }
      }
      const { name, startsAt, location, capacity, priceCents } = parsed.data
      const result = db
        .prepare(
          "UPDATE events SET name=?, startsAt=?, location=?, capacity=?, priceCents=? WHERE id=? AND ownerId=? AND status!='cancelled'"
        )
        .run(name, startsAt, location, capacity, priceCents, id, user.id)
      if (!result.changes) {
        return { status: 409, event, error: 'Não foi possível atualizar o evento.' }
      }
      return { ok: true }
    })

    if (outcome.ok) {
      redirect(`/organizador/${id}`)
      return true
    }
    if (outcome.status === 404) {
      html(esc(outcome.error), 404)
      return true
    }
    html(
      renderDetail(db, outcome.event, {
        error: outcome.error,
        formValues: outcome.formValues ?? null,
      }),
      outcome.status
    )
    return true
  }

  const outcome = atomic(db, () => {
    const event = owned(db, user, id)
    if (!event) return { status: 404, error: 'Evento não encontrado' }
    if (event.status === 'cancelled') {
      return { status: 409, event, error: 'Evento cancelado não pode ser publicado.' }
    }
    db.prepare(
      "UPDATE events SET status='published' WHERE id=? AND ownerId=? AND status='draft'"
    ).run(id, user.id)
    return { ok: true }
  })

  if (outcome.ok) {
    redirect(`/organizador/${id}`)
    return true
  }
  if (outcome.status === 404) {
    html(esc(outcome.error), 404)
    return true
  }
  html(renderDetail(db, outcome.event, { error: outcome.error }), outcome.status)
  return true
}
