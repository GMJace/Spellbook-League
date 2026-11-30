"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { findQuestingNight, questingNightDetailsHref, QUESTING_SEATS } from "@/lib/questing-nights";
import { joinQuestingNight, leaveQuestingNight } from "@/lib/questing-nights-server";
import { acceptCompletedQuestingNight } from "@/lib/questing-night-rewards";

export async function updateNightSignup(form: FormData) {
  const user = await requireRole("PLAYER");
  const night = String(form.get("night") ?? "");
  const date = String(form.get("date") ?? "");
  if (!findQuestingNight(night)) throw new Error("Unknown questing night.");
  let message: string;
  try {
    if (form.get("intent") === "leave") {
      await leaveQuestingNight(night, date, user.id);
      message = "Your signup has been removed. The next waitlisted player takes any available seat.";
    } else {
      const queue = await joinQuestingNight(night, date, user.id);
      const position = queue.findIndex((signup) => signup.userId === user.id);
      message = position < QUESTING_SEATS ? "You're signed up! Your seat is confirmed." : `You're on the waitlist at position ${position - QUESTING_SEATS + 1}.`;
    }
  } catch (error) {
    message = error instanceof Error ? error.message : "Unable to update signup. Please try again.";
  }
  revalidatePath(`/questing-nights/${night}`);
  const detailsHref = questingNightDetailsHref(night, date);
  revalidatePath(detailsHref);
  revalidatePath("/admin/questing-nights");
  if (form.get("returnTo") === "details" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    redirect(`${detailsHref}?message=${encodeURIComponent(message)}`);
  }
  redirect(`/questing-nights/${night}?message=${encodeURIComponent(message)}#${date}`);
}

export async function acceptNightQuest(form: FormData) {
  const user = await requireRole("PLAYER");
  const night = String(form.get("night") ?? "");
  const date = String(form.get("date") ?? "");
  const characterId = String(form.get("characterId") ?? "");
  if (!findQuestingNight(night) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Choose a valid questing night.");
  let accepted: Awaited<ReturnType<typeof acceptCompletedQuestingNight>>;
  try {
    accepted = await acceptCompletedQuestingNight(night, date, user.id, characterId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to accept this quest. Please try again.";
    redirect(`${questingNightDetailsHref(night, date)}?message=${encodeURIComponent(message)}`);
  }
  revalidatePath(`/questing-nights/${night}`);
  revalidatePath(questingNightDetailsHref(night, date));
  revalidatePath(`/player/characters/${accepted.characterId}`);
  revalidatePath("/player");
  revalidatePath("/dm");
  redirect(`/player/characters/${accepted.characterId}?reviewed=1`);
}
