import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

// A fresh server instance (like a new Lambda copy) must still report
// today's leads correctly, because the leads are in the database.
test('leads today counter is read from the database, not server memory', async () => {
  const clock = () => new Date('2026-01-02T04:30:00.000Z'); // 10:00 AM IST
  const t = await startTestServer({ clock });
  try {
    const insert = t.db.prepare(
      'INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)',
    );
    insert.run('After Midnight', 'a@mail.example', 'Hi', 'sales', '2026-01-01T19:00:00.000Z'); // 00:30 IST today
    insert.run('Morning', 'b@mail.example', 'Hi', 'sales', '2026-01-02T03:30:00.000Z'); // 09:00 IST today
    insert.run('Yesterday', 'c@mail.example', 'Hi', 'sales', '2026-01-01T18:29:00.000Z'); // 23:59 IST yesterday

    const res = await t.request('/api/stats');

    assert.equal(res.status, 200);
    assert.equal(res.body.leadsToday, 2);
  } finally {
    await t.close();
  }
});