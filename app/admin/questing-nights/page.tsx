import Link from "next/link";
import { AdminPageHeader } from "@/components/admin-page-header";
import { LocalizedEventTime } from "@/components/localized-event-time";
import { requireAdminUser } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, questingNights, questingNightStart, QUESTING_SEATS } from "@/lib/questing-nights";
import { getUpcomingNightSessions, nightSessionInclude } from "@/lib/questing-nights-server";
import { formatTier } from "@/lib/utils";
import { manageQuestingNight } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminQuestingNightsPage({ searchParams }: {
  searchParams: Promise<{ night?: string; date?: string; message?: string }>;
}) {
  await requireAdminUser();
  const query = await searchParams;
  const [dms, players, upcoming] = await Promise.all([
    prisma.user.findMany({ where: { roles: { some: { role: "DM" } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { roles: { some: { role: "PLAYER" } } }, select: { id: true, name: true, discordHandle: true }, orderBy: { name: "asc" } }),
    Promise.all(questingNights.map((night) => getUpcomingNightSessions(night.slug))),
  ]);
  let sessions = upcoming.flat().sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  let dateError = "";
  if (query.night && query.date) {
    try {
      const startsAt = questingNightStart(query.night, query.date);
      const saved = await prisma.questingNightSession.findUnique({ where: { night_date: { night: query.night, date: query.date } }, include: nightSessionInclude });
      sessions = [saved ?? { id: null, night: query.night, date: query.date, startsAt, questTitle: "Quest to be announced", dmId: null, dm: null, tier: null, status: "SCHEDULED", signups: [] }];
    } catch (error) { dateError = error instanceof Error ? error.message : "Choose a valid date."; }
  }
  return (
    <main className="page-shell stack">
      <AdminPageHeader title="Questing Nights" description="Edit quest details and manage the six seats and waitlist for each session. All sessions start at 7 PM Alberta time (America/Edmonton)." />
      <form className="list-card stack" method="get">
        <h2 style={{ margin: 0 }}>Open a scheduled date</h2>
        <label>Questing night<select name="night" defaultValue={query.night}>{questingNights.map((night) => <option key={night.slug} value={night.slug}>{night.title}</option>)}</select></label>
        <label>Alberta calendar date<input name="date" type="date" defaultValue={query.date} required /></label>
        <div className="inline-actions"><button className="button">Open date</button><Link className="button button-secondary" href="/admin/questing-nights">Show next three of each night</Link></div>
      </form>
      {dateError ? <p role="alert">{dateError}</p> : null}
      {query.message ? <p className="list-card" role="status">{query.message}</p> : null}
      {sessions.map((session) => (
        <section className="card stack" key={`${session.night}-${session.date}`}>
          <h2 style={{ margin: 0 }}>{findQuestingNight(session.night)?.title} — {session.date}</h2>
          <LocalizedEventTime isoString={session.startsAt.toISOString()} />
          <Link href={`/questing-nights/${session.night}`} className="button button-secondary">View public page</Link>
          <form action={manageQuestingNight} className="stack">
            <input type="hidden" name="night" value={session.night} /><input type="hidden" name="date" value={session.date} />
            <label>Quest title<input name="questTitle" defaultValue={session.questTitle} maxLength={200} required /></label>
            <label>DM<select name="dmId" defaultValue={session.dmId ?? ""}><option value="">To be announced</option>{dms.map((dm) => <option key={dm.id} value={dm.id}>{dm.name}</option>)}</select></label>
            <label>Tier<select name="tier" defaultValue={session.tier ?? ""}><option value="">To be announced</option>{(["TIER_1", "TIER_2", "TIER_3", "TIER_4"] as const).map((tier) => <option key={tier} value={tier}>{formatTier(tier)}</option>)}</select></label>
            <label>Status<select name="status" defaultValue={session.status}><option value="SCHEDULED">Scheduled</option><option value="CANCELLED">Cancelled</option><option value="COMPLETED">Completed</option></select></label>
            <div><button className="button" name="intent" value="save">Save session</button></div>
          </form>
          <h3>Attendance — {Math.min(session.signups.length, QUESTING_SEATS)} / {QUESTING_SEATS} seats</h3>
          {session.signups.length ? <ol className="stack questing-night-admin-attendance">{session.signups.map((signup, index) => <li key={signup.id}>
            <span>{signup.user.name} — {index < QUESTING_SEATS ? `Seat ${index + 1}` : `Waitlist ${index - QUESTING_SEATS + 1}`}</span>
            <form action={manageQuestingNight}>
              <input type="hidden" name="night" value={session.night} /><input type="hidden" name="date" value={session.date} /><input type="hidden" name="userId" value={signup.userId} />
              <button className="button button-secondary button-small" name="intent" value="remove" aria-label={`Remove ${signup.user.name}`}>Remove</button>
            </form>
          </li>)}</ol> : <p>No players signed up.</p>}
          {session.status === "SCHEDULED" && session.startsAt > new Date() ? <form action={manageQuestingNight} className="stack">
            <input type="hidden" name="night" value={session.night} /><input type="hidden" name="date" value={session.date} />
            <label>Add a player<select name="userId" required defaultValue=""><option value="" disabled>Select a player</option>{players.filter((player) => !session.signups.some((signup) => signup.userId === player.id)).map((player) => <option key={player.id} value={player.id}>{player.name}{player.discordHandle ? ` (${player.discordHandle})` : ""}</option>)}</select></label>
            <div><button className="button" name="intent" value="add">Add to attendance</button></div>
          </form> : null}
        </section>
      ))}
    </main>
  );
}
