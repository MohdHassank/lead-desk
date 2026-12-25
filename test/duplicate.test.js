import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

// The form sends the same submission_id when Send is tapped twice.
// The server must create one lead and send one thank-you email,
// even when both requests arrive at the same time.
test('duplicate submission creates one lead and one thank-you email', async () => {
  const t = await startTestServer();
  try {
    const body = {
      name: 'Double Tap',
      email: 'double@mail.example',
      message: 'Hello',
      submission_id: 'same-submission-id',
    };

    const [first, second] = await Promise.all([
      t.request('/api/leads', { method: 'POST', body }),
      t.request('/api/leads', { method: 'POST', body }),
    ]);

    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.equal(first.body.id, second.body.id);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  } finally {
    await t.close();
  }
});