// Small helpers shared by the demo write modules.
import type { ActivityEntry, Actor, RecordRef, World } from "@/domain/types";
import { ServiceError } from "../contracts";

export function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new ServiceError("not_found", `${what} was not found.`);
  return value;
}

export function refuse(message: string): never {
  throw new ServiceError("invalid_state", message);
}

export function invalid(message: string): never {
  throw new ServiceError("invalid_input", message);
}

/** Next human number after the highest existing one with this prefix, e.g. nextNumber(ids, "PRM-2027-") → "PRM-2027-0008". */
export function nextNumber(ids: string[], prefix: string, width = 4): string {
  const max = ids.filter((id) => id.startsWith(prefix)).reduce((m, id) => Math.max(m, Number(id.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(width, "0")}`;
}

export const aed = (n: number) => `AED ${n.toLocaleString("en-US")}`;

/** Appends to the activity log (BR14). Every demo write calls this. */
export function log(w: World, at: string, actor: Actor, action: string, recordRef: RecordRef, summary: string, note: string | null = null): ActivityEntry {
  const entry: ActivityEntry = { id: nextNumber(w.activity.map((a) => a.id), "ACT-"), at, actor, action, recordRef, summary, note };
  w.activity.push(entry);
  return entry;
}

export const human = (personId: string): Actor => ({ kind: "human", personId });
export const copyOf = <T>(x: T): T => structuredClone(x);
