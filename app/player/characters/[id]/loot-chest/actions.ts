"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth";
import { redeemCharacterChest } from "@/lib/redeem-loot-chest";

function normalizeChestCode(value: FormDataEntryValue | null) {
  const compact = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^CHEST/, "");

  if (!compact) {
    return "";
  }

  return `CHEST-${compact.match(/.{1,4}/g)?.join("-") ?? compact}`;
}

function buildLootChestHref(characterId: string, params: Record<string, string>) {
  const searchParams = new URLSearchParams(params);
  return `/player/characters/${characterId}/loot-chest?${searchParams.toString()}`;
}

export async function redeemChestCode(characterId: string, formData: FormData) {
  const user = await requireRole("PLAYER");
  const code = normalizeChestCode(formData.get("code"));

  if (!code) {
    redirect(buildLootChestHref(characterId, { error: "missing-code" }));
  }

  const result = await redeemCharacterChest(user.id, characterId, code);
  if (result.status !== "redeemed") redirect(buildLootChestHref(characterId, { error: result.status, code }));

  revalidatePath(`/player/characters/${characterId}`);
  revalidatePath(`/player/characters/${characterId}/loot-chest`);
  revalidatePath("/");
  revalidatePath("/admin/magic-item-cards");

  redirect(buildLootChestHref(characterId, { redeemed: "1", code }));
}
