"use client";

import { formatZonedDate } from "@/lib/alberta-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import {
  getParticipantCharacterLabel,
  TBD_CHARACTER_OPTION_LABEL,
  TBD_CHARACTER_VALUE,
} from "@/lib/game-participants";
import { calculateCheckoutTotals } from "@/lib/checkout-pricing";
import { LocalizedEventTime } from "@/components/localized-event-time";
import { PayPalCheckoutButton } from "@/components/paypal-checkout-button";
import type { LeaguePayPalCheckoutPayload } from "@/lib/paypal-checkout-types";
import { formatTier, formatUsd, type Tier } from "@/lib/utils";

type LeagueCartGame = {
  id: string;
  title: string;
  adventureCode: string;
  datePlayed: string;
  dmName: string;
  grimTidingCost: number;
  isGrimTidings: boolean;
  tier: "TIER_1" | "TIER_2" | "TIER_3" | "TIER_4";
  ticketPrice: string;
  ticketPriceUsd: number;
  hasTicketAccessCode: boolean;
  seatCapacity: number;
  participantCount: number;
};

type PlayerCharacter = {
  id: string;
  name: string;
  tier: Tier;
};

type LeagueCartBuilderProps = {
  availableStoreCreditUsd: number;
  availableTidings: number;
  currentPatronAccessEndsAt: null | string;
  games: LeagueCartGame[];
  initialSelectedGameIds: string[];
  initialMembershipQuantity: number;
  isPlayerSignedIn: boolean;
  membershipProduct: {
    description: string;
    durationDays: number;
    isActive: boolean;
    name: string;
    priceUsd: number;
  };
  paypalClientId: string | null;
  playerCharacters: PlayerCharacter[];
  salesTaxRatePct: number;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

function isValidEmailAddress(value: string) {
  return EMAIL_PATTERN.test(value.trim());
}

function formatPriceLabel(amount: number) {
  return Number.isInteger(amount) ? `$${amount} USD` : `$${amount.toFixed(2)} USD`;
}

export function LeagueCartBuilder({
  availableStoreCreditUsd,
  availableTidings,
  currentPatronAccessEndsAt,
  games,
  initialSelectedGameIds,
  initialMembershipQuantity,
  isPlayerSignedIn,
  membershipProduct,
  paypalClientId,
  playerCharacters,
  salesTaxRatePct,
}: LeagueCartBuilderProps) {
  const router = useRouter();
  const [selectedGameQuantities, setSelectedGameQuantities] = useState(() =>
    Object.fromEntries(
      initialSelectedGameIds
        .filter((id) => games.some((game) => game.id === id))
        .map((id) => [id, 1]),
    ) as Record<string, number>,
  );
  const [selectedCharacterByGame, setSelectedCharacterByGame] = useState(() =>
    Object.fromEntries(
      initialSelectedGameIds
        .filter((id) => games.some((game) => game.id === id))
        .map((id) => [id, TBD_CHARACTER_VALUE]),
    ) as Record<string, string>,
  );
  const [membershipQuantity, setMembershipQuantity] = useState(
    membershipProduct.isActive ? Math.min(Math.max(initialMembershipQuantity, 0), 1) : 0,
  );
  const [guestEmailsByGame, setGuestEmailsByGame] = useState<Record<string, string[]>>({});
  const [accessCodesByGame, setAccessCodesByGame] = useState<Record<string, string>>({});
  const [accessCodeMessagesByGame, setAccessCodeMessagesByGame] = useState<Record<string, string>>(
    {},
  );
  const [redeemingGameId, setRedeemingGameId] = useState<string | null>(null);

  const updateSelectedQuantity = (gameId: string, quantity: number) => {
    const game = games.find((entry) => entry.id === gameId);
    const normalizedQuantity = game?.isGrimTidings ? (quantity > 0 ? 1 : 0) : quantity;

    setSelectedGameQuantities((current) => ({
      ...current,
      [gameId]: normalizedQuantity,
    }));
    setGuestEmailsByGame((current) => {
      if (game?.isGrimTidings) {
        return {
          ...current,
          [gameId]: [],
        };
      }

      const nextEmails = current[gameId] ?? [];
      const guestTicketCount = Math.max(normalizedQuantity - 1, 0);

      return {
        ...current,
        [gameId]: nextEmails.slice(0, guestTicketCount).concat(
          Array.from({ length: Math.max(guestTicketCount - nextEmails.length, 0) }, () => ""),
        ),
      };
    });
    setSelectedCharacterByGame((current) => {
      if (normalizedQuantity <= 0) {
        return current;
      }

      const eligibleCharacters = playerCharacters.filter(
        (character) => character.tier === game?.tier,
      );
      const currentCharacterId = current[gameId] ?? "";

      if (eligibleCharacters.some((character) => character.id === currentCharacterId)) {
        return current;
      }

      if (currentCharacterId === TBD_CHARACTER_VALUE) {
        return current;
      }

      return {
        ...current,
        [gameId]: TBD_CHARACTER_VALUE,
      };
    });
  };

  const updateGuestEmail = (gameId: string, index: number, value: string) => {
    setGuestEmailsByGame((current) => {
      const nextEmails = [...(current[gameId] ?? [])];
      nextEmails[index] = value;

      return {
        ...current,
        [gameId]: nextEmails,
      };
    });
  };

  const redeemAccessCode = async (game: LeagueCartGame) => {
    if (!isPlayerSignedIn) {
      setAccessCodeMessagesByGame((current) => ({
        ...current,
        [game.id]: "Sign in with a player account before redeeming an access code.",
      }));
      return;
    }

    const accessCode = accessCodesByGame[game.id]?.trim() ?? "";
    const selectedCharacterId = selectedCharacterByGame[game.id] || TBD_CHARACTER_VALUE;

    if (!accessCode) {
      setAccessCodeMessagesByGame((current) => ({
        ...current,
        [game.id]: "Enter the game's access code first.",
      }));
      return;
    }

    setRedeemingGameId(game.id);
    setAccessCodeMessagesByGame((current) => ({
      ...current,
      [game.id]: "",
    }));

    try {
      const response = await fetch("/api/league/redeem-access-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          accessCode,
          characterId: selectedCharacterId,
          gameId: game.id,
        }),
      });

      const result = (await response.json()) as { error?: string; success?: boolean };

      if (!response.ok) {
        setAccessCodeMessagesByGame((current) => ({
          ...current,
          [game.id]: result.error ?? "Unable to redeem that access code.",
        }));
        return;
      }

      setAccessCodeMessagesByGame((current) => ({
        ...current,
        [game.id]: "Access code accepted. You are now signed up for this game.",
      }));
      setAccessCodesByGame((current) => ({
        ...current,
        [game.id]: "",
      }));
      setSelectedGameQuantities((current) => ({
        ...current,
        [game.id]: 0,
      }));
      router.refresh();
    } catch {
      setAccessCodeMessagesByGame((current) => ({
        ...current,
        [game.id]: "Unable to redeem that access code right now.",
      }));
    } finally {
      setRedeemingGameId(null);
    }
  };

  const selectedGames = useMemo(
    () => games.filter((game) => (selectedGameQuantities[game.id] ?? 0) > 0),
    [games, selectedGameQuantities],
  );
  const selectedGameCharacterIssues = selectedGames.map((game) => {
    const eligibleCharacters = playerCharacters.filter((character) => character.tier === game.tier);
    const selectedCharacterId = selectedCharacterByGame[game.id] ?? "";
    const selectedCharacter = eligibleCharacters.find(
      (character) => character.id === selectedCharacterId,
    );
    const usesTbd = selectedCharacterId === TBD_CHARACTER_VALUE;

    return {
      game,
      selectedCharacter: usesTbd ? null : selectedCharacter ?? null,
      valid: isPlayerSignedIn && (usesTbd || Boolean(selectedCharacter)),
    };
  });
  const subtotal = selectedGames.reduce(
    (total, game) =>
      game.isGrimTidings
        ? total
        : total + game.ticketPriceUsd * (selectedGameQuantities[game.id] ?? 0),
    0,
  ) + membershipProduct.priceUsd * membershipQuantity;
  const selectedTidingsRequired = selectedGames.reduce(
    (total, game) =>
      total +
      (game.isGrimTidings ? game.grimTidingCost * (selectedGameQuantities[game.id] ?? 0) : 0),
    0,
  );
  const { payableAmountUsd, storeCreditAppliedUsd: appliedStoreCreditUsd, taxUsd } =
    calculateCheckoutTotals({
      availableStoreCreditUsd,
      salesTaxRatePct,
      subtotalUsd: subtotal,
    });
  const hasSelections = selectedGames.length > 0 || membershipQuantity > 0;
  const hasInvalidSelectedCharacters = selectedGameCharacterIssues.some((entry) => !entry.valid);
  const hasMembershipSignInIssue = membershipQuantity > 0 && !isPlayerSignedIn;
  const hasGrimTidingsSelection = selectedGames.some((game) => game.isGrimTidings);
  const hasPaidLeagueSelection = selectedGames.some((game) => !game.isGrimTidings);
  const hasMixedTidingsAndUsdSelections =
    hasGrimTidingsSelection && (hasPaidLeagueSelection || membershipQuantity > 0);
  const hasInsufficientTidings = selectedTidingsRequired > availableTidings;
  const guestEmailIssues = selectedGames.flatMap((game) => {
    if (game.isGrimTidings) {
      return [];
    }

    const quantity = selectedGameQuantities[game.id] ?? 0;
    const requiredGuestCount = Math.max(quantity - 1, 0);
    const guestEmails = (guestEmailsByGame[game.id] ?? []).slice(0, requiredGuestCount);

    return guestEmails.map((email, index) => ({
      email,
      gameId: game.id,
      index,
      valid: isValidEmailAddress(email),
    }));
  });
  const hasIncompleteGuestEmails = guestEmailIssues.some((entry) => !entry.valid);
  const checkoutSummary = selectedGames
    .map((game) => {
      const guestEmails = (guestEmailsByGame[game.id] ?? [])
        .slice(0, Math.max((selectedGameQuantities[game.id] ?? 0) - 1, 0))
        .map((email) => email.trim())
        .filter(Boolean);
      const selectedCharacterId = selectedCharacterByGame[game.id] ?? "";
      const characterName = getParticipantCharacterLabel(
        selectedCharacterId === TBD_CHARACTER_VALUE
          ? null
          : playerCharacters.find((character) => character.id === selectedCharacterId)?.name,
      );

      const guestEmailSummary = guestEmails.length
        ? `; Guest emails: ${guestEmails.join(", ")}`
        : "";

      return game.isGrimTidings
        ? `${game.title} x${selectedGameQuantities[game.id] ?? 0} (${game.grimTidingCost} Tiding${game.grimTidingCost === 1 ? "" : "s"}); Character: ${characterName}`
        : `${game.title} x${selectedGameQuantities[game.id] ?? 0} (${game.ticketPrice}); Character: ${characterName}${guestEmailSummary}`;
    })
    .concat(
      membershipQuantity > 0
        ? [
            `${membershipProduct.name} x${membershipQuantity} (${formatUsd(
              membershipProduct.priceUsd,
            )}); Duration: ${membershipProduct.durationDays} days`,
          ]
        : [],
    )
    .join(" | ");
  const checkoutPayload: LeaguePayPalCheckoutPayload = {
    checkoutType: "LEAGUE",
    membershipQuantity,
    items: selectedGames.map((game) => ({
      characterId: selectedCharacterByGame[game.id] ?? "",
      gameId: game.id,
      guestEmails: (guestEmailsByGame[game.id] ?? [])
        .slice(0, Math.max((selectedGameQuantities[game.id] ?? 0) - 1, 0))
        .map((email) => email.trim())
        .filter(Boolean),
      quantity: selectedGameQuantities[game.id] ?? 0,
    })),
  };

  return (
    <div className="stack">
      <div className="grid two ggcon-cart-grid">
        <section className="card ledger-panel stack">
          <div className="stack" style={{ gap: "0.45rem" }}>
            <p className="eyebrow">Customize Purchase</p>
            <h1 style={{ margin: 0 }}>QUEST Cart</h1>
            <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
              Add memberships, paid QUESTS, and Grim Tidings games to your cart before continuing to checkout.
            </p>
          </div>

          <div className="list-card stack">
            <div className="section-heading">
              <h2 style={{ margin: 0 }}>Checkout summary</h2>
            </div>
            {hasSelections ? (
              <div className="stack" style={{ gap: "0.75rem" }}>
                {membershipQuantity > 0 ? (
                  <div className="stack league-cart-summary-item" style={{ gap: "0.35rem" }}>
                    <div className="ggcon-summary-line">
                      <span>{membershipProduct.name} x{membershipQuantity}</span>
                      <strong>{formatUsd(membershipProduct.priceUsd * membershipQuantity)}</strong>
                    </div>
                    <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                      Patron access for {membershipProduct.durationDays} days.
                    </p>
                  </div>
                ) : null}
                {selectedGames.map((game) => {
                  const guestEmails = (guestEmailsByGame[game.id] ?? [])
                    .slice(0, Math.max((selectedGameQuantities[game.id] ?? 0) - 1, 0))
                    .map((email) => email.trim())
                    .filter(Boolean);

                  return (
                    <div className="stack league-cart-summary-item" key={game.id} style={{ gap: "0.35rem" }}>
                      <div className="ggcon-summary-line">
                        <span>
                          {game.title} x{selectedGameQuantities[game.id] ?? 0}
                        </span>
                        <strong>
                          {game.isGrimTidings
                            ? `${game.grimTidingCost} Tiding${game.grimTidingCost === 1 ? "" : "s"}`
                            : formatUsd(game.ticketPriceUsd * (selectedGameQuantities[game.id] ?? 0))}
                        </strong>
                      </div>
                      <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                        Character:{" "}
                        <strong>
                          {getParticipantCharacterLabel(
                            (selectedCharacterByGame[game.id] ?? "") === TBD_CHARACTER_VALUE
                              ? null
                              : playerCharacters.find(
                                  (character) => character.id === selectedCharacterByGame[game.id],
                                )?.name,
                          )}
                        </strong>
                      </p>
                      {guestEmails.length ? (
                        <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                          Extra tickets: {guestEmails.join(", ")}
                        </p>
                      ) : null}
                      {game.isGrimTidings ? (
                        <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                          Grim Tidings seats are single-seat checkouts and cannot include guest tickets.
                        </p>
                      ) : null}
                    </div>
                  );
                })}
                {selectedTidingsRequired > 0 ? (
                  <div className="ggcon-summary-line">
                    <span>Tidings to spend</span>
                    <strong>
                      {selectedTidingsRequired} Tiding{selectedTidingsRequired === 1 ? "" : "s"}
                    </strong>
                  </div>
                ) : null}
                <div className="ggcon-summary-total">
                  <span>Subtotal</span>
                  <strong>{formatUsd(subtotal)}</strong>
                </div>
                <div className="ggcon-summary-line">
                  <span>
                    Sales tax (
                    {salesTaxRatePct.toFixed(salesTaxRatePct % 1 === 0 ? 0 : 2)}
                    %)
                  </span>
                  <strong>{formatUsd(taxUsd)}</strong>
                </div>
                {appliedStoreCreditUsd > 0 ? (
                  <div className="ggcon-summary-line">
                    <span>Account credit</span>
                    <strong>-{formatUsd(appliedStoreCreditUsd)}</strong>
                  </div>
                ) : null}
                <div className="ggcon-summary-total">
                  <span>Total due</span>
                  <strong>{formatUsd(payableAmountUsd)}</strong>
                </div>
              </div>
            ) : (
              <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                Add a paid QUEST, a Grim Tidings game, or the Grimoire Guild membership to start checkout.
              </p>
            )}
          </div>

          <div className="list-card stack">
            <div className="section-heading">
              <h2 style={{ margin: 0 }}>Checkout</h2>
            </div>
            <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
              Selected items: {checkoutSummary || "Nothing selected yet."}
            </p>
            <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
              Sales tax of{" "}
              {salesTaxRatePct.toFixed(salesTaxRatePct % 1 === 0 ? 0 : 2)}
              % is applied to everything sold in this cart.
            </p>
            {availableStoreCreditUsd > 0 ? (
              <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                Available account credit: {formatUsd(availableStoreCreditUsd)}.
                {appliedStoreCreditUsd > 0
                  ? ` ${formatUsd(appliedStoreCreditUsd)} will be applied to your taxed total before checkout.`
                  : ""}
              </p>
            ) : null}
            {hasGrimTidingsSelection ? (
              <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                Available Tidings: {availableTidings}. Selected Grim Tidings games will spend {selectedTidingsRequired} Tiding{selectedTidingsRequired === 1 ? "" : "s"}.
              </p>
            ) : null}
            {hasIncompleteGuestEmails ? (
              <p className="muted ggcon-meta-note league-cart-warning" style={{ margin: 0 }}>
                Enter a valid email for each extra ticket before checkout.
              </p>
            ) : null}
            {!isPlayerSignedIn && hasSelections ? (
              <p className="muted ggcon-meta-note league-cart-warning" style={{ margin: 0 }}>
                Sign in with a player account to choose a character before checkout.
              </p>
            ) : null}
            {hasMembershipSignInIssue ? (
              <p className="muted ggcon-meta-note league-cart-warning" style={{ margin: 0 }}>
                Sign in with a player account before purchasing the Grimoire Guild membership.
              </p>
            ) : null}
            {isPlayerSignedIn && hasInvalidSelectedCharacters ? (
              <p className="muted ggcon-meta-note league-cart-warning" style={{ margin: 0 }}>
                Choose a matching-tier character or select TBD for each QUEST.
              </p>
            ) : null}
            {hasMixedTidingsAndUsdSelections ? (
              <p className="muted ggcon-meta-note league-cart-warning" style={{ margin: 0 }}>
                Grim Tidings games must be checked out separately from paid QUESTS and memberships.
              </p>
            ) : null}
            {isPlayerSignedIn && hasInsufficientTidings ? (
              <p className="muted ggcon-meta-note league-cart-warning" style={{ margin: 0 }}>
                You need {selectedTidingsRequired - availableTidings} more Tiding{selectedTidingsRequired - availableTidings === 1 ? "" : "s"} to complete this Grim Tidings checkout.
              </p>
            ) : null}

            <PayPalCheckoutButton
              clientId={paypalClientId}
              disabled={
                !hasSelections ||
                hasIncompleteGuestEmails ||
                hasInvalidSelectedCharacters ||
                hasMembershipSignInIssue ||
                hasMixedTidingsAndUsdSelections ||
                hasInsufficientTidings
              }
              disabledText="Continue to PayPal"
              payableAmountUsd={payableAmountUsd}
              payload={checkoutPayload}
              zeroAmountButtonLabel={
                selectedTidingsRequired > 0
                  ? `Spend ${selectedTidingsRequired} Tiding${selectedTidingsRequired === 1 ? "" : "s"}`
                  : undefined
              }
              zeroAmountPendingText={
                selectedTidingsRequired > 0 ? "Finalizing your Grim Tidings checkout..." : undefined
              }
              zeroAmountSuccessMessage={
                selectedTidingsRequired > 0
                  ? "Grim Tidings checkout completed and your seat has been claimed."
                  : undefined
              }
            />

            <div className="inline-actions" style={{ flexWrap: "wrap" }}>
              <Link className="button secondary" href="/store">
                Back to Store
              </Link>
              {selectedGames.length === 1 ? (
                <Link className="button secondary" href={`/league/games/${selectedGames[0].id}`}>
                  Review selected game
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        <section className="card ledger-panel stack ggcon-cart-tickets-card">
          <div className="section-heading">
            <h2 style={{ margin: 0 }}>Store items</h2>
          </div>
          <div className="ggcon-ticket-grid league-ticket-grid">
            <div className="ggcon-ticket-option">
              <div className="stack" style={{ gap: "0.35rem" }}>
                <strong>{membershipProduct.name}</strong>
                <span className="muted ggcon-meta-note">{membershipProduct.description}</span>
                {currentPatronAccessEndsAt ? (
                  <span className="muted ggcon-meta-note">
                    Current Patron access through{" "}
                    {formatZonedDate(new Date(currentPatronAccessEndsAt), {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    }, "en-CA")}
                    . Purchasing again extends your access.
                  </span>
                ) : null}
                {membershipProduct.isActive ? (
                  <label className="stack ggcon-ticket-quantity" style={{ gap: "0.35rem" }}>
                    <span className="muted">Memberships</span>
                    <select
                      value={membershipQuantity}
                      onChange={(event) => setMembershipQuantity(Number(event.target.value))}
                    >
                      <option value={0}>No membership</option>
                      <option value={1}>1 annual membership</option>
                    </select>
                  </label>
                ) : (
                  <span className="muted ggcon-meta-note league-cart-warning">
                    Grimoire Guild membership is not available right now.
                  </span>
                )}
              </div>
              <span className="pill" style={{ border: "none" }}>
                {formatPriceLabel(membershipProduct.priceUsd)}
              </span>
            </div>
          </div>

          <div className="section-heading">
            <h2 style={{ margin: 0 }}>QUESTS available for checkout</h2>
          </div>
          <div className="ggcon-ticket-grid league-ticket-grid">
            {games.map((game) => {
              const selectedQuantity = selectedGameQuantities[game.id] ?? 0;
              const openSeats = Math.max(game.seatCapacity - game.participantCount, 0);
              const eligibleCharacters = playerCharacters.filter(
                (character) => character.tier === game.tier,
              );
              const guestEmails = (guestEmailsByGame[game.id] ?? []).slice(
                0,
                Math.max(selectedQuantity - 1, 0),
              );

              return (
                <div className="ggcon-ticket-option" key={game.id}>
                  <div className="stack" style={{ gap: "0.35rem" }}>
                    <strong>{game.title}</strong>
                    <span className="muted ggcon-meta-note">{game.dmName}</span>
                    <span className="muted ggcon-meta-note">{game.adventureCode}</span>
                    <span className="muted ggcon-meta-note">
                      <LocalizedEventTime isoString={game.datePlayed} /> · {formatTier(game.tier)}
                    </span>
                    <span className="muted ggcon-meta-note">Open seats: {openSeats}</span>
                    {game.isGrimTidings ? (
                      <span className="muted ggcon-meta-note">
                        Grim Tidings game · {game.grimTidingCost} Tiding{game.grimTidingCost === 1 ? "" : "s"} · single-seat checkout only
                      </span>
                    ) : null}
                    <label className="stack ggcon-ticket-quantity" style={{ gap: "0.35rem" }}>
                      <span className="muted">{game.isGrimTidings ? "Seat" : "Tickets"}</span>
                      <select
                        value={selectedQuantity}
                        onChange={(event) =>
                          updateSelectedQuantity(game.id, Number(event.target.value))
                        }
                      >
                        {game.isGrimTidings ? (
                          <>
                            <option value={0}>No seat</option>
                            <option value={1}>1 seat</option>
                          </>
                        ) : (
                          Array.from({ length: openSeats + 1 }, (_, index) => (
                            <option key={index} value={index}>
                              {index === 0 ? "No tickets" : `${index} ticket${index === 1 ? "" : "s"}`}
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                    <label className="stack ggcon-ticket-quantity" style={{ gap: "0.35rem" }}>
                      <span className="muted">Your character</span>
                      <select
                        disabled={!isPlayerSignedIn}
                        value={selectedCharacterByGame[game.id] ?? ""}
                        onChange={(event) =>
                          setSelectedCharacterByGame((current) => ({
                            ...current,
                            [game.id]: event.target.value,
                          }))
                        }
                      >
                        <option value="">
                          {!isPlayerSignedIn
                            ? "Sign in as a player"
                            : "Choose a character or TBD"}
                        </option>
                        <option value={TBD_CHARACTER_VALUE}>{TBD_CHARACTER_OPTION_LABEL}</option>
                        {eligibleCharacters.map((character) => (
                          <option key={character.id} value={character.id}>
                            {character.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {selectedQuantity > 1 && !game.isGrimTidings ? (
                      <div className="stack league-cart-guest-email-group" style={{ gap: "0.5rem" }}>
                        <span className="muted ggcon-meta-note">
                          OPTIONAL. Enter the email for each additional player ticket.
                        </span>
                        {guestEmails.map((email, index) => (
                          <label
                            className="stack league-cart-guest-email-field"
                            key={`${game.id}-guest-${index}`}
                            style={{ gap: "0.35rem" }}
                          >
                            <span className="muted">Additional ticket {index + 2} email</span>
                            <input
                              onChange={(event) =>
                                updateGuestEmail(game.id, index, event.target.value)
                              }
                              placeholder="player@example.com"
                              type="email"
                              value={email}
                            />
                          </label>
                        ))}
                      </div>
                    ) : null}
                    {game.hasTicketAccessCode && !game.isGrimTidings ? (
                      <div className="stack league-cart-guest-email-group" style={{ gap: "0.5rem" }}>
                        <span className="muted ggcon-meta-note">
                          Have a DM access code? Redeem one player seat here without buying a
                          ticket.
                        </span>
                        <label
                          className="stack league-cart-guest-email-field"
                          style={{ gap: "0.35rem" }}
                        >
                          <span className="muted">Access code</span>
                          <input
                            autoComplete="off"
                            onChange={(event) =>
                              setAccessCodesByGame((current) => ({
                                ...current,
                                [game.id]: event.target.value,
                              }))
                            }
                            placeholder="Enter game access code"
                            type="text"
                            value={accessCodesByGame[game.id] ?? ""}
                          />
                        </label>
                        <div className="inline-actions" style={{ flexWrap: "wrap" }}>
                          <button
                            className="button secondary"
                            disabled={redeemingGameId === game.id || !isPlayerSignedIn}
                            onClick={() => {
                              void redeemAccessCode(game);
                            }}
                            type="button"
                          >
                            {redeemingGameId === game.id ? "Redeeming..." : "Redeem access code"}
                          </button>
                        </div>
                        {accessCodeMessagesByGame[game.id] ? (
                          <p className="muted ggcon-meta-note" style={{ margin: 0 }}>
                            {accessCodeMessagesByGame[game.id]}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <span className="pill">
                    {game.isGrimTidings
                      ? `${game.grimTidingCost} Tiding${game.grimTidingCost === 1 ? "" : "s"}`
                      : game.ticketPrice}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
