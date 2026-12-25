import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Production (AWS Lambda) runs on UTC, so run this check in a UTC process.
// The digest for 2 Jan IST must start at 2 Jan 00:00 IST,
// which is 1 Jan 18:30 UTC.
test('digest window starts at IST midnight even on a UTC server', () => {
  const script = `
    import { digestWindow } from './server/lib/digest.js';
    const window = digestWindow(new Date('2026-01-03T03:30:00.000Z'));
    console.log(window.start.toISOString());
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, TZ: 'UTC' },
    encoding: 'utf8',
  });
  assert.equal(output.trim(), '2026-01-01T18:30:00.000Z');
});