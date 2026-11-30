"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, questingNightStart } from "@/lib/questing-nights";
import { editQuestingNight, joinQuestingNight } from "@/lib/questing-nights-server";

export async function manageQuestingNight(form: FormData) {
  await requireAdminUser();
  const night = String(form.get("night") ?? "");
  const date = String(form.get("date") ?? "");
  let message = "Session updated.";
  try {
    questingNightStart(night, date);
    const intent = String(form.get("intent"));
    if (intent === "save") {
      const values = z.object({
        questTitle: z.string().trim().min(1).max(200),
        dmId: z.string().nullable(),
        tier: z.enum(["TIER_1", "TIER_2", "TIER_3", "TIER_4"]).nullable(),
        status: z.enum(["SCHEDULED", "CANCELLED", "COMPLETED"]),
      }).safeParse({ questTitle: form.get("questTitle"), dmId: form.get("dmId") || null, tier: form.get("tier") || null, status: form.get("status") });
      if (!values.success) throw new Error("Check the quest title, DM, tier, and status.");
      await editQuestingNight({ night, date, ...values.data });
    } else if (intent === "add") {
      await joinQuestingNight(night, date, String(form.get("userId") ?? ""), true);
      message = "Player added. The first six signups have seats; additional players join the waitlist.";
    } else if (intent === "remove") {
      const session = await prisma.questingNightSession.findUnique({ where: { night_date: { night, date } } });
      if (session) await prisma.questingNightSignup.deleteMany({ where: { sessionId: session.id, userId: String(form.get("userId") ?? "") } });
      message = "Player removed. Any open seat goes to the next waitlisted player.";
    } else throw new Error("Unknown attendance action.");
  } catch (error) {
    message = error instanceof Error ? error.message : "Unable to update this session. Please try again.";
  }
  if (findQuestingNight(night)) revalidatePath(`/questing-nights/${night}`);
  revalidatePath("/admin/questing-nights");
  revalidatePath("/");
  const query = new URLSearchParams({ message });
  if (findQuestingNight(night) && /^\d{4}-\d{2}-\d{2}$/.test(date)) { query.set("night", night); query.set("date", date); }
  redirect(`/admin/questing-nights?${query}`);
}
