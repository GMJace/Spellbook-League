"use server";

import { revalidatePath } from "next/cache";
import { sendDmHireRequest } from "@/lib/hire-dm-requests";

export async function requestDmHire(_previous: { success: boolean; message: string }, formData: FormData) {
  const dmId = formData.get("dmId");
  const discordHandle = formData.get("discordHandle");
  if (typeof dmId !== "string" || !dmId || typeof discordHandle !== "string") {
    return { success: false, message: "Enter your Discord handle and choose a DM from the roster." };
  }
  const result = await sendDmHireRequest(dmId, discordHandle);
  if (result.success) revalidatePath("/dm");
  return result;
}
