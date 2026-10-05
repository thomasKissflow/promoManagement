// The cast (STORYLINE.md, D13) plus a few extra field reps, approvers and partner contacts.
// The rebase directory (design v2 §3.3) adds the distributor's level approvers below: fictional people, approver role
// with authority level 0, so the legacy Head of Sales / General Manager lookups keep finding Nadia and Tariq.
import type { ContactRole, Person, RoleKey } from "@/domain/types";

type Row = [id: string, name: string, role: RoleKey, title: string, orgKind: Person["orgKind"], orgId: string | null, level?: 0 | 1 | 2];
const ROWS: Row[] = [
  ["ps-hessa", "Hessa Al Suwaidi", "executive", "Chief Financial Officer", "distributor", null],
  ["ps-mariam", "Mariam Saleh", "claims", "Trade Finance Analyst", "distributor", null],
  ["ps-sara", "Sara Pinto", "claims", "Claims Analyst", "distributor", null],
  ["ps-rania", "Rania Aziz", "trade", "Trade Marketing Manager", "distributor", null],
  ["ps-omar", "Omar Haddad", "trade", "Key Account Manager", "distributor", null],
  ["ps-arjun", "Arjun Menon", "finance", "Commercial Finance Controller", "distributor", null],
  ["ps-tariq", "Tariq Al Mansoori", "approver", "General Manager", "distributor", null, 2],
  ["ps-nadia", "Nadia Khoury", "approver", "Head of Sales", "distributor", null, 1],
  ["ps-joel", "Joel Fernandes", "field", "Field Merchandiser", "distributor", null],
  ["ps-priya", "Priya Nair", "field", "Field Merchandiser", "distributor", null],
  ["ps-imran", "Imran Sheikh", "field", "Field Merchandiser", "distributor", null],
  ["ps-daniel", "Daniel Brooks", "principal", "Regional Trade Lead", "principal", "pr-halden"],
  ["ps-claire", "Claire Whitfield", "principal", "Trade Finance Manager", "principal", "pr-orchardline"],
  ["ps-lina", "Lina Farouk", "principal", "Customer Development Lead", "principal", "pr-verdalia"],
  ["ps-faisal", "Faisal Qureshi", "retail", "Claims Desk Lead", "retail", "rp-palmgate"],
  ["ps-ahmed", "Ahmed Rahimi", "retail", "Commercial Manager", "retail", "rp-dunefresh"],
  ["ps-vikram", "Vikram Das", "retail", "Accounts Payable Lead", "retail", "rp-souqline"],
  ["ps-leena", "Leena Varghese", "admin", "Platform Admin", "distributor", null],
  ["ps-farah", "Farah Mansour", "approver", "Key Account Lead", "distributor", null],
  ["ps-yousef", "Yousef Karim", "approver", "Key Account Lead", "distributor", null],
  ["ps-meera", "Meera Iyer", "approver", "Key Account Lead", "distributor", null],
  ["ps-khalid", "Khalid Nasser", "approver", "Sales Manager", "distributor", null],
  ["ps-grace", "Grace Mathew", "approver", "Sales Manager", "distributor", null],
  ["ps-salma", "Salma Rashed", "approver", "Sales Unit Head", "distributor", null],
  ["ps-hamad", "Hamad Al Ketbi", "approver", "Sales Unit Head", "distributor", null]
];

/** Who has left: their directory rows stay (never deleted) and resolution ignores them. */
const LEFT = new Set(["ps-hamad"]);
/** External contacts by contact role (notification rules address principal contacts this way). */
const CONTACT_ROLE: Record<string, ContactRole> = { "ps-daniel": "trade", "ps-claire": "finance", "ps-lina": "marketing", "ps-faisal": "claims", "ps-ahmed": "trade", "ps-vikram": "finance" };

export const people: Person[] = ROWS.map(([id, name, role, title, orgKind, orgId, level]) => ({
  id,
  name,
  role,
  title,
  orgKind,
  orgId,
  approverLevel: level ?? 0,
  status: LEFT.has(id) ? "left" : "active",
  ...(CONTACT_ROLE[id] === undefined ? {} : { contactRole: CONTACT_ROLE[id] })
}));
