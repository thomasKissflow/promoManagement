// The seed's integrity check (every reference resolves, every id is unique…), offered to screens through the services
// layer so they never import the seed. Admin · Data re-runs it on whatever is loaded now, demo or Kissflow.
import type { World } from "@/domain/types";
import { integrityErrors } from "@/seed/integrity";
import type { ReadableKey } from "./collections";

/** integrityErrors() on the readable collections; AI conversations and settings (browser-local, never screen data) count as empty. */
export function worldIntegrity(w: Pick<World, ReadableKey>): string[] {
  return integrityErrors({ ...w, aiConversations: [], aiSettings: [] });
}
