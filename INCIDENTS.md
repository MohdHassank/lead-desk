# Lead Desk — Incident Report

## Setup note

On Node 24, the original test command (`node --test test/`) failed with
"Cannot find module .../lead-desk/test" before any test ran. I changed the
test script in `package.json` to `node --test "test/**/*.test.js"` so that
`npm test` (the command in the README) runs every test file. No application
logic was changed for this.

## Incident 1: Late-night leads missing from the morning summary

### How I found it

The summary email is built in `server/lib/digest.js`. I compared the two
lines that build the start and end of the summary day. The end line pinned
the time to IST with `+05:30`, but the start line had no timezone at all.
A comment claimed local midnight is IST midnight because the server runs
in the Mumbai region. That assumption is wrong: AWS Lambda clocks run in
UTC in every region, including Mumbai. The bug does not reproduce on a
laptop set to IST, which is why it only showed up in production. I wrote
a test that runs the digest window calculation in a UTC process, like
Lambda, and it failed before the fix: the window for 2 January started
at `2026-01-02T00:00:00.000Z` instead of `2026-01-01T18:30:00.000Z`.

### What caused it

`new Date("2026-01-02T00:00:00")` without a timezone is read in the
server's local time. On Lambda that is UTC, so the summary day started at
midnight UTC, which is 5:30 AM IST. Every lead created between midnight
and 5:30 AM IST fell before the start of the window and was left out of
the morning summary.

### How I fixed it

I pinned the start of the window to IST, the same way the end already
was: `new Date(\`${ymd}T00:00:00+05:30\`)`, and corrected the misleading
comment. The new test in `test/digest.test.js` now passes, along with the
existing tests.