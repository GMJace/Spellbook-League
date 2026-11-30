import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { LocalizedEventTime } from "@/components/localized-event-time";
import { QuestingNightAttendance } from "@/components/questing-night-attendance";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, hasQuestingNightTitle, questingNightDetailsHref, QUESTING_SEATS } from "@/lib/questing-nights";
import { getUpcomingNightSessions } from "@/lib/questing-nights-server";
import { formatTier } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function QuestingNightPage({ params, searchParams }: {
  params: Promise<{ night: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { night } = await params;
  const series = findQuestingNight(night);
  if (!series) notFound();
  const [sessions, login, query] = await Promise.all([getUpcomingNightSessions(night), auth(), searchParams]);
  const titledSessions = sessions.filter((session) => hasQuestingNightTitle(session.questTitle));
  const player = login?.user?.id
    ? await prisma.userRole.findUnique({ where: { userId_role: { userId: login.user.id, role: "PLAYER" } } }) : null;

  return (
    <main className="page-shell stack">
      <header className="stack">
        <img className="questing-night-page-banner" src={series.image} width="2172" height="724" alt={series.title} />
        <h1 className="sr-only">{series.title}</h1>
        <Link href="/#questing-nights-heading" className="button button-secondary">Back to Questing Nights</Link>
      </header>
      {query.message ? <p className="list-card" role="status">{query.message}</p> : null}
      <div className="questing-night-session-grid">
        {titledSessions.map((session) => {
          return (
            <article className="card stack questing-night-session-card" key={session.date} id={session.date}>
              <h2 style={{ margin: 0 }}><LocalizedEventTime isoString={session.startsAt.toISOString()} /></h2>
              <h3 style={{ margin: 0 }}>{session.questTitle}</h3>
              <dl className="dashboard-account-info">
                <div><dt>DM:</dt><dd>{session.dm?.name ?? "To be announced"}</dd></div>
                <div><dt>Tier:</dt><dd>{session.tier ? formatTier(session.tier) : "To be announced"}</dd></div>
                <div><dt>Seats:</dt><dd>{Math.min(session.signups.length, QUESTING_SEATS)} / {QUESTING_SEATS}</dd></div>
              </dl>
              <Link className="button button-secondary" href={questingNightDetailsHref(night, session.date)}>View Quest</Link>
              <QuestingNightAttendance session={session} viewerId={login?.user?.id} isPlayer={Boolean(player)} />
            </article>
          );
        })}
      </div>
      {!titledSessions.length ? <p className="muted">No quests have been announced yet. Check back soon.</p> : null}
    </main>
  );
}
