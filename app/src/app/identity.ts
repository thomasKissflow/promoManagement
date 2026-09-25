// Who is acting in each role on demo data (the storyline's cast), and whose records an external role may see.
// Phase 6 takes both from the Kissflow identity (2A carry-over); screens and the shell ask this module instead of
// hard-coding ids.
import type { Actor, Person, RoleKey } from "@/domain/types";
import type { SummaryScope } from "@/services/contracts";
import { ROLES } from "./roles";

export const ROLE_PERSON: Record<RoleKey, string> = {
  executive: "ps-hessa",
  claims: "ps-mariam",
  trade: "ps-rania",
  finance: "ps-arjun",
  approver: "ps-tariq",
  field: "ps-joel",
  principal: "ps-daniel",
  retail: "ps-faisal",
  admin: "ps-leena"
};

export const actorFor = (role: RoleKey): Actor => ({ kind: "human", personId: ROLE_PERSON[role] });

/** Matches no record: an external role whose person or organisation is unknown sees nothing, never everything. */
const NOTHING: SummaryScope = { principalId: "", partnerId: "" };

/** The session scope: an external role sees only its person's organisation; internal roles see every record ({}). */
export function scopeFor(role: RoleKey, people: readonly Person[]): SummaryScope {
  if (ROLES[role].side !== "external") return {};
  const person = people.find((p) => p.id === ROLE_PERSON[role]);
  if (person === undefined || person.orgId === null) return NOTHING;
  if (person.orgKind === "principal") return { principalId: person.orgId };
  if (person.orgKind === "retail") return { partnerId: person.orgId };
  return NOTHING;
}
