# Questing Nights

Public pages: `/questing-nights/wednesday`, `/questing-nights/friday`, and
`/questing-nights/saturday`. Admin: `/admin/questing-nights` (full admin access).

Published sessions have individual public pages at
`/questing-nights/{night}/{YYYY-MM-DD}`, linked from the date cards and Questboard.
These share the same attendance queue and signup actions as the night pages.
Sessions without an assigned title return 404. Artwork and summary come from
the active module catalog only when the title (and tier, if set) matches a
single module. Otherwise the night banner is used as transparent artwork.
Admins can override artwork (catalog, default banner, URL, or upload), summary,
themes, content advisories, adventure code, duration, and source per session.
Typing an exact, unique active catalog title fills these fields and the tier
automatically. Partial or ambiguous titles offer module choices; selecting a
choice resolves the specific catalog record by ID. Saved custom values are
preserved when the editor first opens, and autofill changes are saved only
when the admin selects Save session.
Nullable fields inherit catalog details; saved empty text deliberately clears
the corresponding public field. An empty artwork value selects the banner.

Each public page shows the next three occurrences of that weekday, including
today until its start time. Each start is calculated separately at 19:00 in
`America/Edmonton`, preserving the Alberta start. Alberta adopted permanent
UTC-6 on November 1, 2026; `lib/alberta-time.ts` handles Node/browser timezone
databases that still apply the former winter UTC-7 rule. See the
[Alberta government guidance](https://www.alberta.ca/albertas-new-time-system-abt).
The existing localized time component displays the resulting instant in the
visitor's timezone. Dates without an assigned quest title remain visible only
in the admin editor. Titled quests may still show DM and tier as to be announced.

Attendance uses registered player accounts. A unique session/player constraint
prevents duplicate reservations. The first six entries ordered by their
auto-incrementing signup ID are seated; later entries form the waitlist.
Removing an entry automatically promotes the next waiting player. Rejoining
places the player at the end of the queue. Cancelling a session closes signup
without deleting attendance. Public signup closes at the session start.

Admins edit one session at a time, starting with the next scheduled night.
The date selector opens any calendar date matching the selected weekday.
They can set the title, registered DM, tier,
and status, and add or remove registered players. These reservations are
independent of game reward logs and paid-ticket checkout.

## Deployment

This feature adds two tables and optional per-session detail columns. Back up the production SQLite database before
deployment. Run the additive migration against a database snapshot first:

```sh
npm run db:generate
npm run db:migrate:questing-nights
npm run test:questing-nights
npm run build
```

When promoting the verified release, run `npm run db:migrate:questing-nights`
with the production `DATABASE_URL` before restarting the new application. The
script creates missing tables and adds any missing detail columns, so repeated
execution is safe and existing attendance is preserved. Regenerate the Prisma
client in both the build and live dependencies.
Do not run `prisma db push` against production to deploy these tables.

Local integration tests use disposable databases. Coverage includes the SQL
migration, DST and date boundaries, concurrent and duplicate signups, six-seat
allocation, automatic waitlist promotion, cancelled sessions, and action access
checks.
