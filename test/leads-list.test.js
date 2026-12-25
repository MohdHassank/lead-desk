import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

// Listing leads must not run extra database queries for every lead.
// In production each query is a network round trip of about 10 ms,
// so hundreds of leads meant hundreds of slow queries (N+1 problem).
test('leads list uses a constant number of queries', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
    const insertLead = t.db.prepare(
      'INSERT INTO leads (name, email, message, team, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const insertNote = t.db.prepare(
      'INSERT INTO notes (lead_id, author_id, body, content) VALUES (?, ?, ?, ?)',
    );
    for (let i = 0; i < 20; i++) {
      const { lastInsertRowid } = insertLead.run(
        `Lead ${i}`,
        `lead${i}@mail.example`,
        'Hi',
        'sales',
        2,
        '2026-01-02T03:30:00.000Z',
      );
      insertNote.run(lastInsertRowid, 2, 'Follow up', 'Follow up');
    }

    let queryCount = 0;
    const originalPrepare = t.db.prepare.bind(t.db);
    t.db.prepare = (...args) => {
      queryCount += 1;
      return originalPrepare(...args);
    };
    const res = await t.request('/api/leads', { userId: 1 });
    t.db.prepare = originalPrepare;

    assert.equal(res.status, 200);
    assert.equal(res.body.length, 20);
    assert.equal(res.body[0].owner_name, 'User 2');
    assert.equal(res.body[0].notes_count, 1);
    // One query for the signed-in user and one for the list itself.
    assert.ok(queryCount <= 3, `expected at most 3 queries, ran ${queryCount}`);
  } finally {
    await t.close();
  }
});