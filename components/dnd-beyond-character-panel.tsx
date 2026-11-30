"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatZonedDate } from "@/lib/alberta-time";
import { SearchIcon } from "@/components/search-icon";
import type { DndBeyondCharacterImport } from "@/lib/dnd-beyond-character-import";

export function DndBeyondCharacterPanel({ characterId, link, canEditLink, data, syncedAt, savedError }: {
  characterId: string; link: string; canEditLink: boolean; data: string | null; syncedAt: string | null; savedError: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [queryDraft, setQueryDraft] = useState("");
  const [linkInput, setLinkInput] = useState(link);
  useEffect(() => { setLinkInput(link); }, [link]);
  const [localSyncedAt, setLocalSyncedAt] = useState(syncedAt);
  useEffect(() => { setLocalSyncedAt(syncedAt ? formatZonedDate(new Date(syncedAt), { dateStyle: "medium", timeStyle: "short" }) : null); }, [syncedAt]);
  const imported = useMemo(() => {
    try { return data ? JSON.parse(data) as DndBeyondCharacterImport : null; } catch { return null; }
  }, [data]);
  const refresh = useCallback(async (manual = false) => {
    if (!link) return;
    setBusy(true);
    setMessage("Checking D&D Beyond…");
    try {
      const response = await fetch(`/api/characters/${encodeURIComponent(characterId)}/dndbeyond-sync`, {
        method: "POST", headers: manual ? { "x-spellbook-manual-refresh": "1" } : undefined,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not refresh this character.");
      setMessage(result.status === "synced" ? "Character and inventory refreshed." : result.status === "recent" ? "A refresh was requested recently. Please allow 30 seconds between checks." : result.status === "changed" ? "The character was edited during refresh. Your edit was kept; try again shortly." : result.error || "Save a D&D Beyond character link to enable syncing.");
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Refresh failed. Saved information is still available."); }
    finally { setBusy(false); }
  }, [characterId, router]);
  useEffect(() => { void refresh(); }, [refresh]);
  const saveLink = useCallback(async () => {
    setBusy(true);
    setMessage("Saving character link…");
    try {
      const response = await fetch(`/api/characters/${encodeURIComponent(characterId)}/dndbeyond-link`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link: linkInput }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save the character link.");
      setMessage(result.link ? "Character link saved. Refreshing character information…" : "Character link removed.");
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save the character link."); }
    finally { setBusy(false); }
  }, [characterId, linkInput, router]);
  const items = imported?.inventory?.filter(item => `${item.name} ${item.originalName} ${item.type} ${item.container}`.toLowerCase().includes(query.toLowerCase())) ?? [];
  const currencyEntries = imported
    ? [
        ["CP", imported.currencies.cp ?? 0],
        ["SP", imported.currencies.sp ?? 0],
        ["EP", imported.currencies.ep ?? 0],
        ["GP", imported.currencies.gp ?? 0],
        ["PP", imported.currencies.pp ?? 0],
      ] as const
    : [];
  return (
    <section className="list-card stack" aria-labelledby="dnd-beyond-heading">
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
        <div>
          <h2 id="dnd-beyond-heading" style={{ margin: 0 }}>DnDBeyond Sync</h2>
          <p className="muted" style={{ margin: ".4rem 0 0" }}>Refreshes when this log opens. Last synced: {localSyncedAt || "Not yet synced"}.</p>
        </div>
        <button type="button" className="button-secondary" disabled={busy || !link} onClick={() => void refresh(true)}>{busy ? "Refreshing…" : "Refresh now"}</button>
      </div>
      {canEditLink ? <div className="dnd-beyond-link-editor">
        <label htmlFor="dnd-beyond-link">D&amp;D Beyond character sheet link</label>
        <div className="dnd-beyond-link-controls">
          <input id="dnd-beyond-link" type="url" value={linkInput} onChange={event => setLinkInput(event.target.value)} placeholder="https://www.dndbeyond.com/characters/…" />
          <button type="button" className="button-secondary" disabled={busy || linkInput.trim() === link.trim()} onClick={() => void saveLink()}>Save link</button>
        </div>
      </div> : null}
      <p role="status" style={{ margin: 0 }}>{message || savedError}</p>
      {savedError ? <p className="muted">Last refresh error: {savedError}</p> : null}
      {imported?.warnings.map(warning => <p key={warning} className="muted" style={{ margin: 0 }}>{warning}</p>)}
      {imported ? <>
        <div className="dnd-beyond-currency-grid" aria-label="D&D Beyond currency">
          {currencyEntries.map(([unit, amount]) => (
            <div className="dnd-beyond-currency-card" key={unit}>
              <span>{unit}</span>
              <strong>{amount.toLocaleString("en-US")}</strong>
            </div>
          ))}
        </div>
        <div className="dnd-beyond-inventory-divider" aria-hidden="true" />
        <h3 style={{ margin: 0 }}>DnDBeyond Inventory</h3>
        <div className="stack" style={{ gap: "0.35rem" }}>
          <label htmlFor="dnd-beyond-inventory-search">Find an inventory item</label>
          <form className="search-row" onSubmit={event => { event.preventDefault(); setQuery(queryDraft); }}>
            <input id="dnd-beyond-inventory-search" type="search" value={queryDraft} onChange={event => setQueryDraft(event.target.value)} placeholder="Item, type, or container" />
            <button className="button secondary search-icon-button" type="submit" aria-label="Search inventory">
              <SearchIcon />
            </button>
          </form>
        </div>
        <p style={{ margin: 0 }}>{items.length} of {imported.inventory.length} inventory entries</p>
        <div style={{ overflowX: "auto", maxHeight: "36rem" }}>
          <table style={{ width: "100%", textAlign: "left" }}>
            <caption className="muted">All items currently in the linked D&amp;D Beyond inventory</caption>
            <thead><tr>{["Item", "Quantity", "Type / rarity", "Container", "Status"].map(label => <th key={label} scope="col" style={{ padding: ".6rem" }}>{label}</th>)}</tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
              <td style={{ padding: ".6rem", minWidth: "15rem" }}>
                <strong>{item.name}</strong>{item.name !== item.originalName ? <div className="muted">{item.originalName}</div> : null}
                {item.notes ? <p style={{ margin: ".3rem 0" }}>{item.notes}</p> : null}
                {item.description ? <details><summary className="muted">Item details</summary><p>{item.description}</p>{item.weight != null ? <p>Weight per item: {item.weight} lb.</p> : null}</details> : null}
              </td>
              <td style={{ padding: ".6rem" }}>{item.quantity}</td>
              <td style={{ padding: ".6rem" }}>{[item.type, item.rarity].filter(Boolean).join(" · ")}</td>
              <td style={{ padding: ".6rem" }}>{item.container}</td>
              <td style={{ padding: ".6rem" }}>{[item.equipped && "Equipped", item.attuned && "Attuned", item.custom && "Custom", item.consumable && "Consumable"].filter(Boolean).join(" · ") || "—"}</td>
            </tr>)}</tbody>
          </table>
          {!items.length ? <p>{query ? "No matching items." : "No inventory items on this character."}</p> : null}
        </div>
        {imported.spells.length ? <>
          <div className="dnd-beyond-inventory-divider" aria-hidden="true" />
          <details>
            <summary className="dnd-beyond-spells-heading">Spells ({imported.spells.length})</summary>
            <ul>{imported.spells.map(spell => <li key={spell.name}>{spell.name} — {spell.level === 0 ? "Cantrip" : `Level ${spell.level ?? "unknown"}`}</li>)}</ul>
          </details>
        </> : null}
      </> : <>
        <p className="muted">Inventory will appear after the first successful refresh. The linked character must be Public on D&amp;D Beyond.</p>
      </>}
    </section>
  );
}
