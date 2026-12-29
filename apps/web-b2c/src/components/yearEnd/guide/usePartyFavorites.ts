import { useEffect, useState } from "react";
import { toast } from "../../../hooks/use-toast";
import { measureParty } from "../../prelaunch/analyticsRuntime";
import { FAVORITES_KEY, MAX_FAVORITES, validFavorites } from "./partyPlan";
import { listedParties } from "./program";

const listed = new Set(listedParties.map(p => p.id));
// Keep only this tab's unsaved changes across route unmounts. A storage event
// must still bring in any unrelated changes made in another tab.
const pending = new Map<string, boolean>();
let lastRead: string[] = [];

function readFavorites() {
  let readable = true;
  try {
    lastRead = validFavorites(localStorage.getItem(FAVORITES_KEY));
  } catch {
    readable = false;
  }
  const ids = new Set(lastRead);
  for (const [id, keep] of pending) {
    if (keep) ids.add(id);
    else ids.delete(id);
  }
  return { ids, readable, saved: [...ids].filter(id => listed.has(id)), temporary: pending.size > 0 };
}

export function usePartyFavorites(onLimit: () => void) {
  const [{ saved, temporary }, setState] = useState(readFavorites);
  useEffect(() => {
    const sync = () => setState(readFavorites());
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key === FAVORITES_KEY) sync();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", sync);
    sync();
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

  function toggleFavorite(id: string) {
    const keep = !saved.includes(id);
    function update() {
      const latest = readFavorites();
      if (latest.ids.has(id) === keep) return setState(latest);
      if (keep && latest.saved.length >= MAX_FAVORITES) {
        setState(latest);
        return onLimit();
      }
      if (keep) latest.ids.add(id);
      else latest.ids.delete(id);
      pending.set(id, keep);
      if (latest.readable) {
        const next = [...latest.ids];
        try {
          localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
          lastRead = next;
          pending.clear();
        } catch {
          // Quota or privacy restrictions. Keep the change for this visit.
        }
      }
      setState(readFavorites());
      if (pending.size) toast({ title: "Tus cambios en Mis fiestas se guardarán solo durante esta visita." });
      const party = keep && !pending.size && listedParties.find(p => p.id === id);
      if (party) measureParty("party_save", party.slug);
    }
    // Serialize simultaneous clicks where supported. Always re-read inside
    // the lock instead of overwriting storage from a stale React snapshot.
    try {
      if (navigator.locks) return void navigator.locks.request(FAVORITES_KEY, update).catch(update);
    } catch {
      // Some private contexts also block access to the lock manager.
    }
    update();
  }

  return { saved, temporary, toggleFavorite };
}
