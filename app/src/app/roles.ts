// The 9 personas and their navigation, straight from product/EXPERIENCE.md §4.
import type { LucideIcon } from "lucide-react";
import {
  Bot, Building2, Camera, CalendarRange, ChartColumn, ChartNoAxesCombined, CircleDollarSign, CircleUser, ClipboardCheck, Database,
  FileSignature, FileText, Gavel, HandCoins, Percent, History, Inbox, Kanban, Landmark, Layers, LayoutDashboard, ListChecks, Package, Plug, Plus, Receipt,
  Route, Scale, Settings, SlidersHorizontal, Stamp, Store, Tags, TriangleAlert, Wallet, Wrench
} from "lucide-react";
import type { RoleKey } from "@/domain/types";

/** The union lives in domain/types (the domain must not import app/); re-exported so existing imports keep working. */
export type { RoleKey };
export type Archetype = "command" | "queue" | "intake" | "analytics" | "operations" | "board" | "directory" | "master-detail" | "calendar" | "record";
export type Tier = "story" | "depth" | "extra";

export interface NavPage {
  slug: string;
  label: string;
  icon: LucideIcon;
  archetype: Archetype;
  tier: Tier;
}

export interface RoleMeta {
  key: RoleKey;
  label: string;
  person: string;
  title: string;
  org: string;
  side: "internal" | "external" | "setup";
  device: "desktop" | "phone";
  landing: string;
  nav: NavPage[];
}

const p = (slug: string, label: string, icon: LucideIcon, archetype: Archetype, tier: Tier): NavPage => ({ slug, label, icon, archetype, tier });
const DISTRIBUTOR = "Crescent Bay Distribution";

export const ROLES: Record<RoleKey, RoleMeta> = {
  executive: {
    key: "executive", label: "Executive", person: "Hessa Al Suwaidi", title: "Chief Financial Officer", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "cockpit",
    nav: [
      p("cockpit", "Cockpit", LayoutDashboard, "command", "story"),
      p("money-trail", "Money trail", Scale, "analytics", "depth"),
      p("performance", "Performance", ChartColumn, "analytics", "depth"),
      p("promotions", "Promotions", CalendarRange, "calendar", "extra"),
      p("agents", "Agents", Bot, "operations", "depth")
    ]
  },
  claims: {
    key: "claims", label: "Claims Analyst", person: "Mariam Saleh", title: "Trade Finance Analyst", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "desk",
    nav: [
      p("desk", "Desk", ListChecks, "queue", "story"),
      p("finance-review", "Finance review", ClipboardCheck, "queue", "story"),
      p("inbox", "Deductions", Inbox, "queue", "story"),
      p("disputes", "Disputes", Gavel, "board", "story"),
      p("claim-packs", "Claim packs", Package, "queue", "depth"),
      p("settlements", "Settlements", Receipt, "directory", "depth"),
      p("rebates", "Rebates", Percent, "queue", "depth")
    ]
  },
  trade: {
    key: "trade", label: "Trade Marketing", person: "Rania Aziz", title: "Trade Marketing Manager", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "workspace",
    nav: [
      p("workspace", "Workspace", LayoutDashboard, "operations", "story"),
      p("calendar", "Calendar", CalendarRange, "calendar", "story"),
      p("promotions", "Promotions", Kanban, "board", "depth"),
      p("new", "New promotion", Plus, "intake", "story"),
      p("execution", "Execution", Store, "operations", "story"),
      p("reviews", "Reviews", ChartNoAxesCombined, "analytics", "story"),
      p("accounts", "Accounts", Building2, "directory", "extra"),
      p("mechanics", "Mechanics", Tags, "directory", "extra")
    ]
  },
  finance: {
    key: "finance", label: "Commercial Finance", person: "Arjun Menon", title: "Commercial Finance Controller", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "funds",
    nav: [
      p("funds", "Funds control", Wallet, "command", "story"),
      p("approvals", "Approvals", ClipboardCheck, "queue", "story"),
      p("posting", "Posting approval", Stamp, "queue", "story"),
      p("erp", "ERP monitor", Plug, "operations", "depth"),
      p("agreements", "Agreements", FileSignature, "directory", "story"),
      p("rebates", "Rebates", Percent, "operations", "story"),
      p("envelopes", "Envelopes", Landmark, "directory", "depth"),
      p("budgets", "Budgets", CircleDollarSign, "analytics", "extra")
    ]
  },
  approver: {
    key: "approver", label: "Approver", person: "Tariq Al Mansoori", title: "General Manager", org: DISTRIBUTOR, side: "internal", device: "desktop", landing: "decisions",
    nav: [
      p("decisions", "Decisions", Stamp, "queue", "story"),
      p("proof-disputes", "Proof disputes", Gavel, "queue", "depth"),
      p("history", "History", History, "directory", "depth"),
      p("portfolio", "Portfolio", CalendarRange, "calendar", "extra")
    ]
  },
  field: {
    key: "field", label: "Field Merchandiser", person: "Joel Fernandes", title: "Field Merchandiser", org: DISTRIBUTOR, side: "internal", device: "phone", landing: "today",
    nav: [
      p("today", "Today", Route, "operations", "story"),
      p("stores", "Stores", Store, "directory", "depth"),
      p("capture", "Capture", Camera, "intake", "story"),
      p("issues", "Issues", TriangleAlert, "queue", "depth"),
      p("me", "Me", CircleUser, "record", "extra")
    ]
  },
  principal: {
    key: "principal", label: "Principal", person: "Daniel Brooks", title: "Regional Trade Lead", org: "Halden Beverages", side: "external", device: "desktop", landing: "overview",
    nav: [
      p("overview", "Overview", HandCoins, "command", "story"),
      p("approvals", "Approvals", Stamp, "queue", "story"),
      p("proof", "Proof acceptance", ClipboardCheck, "queue", "story"),
      p("envelope-requests", "Envelope requests", Landmark, "queue", "depth"),
      p("promotions", "Promotions", CalendarRange, "calendar", "depth"),
      p("claim-packs", "Claim packs", Package, "queue", "story"),
      p("statements", "Statements", FileText, "directory", "depth"),
      p("rebates", "Rebate statement", Percent, "directory", "story")
    ]
  },
  retail: {
    key: "retail", label: "Retail Partner", person: "Faisal Qureshi", title: "Claims Desk Lead", org: "Palmgate Hypermarkets", side: "external", device: "desktop", landing: "desk",
    nav: [
      p("desk", "Desk", Inbox, "queue", "story"),
      p("terms", "Terms", FileText, "queue", "depth"),
      p("readiness", "Readiness", ClipboardCheck, "queue", "depth"),
      p("claims", "Claims", Receipt, "queue", "depth"),
      p("disputes", "Disputes", Gavel, "master-detail", "story"),
      p("credit-notes", "Credit notes", CircleDollarSign, "directory", "extra")
    ]
  },
  admin: {
    key: "admin", label: "Admin", person: "Leena Varghese", title: "Platform Admin", org: DISTRIBUTOR, side: "setup", device: "desktop", landing: "agents",
    nav: [
      p("configuration", "Configuration", Wrench, "master-detail", "story"),
      p("masters", "Masters", Database, "directory", "depth"),
      p("authority", "Authority matrix", Scale, "directory", "depth"),
      p("policies", "Policies", SlidersHorizontal, "record", "depth"),
      p("agents", "Agent console", Bot, "operations", "story"),
      p("ai", "AI settings", Settings, "record", "depth"),
      p("integrations", "Integrations", Plug, "operations", "depth"),
      p("data", "Data", Layers, "directory", "extra")
    ]
  }
};

export const ROLE_ORDER: RoleKey[] = ["executive", "claims", "trade", "finance", "approver", "field", "principal", "retail", "admin"];
export const TIER_LABEL: Record<Tier, string> = { story: "storyline screen", depth: "depth screen", extra: "extra screen" };

export function isRoleKey(v: unknown): v is RoleKey {
  return typeof v === "string" && (ROLE_ORDER as string[]).includes(v);
}

export function pagePath(role: RoleKey, slug: string): string {
  return `/${role}/${slug}`;
}

/** A record opened from a nav page, e.g. recordPath("claims", "inbox", "DN-PG-2291") → "/claims/inbox/DN-PG-2291". */
export function recordPath(role: RoleKey, slug: string, id: string): string {
  return `/${role}/${slug}/${encodeURIComponent(id)}`;
}

export function findPage(role: RoleKey, slug: string): NavPage | undefined {
  return ROLES[role].nav.find((pg) => pg.slug === slug);
}
