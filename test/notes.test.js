import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestServer, addUser } from './helpers.js';
import { openDb, migrate } from '../server/db.js';

// Migration 003 added the content column but copied nothing into it,
// so old notes must be backfilled by a new migration (003 has already
// run in production and must not be edited).
test('notes backfill migration copies body into content', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lead-desk-migrations-'));
  const migrationsDir = fileURLToPath(new URL('../server/migrations/', import.meta.url));
  for (const file of ['001_init.sql', '002_notes.sql', '003_notes_content.sql']) {
    copyFileSync(join(migrationsDir, file), join(dir, file));
  }
  const db = openDb(':memory:');
  migrate(db, dir);
  addUser(db, { id: 1, role: 'admin', team: 'sales' });
  const { lastInsertRowid: leadId } = db
    .prepare('INSERT INTO leads (name, email, message, team) VALUES (?, ?, ?, ?)')
    .run('Lead', 'lead@mail.example', 'Hi', 'sales');
  db.prepare('INSERT INTO notes (lead_id, author_id, body) VALUES (?, ?, ?)').run(leadId, 1, 'Old note text');
  assert.equal(db.prepare('SELECT content FROM notes').get().content, null);

  copyFileSync(join(migrationsDir, '004_notes_content_backfill.sql'), join(dir, '004_notes_content_backfill.sql'));
  migrate(db, dir);

  assert.equal(db.prepare('SELECT content FROM notes').get().content, 'Old note text');
});

test('lead detail shows note text even when content is empty', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    const { lastInsertRowid: leadId } = t.db
      .prepare('INSERT INTO leads (name, email, message, team) VALUES (?, ?, ?, ?)')
      .run('Lead', 'lead@mail.example', 'Hi', 'sales');
    t.db.prepare('INSERT INTO notes (lead_id, author_id, body) VALUES (?, ?, ?)').run(leadId, 1, 'Old note text');

    const res = await t.request(`/api/leads/${leadId}`, { userId: 1 });

    assert.equal(res.status, 200);
    assert.equal(res.body.notes[0].text, 'Old note text');
  } finally {
    await t.close();
  }
});