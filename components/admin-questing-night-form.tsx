"use client";

import { useEffect, useRef, useState } from "react";
import { manageQuestingNight } from "@/app/admin/questing-nights/actions";
import type { AdventureCatalogAutofillPayload } from "@/lib/adventure-catalog";
import { parseStoredGameSummary } from "@/lib/game-summary";
import { formatTier, type Tier } from "@/lib/utils";
import { STORY_REWARD_DESCRIPTION } from "@/lib/story-rewards";

type Fields = {
  questTitle: string; adventureCode: string; dmId: string; tier: string; status: string;
  artworkMode: string; adventureImagePath: string; gameSummary: string; themes: string;
  contentAdvisories: string; duration: string; source: string;
};
type Match = { id: string; title: string; adventureCode: string; tier: Tier };

export function AdminQuestingNightForm({ night, date, initialValues, dms, currentArtwork, catalogArtwork: initialCatalogArtwork, bannerImage }: {
  night: string; date: string; initialValues: Fields & { generateLootChestCodes?: boolean }; dms: Array<{ id: string; name: string }>;
  currentArtwork: string; catalogArtwork: string; bannerImage: string;
}) {
  const [values, setValues] = useState(initialValues);
  const [generateLootChestCodes, setGenerateLootChestCodes] = useState(initialValues.generateLootChestCodes ?? false);
  const [query, setQuery] = useState<string | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [catalogArtwork, setCatalogArtwork] = useState(initialCatalogArtwork);
  const requestRef = useRef<AbortController | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const setField = (field: keyof Fields, value: string) => setValues((previous) => ({ ...previous, [field]: value }));
  const artwork = values.artworkMode === "banner" ? bannerImage : values.artworkMode === "catalog" ? catalogArtwork : values.adventureImagePath || currentArtwork;

  async function loadModule(id: string, controller: AbortController) {
    const response = await fetch(`/api/adventure-catalog/lookup?catalogId=${encodeURIComponent(id)}`, { signal: controller.signal });
    if (!response.ok) throw new Error("Unable to load this module. Please try again.");
    const { match } = await response.json() as { match: AdventureCatalogAutofillPayload | null };
    if (controller.signal.aborted) return;
    if (!match) throw new Error("This module is no longer available. Try another match.");
    const summary = parseStoredGameSummary(match.gameSummary);
    if (uploadRef.current) uploadRef.current.value = "";
    setValues((previous) => ({
      ...previous, questTitle: match.title, adventureCode: match.adventureCode, tier: match.tier,
      gameSummary: summary.gameSummary, themes: summary.themes.join("\n"), contentAdvisories: summary.contentAdvisories.join("\n"),
      duration: match.duration, source: match.source,
      artworkMode: match.adventureImagePath ? "custom" : "banner", adventureImagePath: match.adventureImagePath || "",
    }));
    setCatalogArtwork(match.adventureImagePath || bannerImage);
    setMatches([]);
    setQuery(null);
    setMessage(`Loaded available details for ${match.adventureCode}. You can edit them before saving.`);
  }

  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => {
    if (query === null) return;
    if (query.trim().length < 4) { setMatches([]); setMessage(""); setLoading(false); return; }
    const controller = new AbortController();
    requestRef.current?.abort();
    requestRef.current = controller;
    setMatches([]);
    setLoading(true);
    setMessage("Checking the module catalog…");
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/adventure-catalog/search?q=${encodeURIComponent(query)}&includeExact=1`, { signal: controller.signal });
        if (!response.ok) throw new Error("Unable to search the catalog. Please try again.");
        const data = await response.json() as { matches: Match[]; exactMatches?: Match[] };
        if (controller.signal.aborted) return;
        if (data.exactMatches?.length === 1) await loadModule(data.exactMatches[0].id, controller);
        else {
          const candidates = [...new Map([...(data.exactMatches ?? []), ...data.matches].map((match) => [match.id, match])).values()];
          setMatches(candidates);
          setCatalogArtwork(bannerImage);
          setMessage(candidates.length ? "Select a catalog match to fill in its details." : "No matching module found. You can enter the details yourself.");
        }
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Unable to search the catalog.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, bannerImage]);

  async function chooseModule(id: string) {
    setQuery(null);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    try { await loadModule(id, controller); }
    catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Unable to load the module."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }

  return (
    <form action={manageQuestingNight} className="stack">
      <input type="hidden" name="night" value={night} /><input type="hidden" name="date" value={date} />
      <label>Quest title<input name="questTitle" value={values.questTitle} maxLength={200} required autoComplete="off" onChange={(event) => { requestRef.current?.abort(); setField("questTitle", event.target.value); setQuery(event.target.value); }} /></label>
      {message ? <p role="status" style={{ margin: 0 }}>{message}</p> : null}
      {matches.length ? <div className="stack" aria-label="Matching modules">{matches.map((match) => <button key={match.id} type="button" className="button button-secondary" onClick={() => void chooseModule(match.id)}>{match.adventureCode} — {match.title} · {formatTier(match.tier)}</button>)}</div> : null}
      <label>Adventure code<input name="adventureCode" value={values.adventureCode} maxLength={80} autoComplete="off" onChange={(event) => { requestRef.current?.abort(); setField("adventureCode", event.target.value); setQuery(event.target.value); }} /></label>
      <p className="muted" style={{ margin: 0 }}>Type at least 4 characters of a quest title or adventure code to see matching modules. Select a match to fill in its available details. An exact, unique title fills them in automatically.</p>
      <label>DM<select name="dmId" value={values.dmId} onChange={(event) => setField("dmId", event.target.value)}><option value="">To be announced</option>{dms.map((dm) => <option key={dm.id} value={dm.id}>{dm.name}</option>)}</select></label>
      <label>Tier<select name="tier" value={values.tier} onChange={(event) => setField("tier", event.target.value)}><option value="">To be announced</option>{(["TIER_1", "TIER_2", "TIER_3", "TIER_4"] as const).map((tier) => <option key={tier} value={tier}>{formatTier(tier)}</option>)}</select></label>
      <label>Status<select name="status" value={values.status} onChange={(event) => setField("status", event.target.value)}><option value="SCHEDULED">Scheduled</option><option value="CANCELLED">Cancelled</option><option value="COMPLETED">Completed</option></select></label>
      <div className="stack">
        <h3 style={{ margin: 0 }}>Story Reward Selections</h3>
        <label className="checkbox-row">
          <input name="generateLootChestCodes" type="checkbox" checked={generateLootChestCodes} onChange={(event) => setGenerateLootChestCodes(event.target.checked)} />
          Generate Loot Chest Code for players when complete.
        </label>
        <p className="muted" style={{ margin: 0 }}>{STORY_REWARD_DESCRIPTION}</p>
      </div>
      <label>Artwork<select name="artworkMode" value={values.artworkMode} onChange={(event) => setField("artworkMode", event.target.value)}><option value="catalog">Use matching catalog artwork</option><option value="banner">Use the Questing Night banner</option><option value="custom">Use custom artwork</option></select></label>
      <input type="hidden" name="adventureImagePath" value={values.adventureImagePath} />
      <label>Custom image URL or site path<input value={values.adventureImagePath.startsWith("data:") ? "" : values.adventureImagePath} placeholder="https://… or /image.png" onChange={(event) => { setField("adventureImagePath", event.target.value); if (uploadRef.current) uploadRef.current.value = ""; }} /></label>
      <label>Upload artwork<input ref={uploadRef} name="artworkUpload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => { if (event.target.files?.length) setField("artworkMode", "custom"); }} /></label>
      <p className="muted" style={{ margin: 0 }}>Upload an image up to 5 MB, or choose custom artwork to use an image URL. All populated details remain editable.</p>
      <img src={artwork} alt="Current quest artwork" style={{ maxWidth: "18rem", width: "100%", height: "auto", background: "transparent" }} />
      <label>Game summary<textarea name="gameSummary" value={values.gameSummary} maxLength={15000} rows={6} onChange={(event) => setField("gameSummary", event.target.value)} /></label>
      <label>Themes (one per line)<textarea name="themes" value={values.themes} maxLength={5000} rows={3} onChange={(event) => setField("themes", event.target.value)} /></label>
      <label>Content advisories (one per line)<textarea name="contentAdvisories" value={values.contentAdvisories} maxLength={5000} rows={3} onChange={(event) => setField("contentAdvisories", event.target.value)} /></label>
      <label>Duration<input name="duration" value={values.duration} maxLength={200} placeholder="4 hours" onChange={(event) => setField("duration", event.target.value)} /></label>
      <label>Source (web link)<input name="source" value={values.source} maxLength={2000} onChange={(event) => setField("source", event.target.value)} /></label>
      <div><button className="button" name="intent" value="save" disabled={loading}>Save session</button></div>
    </form>
  );
}
