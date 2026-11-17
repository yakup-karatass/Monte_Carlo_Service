// MOCK ScenarioStore for UI development: in memory only, lost on reload.
// The real IndexedDB store lives in app/src/store/ (database agent).

import type { RunRequest, SavedScenario, ScenarioStore } from "../../contracts/types";

export function createMockStore(): ScenarioStore {
  const items = new Map<string, SavedScenario>();
  let counter = 0;
  return {
    async available() {
      return false; // memory only: the UI says scenarios last until the tab closes
    },
    async save(name: string, request: RunRequest, lastFingerprint?: string) {
      counter++;
      const s: SavedScenario = {
        id: `mock-${Date.now().toString(36)}-${counter}`,
        name,
        savedAt: new Date().toISOString(),
        request: structuredClone(request),
        lastFingerprint,
      };
      items.set(s.id, s);
      return s;
    },
    async list() {
      return [...items.values()].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    },
    async get(id: string) {
      return items.get(id);
    },
    async remove(id: string) {
      items.delete(id);
    },
  };
}
