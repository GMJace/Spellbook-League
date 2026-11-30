"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { findQuestingNight, questingNightDetailsHref, questingNightStart } from "@/lib/questing-nights";
import { editQuestingNight, joinQuestingNight } from "@/lib/questing-nights-server";
import { convertImageFileToDataUrl } from "@/lib/image-data-url";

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
        generateLootChestCodes: z.boolean(),
        gameSummary: z.string().trim().max(15000).optional(),
        themes: z.string().trim().max(5000).optional(),
        contentAdvisories: z.string().trim().max(5000).optional(),
        adventureCode: z.string().trim().max(80).optional(),
        duration: z.string().trim().max(200).optional(),
        source: z.string().trim().max(2000).optional(),
      }).safeParse({
        questTitle: form.get("questTitle"), dmId: form.get("dmId") || null, tier: form.get("tier") || null, status: form.get("status"),
        generateLootChestCodes: form.get("generateLootChestCodes") === "on",
        ...Object.fromEntries(["gameSummary", "themes", "contentAdvisories", "adventureCode", "duration", "source"].filter((key) => form.has(key)).map((key) => [key, form.get(key)])),
      });
      if (!values.success) throw new Error("Check the quest details and field lengths.");
      let adventureImagePath: string | null | undefined;
      const upload = form.get("artworkUpload");
      const hasUpload = upload instanceof File && upload.size > 0;
      const artworkMode = form.get("artworkMode");
      if (artworkMode === "catalog") adventureImagePath = null;
      else if (artworkMode === "banner") adventureImagePath = "";
      else if (artworkMode === "custom") {
        let path = String(form.get("adventureImagePath") ?? "").trim();
        if (!path && !hasUpload) path = (await prisma.questingNightSession.findUnique({ where: { night_date: { night, date } }, select: { adventureImagePath: true } }))?.adventureImagePath ?? "";
        if (!hasUpload && (path.length > 7_000_000 || !/^(\/(?!\/)|https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(path))) throw new Error("Choose a valid image URL, site image path, or upload an image.");
        if (path) adventureImagePath = path;
      } else if (artworkMode != null) throw new Error("Choose a valid artwork option.");
      if (upload instanceof File && upload.size > 0) {
        if (upload.size > 5 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(upload.type)) throw new Error("Upload a PNG, JPEG, WebP, or GIF image up to 5 MB.");
        adventureImagePath = await convertImageFileToDataUrl(upload);
      }
      await editQuestingNight({ night, date, ...values.data, ...(adventureImagePath === undefined ? {} : { adventureImagePath }) });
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
  if (findQuestingNight(night) && /^\d{4}-\d{2}-\d{2}$/.test(date)) revalidatePath(questingNightDetailsHref(night, date));
  revalidatePath("/admin/questing-nights");
  revalidatePath("/");
  revalidatePath("/player");
  revalidatePath("/dm");
  const query = new URLSearchParams({ message });
  if (findQuestingNight(night) && /^\d{4}-\d{2}-\d{2}$/.test(date)) { query.set("night", night); query.set("date", date); }
  redirect(`/admin/questing-nights?${query}`);
}
