import Link from "next/link";
import type { GameStatus } from "@prisma/client";
import { acceptNightQuest } from "@/app/questing-nights/actions";
import { prisma } from "@/lib/prisma";
import { STORY_REWARD_DESCRIPTION } from "@/lib/story-rewards";
import { QUESTING_SEATS, questingNightDetailsHref } from "@/lib/questing-nights";

export async function QuestingNightRewards({ session, viewerId, isPlayer }: {
  session: { id: string; night: string; date: string; status: GameStatus; generateLootChestCodes: boolean; signups: Array<{ userId: string }> };
  viewerId?: string;
  isPlayer: boolean;
}) {
  const eligible = session.status === "COMPLETED" && session.generateLootChestCodes && isPlayer && viewerId
    && session.signups.slice(0, QUESTING_SEATS).some((signup) => signup.userId === viewerId);
  const [accepted, characters] = eligible ? await Promise.all([
    prisma.gameParticipant.findFirst({ where: { userId: viewerId, game: { questingNightSessionId: session.id } }, select: { characterId: true } }),
    prisma.character.findMany({ where: { userId: viewerId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]) : [null, []];
  return (
    <section className="list-card stack">
      <h2 style={{ margin: 0 }}>Story Reward Selections</h2>
      <label className="checkbox-row">
        <input type="checkbox" checked={session.generateLootChestCodes} disabled readOnly />
        Generate Loot Chest Code for players when complete.
      </label>
      <p className="muted" style={{ margin: 0 }}>{STORY_REWARD_DESCRIPTION}</p>
      {accepted?.characterId ? <Link className="button button-secondary" href={`/player/characters/${accepted.characterId}`}>View character rewards</Link>
        : eligible ? characters.length ? <form action={acceptNightQuest} className="stack">
          <input type="hidden" name="night" value={session.night} /><input type="hidden" name="date" value={session.date} />
          <label>Character<select name="characterId" required defaultValue=""><option value="" disabled>Choose your character</option>{characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}</select></label>
          <div><button type="submit">Accept completed quest</button></div>
        </form> : <Link className="button" href="/player/characters/new">Add a character to accept this quest</Link>
          : session.status === "COMPLETED" && session.generateLootChestCodes && !viewerId ? <Link className="button" href={`/login?callbackUrl=${encodeURIComponent(questingNightDetailsHref(session.night, session.date))}`}>Sign in to accept your quest</Link> : null}
    </section>
  );
}
