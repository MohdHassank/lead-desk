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


## Incident 2: "Leads today" counter drops back to zero on the live site

### How I found it

In `server/app.js`, the counter was a plain variable:
`let leadsToday = 0`. It was increased in memory every time a lead was
created, and `/api/stats` returned that variable. The README says the
API runs on AWS Lambda, which runs several copies of the API at the same
time and shuts idle copies down. Each copy has its own memory, so each
copy had its own counter. On a laptop there is only one copy, which is
why it worked there. I wrote a test that puts two of today's leads in
the database and asks a fresh server instance for the counter. It
returned 0 instead of 2.

### What caused it

The counter lived in server memory instead of the database. Whenever the
dashboard request reached a fresh or different Lambda copy, that copy's
counter was still at zero, so the dashboard showed zero even though the
leads existed.

### How I fixed it

I removed the in-memory counter completely. `/api/stats` now counts
today's leads directly from the database, using an IST day window pinned
with `+05:30` like the digest fix. The database is shared by every copy
and survives restarts, so every copy now returns the same correct count.
The new test in `test/stats.test.js` passes, along with all other tests.


## Incident 3: Leads list takes several seconds to load

### How I found it

In `server/app.js`, the leads list first ran one query to fetch all
leads, then looped over them and ran two more queries for every lead:
one for the owner's name and one to count its notes. This is the classic
N+1 query problem. With 400 leads that is 801 queries for one page. The
README says every production query is a network round trip of about
10 ms, so the list could take around 8 seconds. It felt fast on a laptop
because the local database answers almost instantly. I wrote a test
with 20 leads that counts the queries: the list ran 42 queries.

### What caused it

Owner name and notes count were fetched per lead in a loop instead of
being fetched together with the leads. The number of queries grew with
the number of leads, so the page got slower as the data grew.

### How I fixed it

I replaced the loop with a single SQL query that uses
`LEFT JOIN users` for the owner name and `LEFT JOIN notes` with
`COUNT(notes.id)` for the notes count, grouped by lead. The list now
runs one query no matter how many leads there are, and returns exactly
the same fields as before. The new test in `test/leads-list.test.js`
passes, along with all other tests.


## Incident 4: Sales manager can see Accounts team leads

### How I found it

The access rules are in `server/lib/access.js`. The comment at the top
states the correct rule — a manager sees every lead in their team — but
the code grouped managers with admins:
`if (user.role === 'admin' || user.role === 'manager')` returned
`where: '1 = 1'`, which means no filter at all. I also checked the
single-lead route in `server/app.js` and found it only checked the lead
id, not whether the lead belongs to the user's team, so another team's
lead could be opened directly by guessing its id. I wrote a test where
a sales manager lists leads and opens an accounts lead; before the fix
the accounts lead appeared in the list.

### What caused it

Managers were given the same unrestricted scope as admins, so the team
filter was never applied for them. The lead detail and add-note routes
did not apply any scope check either.

### How I fixed it

In `access.js`, only admins get the unrestricted scope now; managers get
`leads.team = ?` with their own team. The lead detail and add-note
routes in `app.js` now apply the same scope, so a lead outside the
user's scope returns 404. The new test in `test/access.test.js` passes,
along with all other tests.


## Incident 5: Notes show up empty after the latest migration

### How I found it

Migration `003_notes_content.sql` added a new `content` column to notes
and was supposed to copy the old text from `body` into it. Its copy
statement was `UPDATE notes SET content = body WHERE content IS NOT NULL`.
A brand-new column is NULL for every existing row, so that condition
matched no rows and nothing was copied. The app reads notes from
`content`, so every old note appeared empty, even though the text was
still safe in `body`. I reproduced this in a test by running migrations
001 to 003, inserting a note the old way, and confirming its content was
NULL and the lead detail returned null text.

### What caused it

The backfill condition was backwards: it copied only into rows that
already had content, instead of rows where content was still empty.

### How I fixed it

Migrations 001 to 003 have already run in production, and the README
says an applied migration must not be edited, so I added a new migration
`004_notes_content_backfill.sql` that runs
`UPDATE notes SET content = body WHERE content IS NULL`. I also made the
lead detail query read `COALESCE(notes.content, notes.body)` so a note
can never show empty while its text exists, and updated the seed data to
write both columns. The new tests in `test/notes.test.js` pass, along
with all other tests.


## Incident 6: Duplicate leads and duplicate thank-you emails

### How I found it

The enquiry form already sends a `submission_id` that stays the same
when Send is tapped twice, which is exactly what is needed to recognise
a repeat submission. But in `server/app.js` the create-lead route never
checked that id: it sent the thank-you email first and then inserted a
new lead every time, and the database had no uniqueness rule on
`submission_id`. I wrote a test that sends the same submission twice at
the same time, like a double tap on a slow connection; it created two
leads with different ids.

### What caused it

The submission was not idempotent. The form provided the identifier
needed to deduplicate, but the server stored it without ever using it,
so every retry or double tap created a fresh lead and a fresh email.

### How I fixed it

The create-lead route now checks `submission_id` first and returns the
existing lead if that submission was already recorded, without sending
another email. A new migration,
`005_unique_submission_id.sql`, removes existing duplicates (keeping the
earliest lead and moving its notes) and adds a unique index on
`submission_id`, so even two identical requests arriving together can
only insert one lead; the other returns the winner's lead. The
thank-you email is now sent after the lead is created, only for a new
lead. The new test in `test/duplicate.test.js` passes, along with all
other tests.