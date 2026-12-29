import type { SavedCamera } from "../../discovery/useMapCamera";
import { mapFilters, mapParties, type MapFilter } from "./program";

// The sharing selection belongs to this history entry, not to all tabs that
// share the same saved parties. Keep the map and router snapshots intact.
type PlanReturn = { excluded: string[]; open: boolean };

export function readPlanReturn(): PlanReturn | undefined {
  const plan = window.history.state?.tairetGuidePlan;
  if (Array.isArray(plan?.excluded)) return plan;
}

export function savePlanReturn(excluded: string[], open: boolean) {
  if (!open && !excluded.length && !readPlanReturn()) return;
  try {
    const state = { ...window.history.state };
    if (open || excluded.length) state.tairetGuidePlan = { excluded, open };
    else delete state.tairetGuidePlan;
    window.history.replaceState(state, "");
  } catch {
    // Do not block navigation when the browser restricts history updates.
  }
}

type GuideReturn = {
  filter: MapFilter;
  selectedId: string;
  camera: SavedCamera;
  expanded: boolean;
};

// Attach the snapshot to this guide entry only. Preserve the router's key, index and state.
export function saveGuideReturn(snapshot: GuideReturn | null, history: Pick<History, "state" | "replaceState"> = window.history) {
  try {
    const state = { ...history.state };
    if (snapshot) state.tairetGuideMap = snapshot;
    else delete state.tairetGuideMap;
    history.replaceState(state, "");
  } catch {
    // A browser that disallows history updates should still open the event.
  }
}

export function readGuideReturn(state: { tairetGuideMap?: GuideReturn } | null, query: string, date = "") {
  const snapshot = state?.tairetGuideMap;
  if (!snapshot || !mapFilters.includes(snapshot.filter)) return;
  const events = mapParties(query, snapshot.filter, date);
  if (!events.some(event => event.id === snapshot.selectedId)) return;
  const { camera } = snapshot;
  const view = camera?.view;
  const validView = view && [view.x, view.y, view.scale].every(Number.isFinite) && view.scale > 0
    && camera.group === events.map(event => event.id).join();
  return {
    filter: snapshot.filter,
    selectedId: snapshot.selectedId,
    camera: validView ? camera : null,
    expanded: snapshot.expanded === true,
  };
}
