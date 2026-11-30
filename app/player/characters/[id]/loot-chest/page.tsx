import Link from "next/link";
import { notFound } from "next/navigation";

import { redeemChestCode } from "@/app/player/characters/[id]/loot-chest/actions";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CHEST_MAX_RARITY } from "@/lib/loot-chest";
import { MagicItemCardCollection } from "@/components/magic-item-card";

export const dynamic = "force-dynamic";

export default async function LootChestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{
    code?: string;
    error?: string;
    redeemed?: string;
  }>;
}) {
  const user = await requireRole("PLAYER");
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;

  const character = await prisma.character.findFirst({
    where: {
      id,
      userId: user.id,
    },
    select: {
      id: true,
      name: true,
    },
  });

  if (!character) {
    notFound();
  }

  const chest = resolvedSearchParams?.code ? await prisma.gameParticipant.findFirst({
    where: { userId: user.id, characterId: character.id, chestCode: resolvedSearchParams.code, logStatus: "APPROVED", game: { status: "COMPLETED" } },
    include: { magicItemCards: { orderBy: { createdAt: "asc" } }, game: { select: { tier: true } } },
  }) : null;
  const chestTier = chest ? chest.chestTier ?? chest.game.tier : null;

  const statusMessage = resolvedSearchParams?.redeemed && chest?.chestCodeRedeemedAt
    ? "Chest code redeemed. Your Magic Item Card has been added to your character."
    : resolvedSearchParams?.error === "already-redeemed"
      ? "That chest code was already redeemed."
      : resolvedSearchParams?.error === "invalid-code"
        ? "That chest code was not found for this character."
        : resolvedSearchParams?.error === "missing-code"
          ? "Enter a chest code to redeem."
          : resolvedSearchParams?.error === "no-rewards"
            ? "No Magic Item Cards are currently available within this chest's rarity limit. Your code has not been used. Please try again later."
          : "";

  return (
    <main className="stack loot-chest-page">
      <section className="panel stack">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Character rewards</p>
            <h1 style={{ margin: "0.35rem 0 0" }}>Loot Chest Page</h1>
            <p className="muted" style={{ margin: "0.5rem 0 0" }}>
              Redeem a chest code for {character.name}.
            </p>
            {chestTier ? <p className="muted" style={{ margin: "0.5rem 0 0" }}>
              {chestTier.replace("TIER_", "Tier ")} · Maximum rarity: {CHEST_MAX_RARITY[chestTier]}
            </p> : null}
          </div>
          <Link className="button button-secondary" href={`/player/characters/${character.id}`}>
            Back to character
          </Link>
        </div>
      </section>

      <section className="loot-chest-stage" aria-label="Redeem chest code">
        <img
          alt="Ornate fantasy treasure chest"
          className="loot-chest-image"
          src="/loot-chest.png"
        />
        <form action={redeemChestCode.bind(null, character.id)} className="loot-chest-code-form">
          <label htmlFor="lootChestCode">Redeem chest code</label>
          <div className="loot-chest-code-row">
            <input
              autoComplete="off"
              defaultValue={resolvedSearchParams?.code ?? ""}
              id="lootChestCode"
              name="code"
              placeholder="CHEST-XXXX-XXXX-XXXX"
              type="text"
            />
            <button type="submit">Redeem</button>
          </div>
          {statusMessage ? (
            <p className={resolvedSearchParams?.redeemed ? "loot-chest-success" : "loot-chest-error"}>
              {statusMessage}
            </p>
          ) : null}
        </form>
      </section>

      {chest?.chestCodeRedeemedAt && chest.magicItemCards.length ? (
        <section className="loot-chest-reward-section">
          <MagicItemCardCollection cards={chest.magicItemCards.map((card) => ({
            id: card.id, itemName: card.itemName, countsAs: card.countsAs, minorProperty: card.minorProperty,
            rarity: card.rarity, flavorNotes: card.flavorNotes, frontImagePath: card.frontImagePath,
            backImagePath: card.backImagePath, limitedEditionLimit: card.limitedEditionLimit,
            limitedEditionNumber: card.limitedEditionNumber, isCarried: card.isCarried, chestCode: chest.chestCode ?? "",
          }))} />
        </section>
      ) : null}
    </main>
  );
}
