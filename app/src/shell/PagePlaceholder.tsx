import { ROLES, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import { EmptyState } from "@/ui/EmptyState";

/** Honest scaffold: the shell is real, the screen arrives in a later Phase 2 plan. */
export function PagePlaceholder({ role, page }: { role: RoleKey; page: NavPage }) {
  return (
    <div className="p-6">
      <EmptyState icon={<page.icon />} title={`${page.label} is built in a later Phase 2 plan`} body={`${ROLES[role].label} · ${page.archetype} page · ${TIER_LABEL[page.tier]}. The navigation, design system and shell around it are live.`} />
    </div>
  );
}
