import { createNotification } from "@/lib/notifications";
import { getProDmRosterEntry } from "@/lib/pro-dm-roster";
import { prisma } from "@/lib/prisma";

export async function sendDmHireRequest(dmId: string, rawHandle: string) {
  const discordHandle = rawHandle.trim();
  if (!discordHandle || discordHandle.length > 100 || /[\r\n\x00-\x1f\x7f]/.test(discordHandle)) {
    return { success: false, message: "Enter a Discord handle of up to 100 characters." };
  }
  const profile = await getProDmRosterEntry(dmId);
  const dm = profile?.isListed ? await prisma.user.findFirst({
    where: { id: dmId, roles: { some: { role: "DM" } } },
    select: { id: true, name: true },
  }) : null;
  if (!dm) return { success: false, message: "This DM is no longer available for hiring. Please choose a DM from the roster." };

  await createNotification(prisma, {
    userId: dm.id,
    type: "PRO_DM_ROSTER",
    title: "New DM hire request",
    body: "Someone would like to hire you. Contact them on Discord using the handle they provided.",
    details: [{ label: "Discord handle", value: discordHandle }],
  });
  return { success: true, message: `Your request has been sent to ${dm.name}. They can contact you on Discord.` };
}
