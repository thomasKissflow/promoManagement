import type { Id, RoleKey } from "./common";
import type { ContactRole } from "./config";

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
  /** Inactive or left people are ignored by approver resolution (design v2 §3.3). Default active. */
  status?: "active" | "inactive" | "left";
  /** External contacts: who notifications by contact role reach. */
  contactRole?: ContactRole | null;
  /** The Kissflow user behind this person; null in the one-account demo, where identity maps every cast member (D30). */
  kissflowUserId?: string | null;
}
