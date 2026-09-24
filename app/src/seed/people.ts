// The cast (STORYLINE.md, D13) plus a few extra field reps, approvers and partner contacts.
import type { Person, RoleKey } from "@/domain/types";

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
  ["ps-leena", "Leena Varghese", "admin", "Platform Admin", "distributor", null]
];

export const people: Person[] = ROWS.map(([id, name, role, title, orgKind, orgId, level]) => ({ id, name, role, title, orgKind, orgId, approverLevel: level ?? 0 }));
