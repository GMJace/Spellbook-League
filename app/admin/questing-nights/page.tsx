import Link from "next/link";
import { AdminPageHeader } from "@/components/admin-page-header";
import { AdminQuestingNightForm } from "@/components/admin-questing-night-form";
import { LocalizedEventTime } from "@/components/localized-event-time";
import { requireAdminUser } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, hasQuestingNightTitle, questingNightDetailDefaults, questingNightDetailsHref, questingNights, questingNightStart, QUESTING_SEATS } from "@/lib/questing-nights";
import { getQuestingNightPresentation, getUpcomingNightSessions, nightSessionInclude } from "@/lib/questing-nights-server";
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
  const allUpcoming = upcoming.flat().sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const selectedNight = query.night ?? allUpcoming[0].night;
  let sessions = allUpcoming.filter((session) => session.night === selectedNight).slice(0, 1);
  let dateError = "";
  if (!findQuestingNight(selectedNight)) dateError = "Choose a valid questing night.";
  else if (query.date) {
    try {
      const startsAt = questingNightStart(selectedNight, query.date);
      const saved = await prisma.questingNightSession.findUnique({ where: { night_date: { night: selectedNight, date: query.date } }, include: nightSessionInclude });
      sessions = [saved ?? { ...questingNightDetailDefaults, generateLootChestCodes: false, id: null, night: selectedNight, date: query.date, startsAt, questTitle: "Quest to be announced", dmId: null, dm: null, tier: null, status: "SCHEDULED", signups: [] }];
    } catch (error) { sessions = []; dateError = error instanceof Error ? error.message : "Choose a valid date."; }
  }
  const details = await Promise.all(sessions.map((session) => getQuestingNightPresentation(session)));
  return (
    <main className="page-shell stack admin-questing-nights-page">
      <AdminPageHeader title="Questing Nights" />
      <form className="list-card stack questing-night-date-picker" method="get">
        <h2 style={{ margin: 0 }}>Open a scheduled date</h2>
        <label>Questing night<select name="night" defaultValue={selectedNight}>{questingNights.map((night) => <option key={night.slug} value={night.slug}>{night.title}</option>)}</select></label>
        <label>Alberta calendar date<input name="date" type="date" defaultValue={query.date ?? sessions[0]?.date} required /></label>
        <div className="inline-actions"><button className="button">Open date</button><Link className="button button-secondary" href="/admin/questing-nights">Next scheduled night</Link></div>
      </form>
      {dateError ? <p role="alert">{dateError}</p> : null}
      {query.message ? <p className="list-card" role="status">{query.message}</p> : null}
      {sessions.map((session, index) => (
        <section className="card stack questing-night-admin-session" key={`${session.night}-${session.date}`}>
          <h2 style={{ margin: 0 }}>{findQuestingNight(session.night)?.title} — {session.date}</h2>
          <LocalizedEventTime isoString={session.startsAt.toISOString()} />
          <Link href={hasQuestingNightTitle(session.questTitle) ? questingNightDetailsHref(session.night, session.date) : `/questing-nights/${session.night}`} className="button button-secondary">View public page</Link>
          <AdminQuestingNightForm
            night={session.night} date={session.date} dms={dms}
            currentArtwork={details[index].adventureImagePath}
            catalogArtwork={details[index].catalogArtwork}
            bannerImage={findQuestingNight(session.night)!.image}
            initialValues={{
              questTitle: session.questTitle, adventureCode: details[index].adventureCode,
              dmId: session.dmId ?? "", tier: session.tier ?? "", status: session.status,
              generateLootChestCodes: session.generateLootChestCodes,
              artworkMode: session.adventureImagePath == null ? "catalog" : session.adventureImagePath === "" ? "banner" : "custom",
              adventureImagePath: session.adventureImagePath?.startsWith("data:") ? "" : session.adventureImagePath ?? "",
              gameSummary: details[index].gameSummary, themes: details[index].themes.join("\n"),
              contentAdvisories: details[index].contentAdvisories.join("\n"), duration: details[index].duration, source: details[index].source,
            }}
          />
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
