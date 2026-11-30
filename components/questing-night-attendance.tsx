import Link from "next/link";
import type { GameStatus } from "@prisma/client";
import { updateNightSignup } from "@/app/questing-nights/actions";
import { nextQuestingDates, questingNightDetailsHref, QUESTING_SEATS } from "@/lib/questing-nights";

type AttendanceSession = {
  night: string;
  date: string;
  startsAt: Date;
  status: GameStatus;
  signups: Array<{ id: number; userId: string; user: { name: string } }>;
};

export function QuestingNightAttendance({ session, viewerId, isPlayer, detailsPage = false }: {
  session: AttendanceSession;
  viewerId?: string;
  isPlayer: boolean;
  detailsPage?: boolean;
}) {
  const { night, date } = session;
  const position = session.signups.findIndex((signup) => signup.userId === viewerId);
  const attendees = session.signups.slice(0, QUESTING_SEATS);
  const waitlist = session.signups.slice(QUESTING_SEATS);
  const open = session.status === "SCHEDULED" && session.startsAt > new Date() && nextQuestingDates(night).includes(date);
  const fields = <>
    <input type="hidden" name="night" value={night} />
    <input type="hidden" name="date" value={date} />
    {detailsPage ? <input type="hidden" name="returnTo" value="details" /> : null}
  </>;

  return (
    <>
      <div>
        <h3>Players</h3>
        {attendees.length ? <ol>{attendees.map((signup) => <li key={signup.id}>{signup.user.name}{signup.userId === viewerId ? " (you)" : ""}</li>)}</ol> : <p>No players signed up yet.</p>}
        <h3>Waitlist</h3>
        {waitlist.length ? <ol>{waitlist.map((signup) => <li key={signup.id}>{signup.user.name}{signup.userId === viewerId ? " (you)" : ""}</li>)}</ol> : <p>No players waiting.</p>}
      </div>
      {position >= 0 ? (
        <>
          <p role="status">{position < QUESTING_SEATS ? "Your seat is confirmed." : `Your waitlist position: ${position - QUESTING_SEATS + 1}.`}</p>
          {session.startsAt > new Date() ? <form action={updateNightSignup}>
            {fields}
            <button className="button button-secondary" name="intent" value="leave">{position < QUESTING_SEATS ? "Cancel signup" : "Leave waitlist"}</button>
          </form> : null}
        </>
      ) : !open ? <p>Signup is not open for this session.</p> : isPlayer ? (
        <form action={updateNightSignup}>
          {fields}
          <button className="button" type="submit">{attendees.length >= QUESTING_SEATS ? "Join waitlist" : "Sign Up Now"}</button>
        </form>
      ) : viewerId ? <p>A player account is required to sign up.</p> : (
        <Link className="button" href={`/login?callbackUrl=${encodeURIComponent(detailsPage ? questingNightDetailsHref(night, date) : `/questing-nights/${night}`)}`}>Sign in to sign up</Link>
      )}
    </>
  );
}
