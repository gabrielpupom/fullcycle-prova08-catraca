import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export function hash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex')
}

export function matches(password, digest) {
  return timingSafeEqual(Buffer.from(hash(password, digest.split(':')[0])), Buffer.from(digest))
}

export function atomic(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function openDb(path = ':memory:') {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout=10000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('organizer','participant'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users, expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, ownerId TEXT NOT NULL REFERENCES users, name TEXT NOT NULL,
      startsAt TEXT NOT NULL, location TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity>0), priceCents INTEGER NOT NULL CHECK(priceCents>0),
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','cancelled'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, eventId TEXT NOT NULL REFERENCES events,
      userId TEXT REFERENCES users, buyerEmail TEXT NOT NULL, priceCents INTEGER NOT NULL CHECK(priceCents>0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','declined','cancelled','refunded')),
      checkedIn INTEGER NOT NULL DEFAULT 0 CHECK(checkedIn IN (0,1)),
      dueAt INTEGER NOT NULL, approved INTEGER NOT NULL CHECK(approved IN (0,1))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS occupancy ON tickets(eventId,status);
    CREATE INDEX IF NOT EXISTS payments ON tickets(dueAt) WHERE status='pending';
  `)
  atomic(db, () => {
    for (const [id,name,role] of [['a','Ana','organizer'],['b','Bruno','organizer'],['p','Paula','participant']]) {
      if (!db.prepare('SELECT id FROM users WHERE id=?').get(id)) {
        db.prepare('INSERT INTO users VALUES(?,?,?,?,?)')
          .run(id,name,id+'@example.com',hash('Catraca123'),role)
      }
    }
  })
  return db
}
