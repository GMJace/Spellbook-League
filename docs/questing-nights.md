# Questing Nights

Public pages: `/questing-nights/wednesday`, `/questing-nights/friday`, and
`/questing-nights/saturday`. Admin: `/admin/questing-nights` (full admin access).

Each public page shows the next three occurrences of that weekday, including
today until its start time. Each start is calculated separately at 19:00 in
`America/Edmonton`, preserving the Alberta start. Alberta adopted permanent
UTC-6 on November 1, 2026; `lib/alberta-time.ts` handles Node/browser timezone
databases that still apply the former winter UTC-7 rule. See the
[Alberta government guidance](https://www.alberta.ca/albertas-new-time-system-abt).
The existing localized time component displays the resulting instant in the
visitor's timezone. Unconfigured dates show “Quest to be announced”, with DM
and tier also to be announced; players can reserve seats before details are set.

Attendance uses registered player accounts. A unique session/player constraint
prevents duplicate reservations. The first six entries ordered by their
auto-incrementing signup ID are seated; later entries form the waitlist.
Removing an entry automatically promotes the next waiting player. Rejoining
places the player at the end of the queue. Cancelling a session closes signup
without deleting attendance. Public signup closes at the session start.

Admins can edit the next three of each night or open any other calendar date
matching the selected weekday. They can set the title, registered DM, tier,
and status, and add or remove registered players. These reservations are
independent of game reward logs and paid-ticket checkout.

## Deployment

This feature adds two tables. Back up the production SQLite database before
deployment. Run the additive migration against a database snapshot first:

```sh
npm run db:generate
npm run db:migrate:questing-nights
npm run test:questing-nights
npm run build
```

When promoting the verified release, run `npm run db:migrate:questing-nights`
with the production `DATABASE_URL` before restarting the new application. The
script uses `CREATE ... IF NOT EXISTS` in a transaction, so repeated execution
is safe. Regenerate the Prisma client in both the build and live dependencies.
Do not run `prisma db push` against production to deploy these tables.

Local integration tests use disposable databases. Coverage includes the SQL
migration, DST and date boundaries, concurrent and duplicate signups, six-seat
allocation, automatic waitlist promotion, cancelled sessions, and action access
checks.
