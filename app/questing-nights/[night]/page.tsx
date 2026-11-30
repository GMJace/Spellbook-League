import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { LocalizedEventTime } from "@/components/localized-event-time";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, QUESTING_SEATS } from "@/lib/questing-nights";
import { getUpcomingNightSessions } from "@/lib/questing-nights-server";
import { formatTier } from "@/lib/utils";
import { updateNightSignup } from "../actions";

export const dynamic = "force-dynamic";

export default async function QuestingNightPage({ params, searchParams }: {
  params: Promise<{ night: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const { night } = await params;
  const series = findQuestingNight(night);
  if (!series) notFound();
  const [sessions, login, query] = await Promise.all([getUpcomingNightSessions(night), auth(), searchParams]);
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
        {sessions.map((session) => {
          const position = session.signups.findIndex((signup) => signup.userId === login?.user?.id);
          const attendees = session.signups.slice(0, QUESTING_SEATS);
          const waitlist = session.signups.slice(QUESTING_SEATS);
          const open = session.status === "SCHEDULED" && session.startsAt > new Date();
          return (
            <article className="card stack questing-night-session-card" key={session.date} id={session.date}>
              <h2 style={{ margin: 0 }}><LocalizedEventTime isoString={session.startsAt.toISOString()} /></h2>
              <h3 style={{ margin: 0 }}>{session.questTitle}</h3>
              <dl className="dashboard-account-info">
                <div><dt>DM:</dt><dd>{session.dm?.name ?? "To be announced"}</dd></div>
                <div><dt>Tier:</dt><dd>{session.tier ? formatTier(session.tier) : "To be announced"}</dd></div>
                <div><dt>Seats:</dt><dd>{attendees.length} / {QUESTING_SEATS}</dd></div>
              </dl>
              <div>
                <h3>Players</h3>
                {attendees.length ? <ol>{attendees.map((signup) => <li key={signup.id}>{signup.user.name}{signup.userId === login?.user?.id ? " (you)" : ""}</li>)}</ol> : <p>No players signed up yet.</p>}
                <h3>Waitlist</h3>
                {waitlist.length ? <ol>{waitlist.map((signup) => <li key={signup.id}>{signup.user.name}{signup.userId === login?.user?.id ? " (you)" : ""}</li>)}</ol> : <p>No players waiting.</p>}
              </div>
              {position >= 0 ? (
                <>
                  <p role="status">{position < QUESTING_SEATS ? "Your seat is confirmed." : `Your waitlist position: ${position - QUESTING_SEATS + 1}.`}</p>
                  {session.startsAt > new Date() ? <form action={updateNightSignup}>
                    <input type="hidden" name="night" value={night} /><input type="hidden" name="date" value={session.date} />
                    <button className="button button-secondary" name="intent" value="leave">{position < QUESTING_SEATS ? "Cancel signup" : "Leave waitlist"}</button>
                  </form> : null}
                </>
              ) : !open ? <p>Signup is closed for this session.</p> : player ? (
                <form action={updateNightSignup}>
                  <input type="hidden" name="night" value={night} /><input type="hidden" name="date" value={session.date} />
                  <button className="button" type="submit">{attendees.length >= QUESTING_SEATS ? "Join waitlist" : "Sign Up Now"}</button>
                </form>
              ) : login?.user?.id ? <p>A player account is required to sign up.</p> : (
                <Link className="button" href={`/login?callbackUrl=${encodeURIComponent(`/questing-nights/${night}`)}`}>Sign in to sign up</Link>
              )}
            </article>
          );
        })}
      </div>
    </main>
  );
}
