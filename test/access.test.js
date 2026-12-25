import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

// A manager must only see leads from their own team,
// both in the list and when opening a lead directly.
test('manager cannot list or open another team\'s leads', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
    const insert = t.db.prepare(
      'INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)',
    );
    insert.run('Sales Lead', 'sales@mail.example', 'Hi', 'sales', '2026-01-02T03:30:00.000Z');
    const { lastInsertRowid } = insert.run(
      'Accounts Lead',
      'accounts@mail.example',
      'Hi',
      'accounts',
      '2026-01-02T03:30:00.000Z',
    );

    const list = await t.request('/api/leads', { userId: 2 });
    assert.deepEqual(list.body.map((lead) => lead.name), ['Sales Lead']);

    const detail = await t.request(`/api/leads/${lastInsertRowid}`, { userId: 2 });
    assert.equal(detail.status, 404);
  } finally {
    await t.close();
  }
});