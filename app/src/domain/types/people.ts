import type { Id, RoleKey } from "./common";

export interface Person {
  id: Id;
  name: string;
  role: RoleKey;
  title: string;
  orgKind: "distributor" | "principal" | "retail";
  /** Principal or retail partner id for external people; null for the distributor. */
  orgId: Id | null;
  /** Authority level for Approvers (1 Head of Sales, 2 General Manager). */
  approverLevel: 0 | 1 | 2;
}
