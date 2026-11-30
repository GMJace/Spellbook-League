import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { LocalizedEventTime } from "@/components/localized-event-time";
import { QuestingNightAttendance } from "@/components/questing-night-attendance";
import { QuestingNightRewards } from "@/components/questing-night-rewards";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, QUESTING_SEATS } from "@/lib/questing-nights";
import { getPublicQuestingNightSession, getQuestingNightPresentation } from "@/lib/questing-nights-server";
import { formatTier } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function QuestingNightDetailPage({ params, searchParams }: {
  params: Promise<{ night: string; date: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { night, date } = await params;
  const series = findQuestingNight(night);
  if (!series) notFound();
  const [session, login, query] = await Promise.all([getPublicQuestingNightSession(night, date), auth(), searchParams]);
  if (!session) notFound();
  const [details, player] = await Promise.all([
    getQuestingNightPresentation(session),
    login?.user?.id ? prisma.userRole.findUnique({ where: { userId_role: { userId: login.user.id, role: "PLAYER" } } }) : null,
  ]);
  const summary = details;
  const seated = Math.min(session.signups.length, QUESTING_SEATS);
  const fields = [
    ["Dungeon Master", session.dm?.name ?? "To be announced"],
    ["Tier", session.tier ? formatTier(session.tier) : "To be announced"],
    ["Price", "Free"],
    ["Duration", details.duration || "To be announced"],
    ["Source (web link)", details.source || "Not recorded"],
    ["Players", String(seated)],
    ["Available spots", `${QUESTING_SEATS - seated} of ${QUESTING_SEATS}`],
  ];

  return (
    <main className="page-shell stack">
      <header className="section-heading">
        <div>
          <p className="eyebrow">QUEST</p>
          <h1 style={{ margin: "0.35rem 0 0" }}>{session.questTitle}</h1>
        </div>
        <Link className="button button-secondary" href={`/questing-nights/${night}#${date}`}>Back to {series.title}</Link>
      </header>
      {query.message ? <p className="list-card" role="status">{query.message}</p> : null}
      <section className="list-card stack">
        <h2 style={{ margin: 0 }}>Game summary</h2>
        <div className="ggcon-game-hero-card regular-game-hero-card">
          <img
            src={details.adventureImagePath}
            alt={details.isDefaultArtwork ? series.title : `${session.questTitle} cover art`}
            className="ggcon-game-cover-image regular-game-cover-image"
            style={details.isDefaultArtwork ? { aspectRatio: "auto", objectFit: "contain", background: "transparent" } : { objectFit: "contain" }}
          />
          <div className="stack">
            <p className="eyebrow">{series.title}</p>
            {summary.gameSummary ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{summary.gameSummary}</p> : null}
            {summary.themes.length ? <div><h3>Themes</h3><ul>{summary.themes.map((line, i) => <li key={i}>{line}</li>)}</ul></div> : null}
            {summary.contentAdvisories.length ? <div><h3>Content Advisories</h3><ul>{summary.contentAdvisories.map((line, i) => <li key={i}>{line}</li>)}</ul></div> : null}
            <p style={{ margin: 0 }}>
              {details.adventureCode ? <>{details.adventureCode} · </> : null}
              <LocalizedEventTime isoString={session.startsAt.toISOString()} />
            </p>
          </div>
        </div>
        <hr style={{ width: "100%", margin: "0.5rem 0", border: 0, borderTop: "1px solid var(--line)" }} />
        <div className="stack" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
          {fields.map(([label, value]) => <div className="list-card stack" key={label} style={{ gap: "0.35rem" }}>
            <span className="muted">{label}</span><strong>{value}</strong>
          </div>)}
        </div>
      </section>
      <section className="list-card stack">
        <h2 style={{ margin: 0 }}>Quest signup</h2>
        <QuestingNightAttendance session={session} viewerId={login?.user?.id} isPlayer={Boolean(player)} detailsPage />
      </section>
      <QuestingNightRewards session={session} viewerId={login?.user?.id} isPlayer={Boolean(player)} />
    </main>
  );
}
