import { Link } from "react-router-dom";
import { pagePath, TIER_LABEL, type NavPage, type RoleKey } from "@/app/roles";
import { EmptyState } from "@/ui/EmptyState";

/** Honest scaffold for a record screen (Promotion 360, claim record, envelope record) that a later plan builds. */
export function RecordPlaceholder({ role, page, id }: { role: RoleKey; page: NavPage; id: string }) {
  return (
    <div className="p-6">
      <EmptyState
        icon={<page.icon />}
        title={`Record ${id} opens here in a later Phase 2 plan`}
        body={`The record page for ${page.label} is a ${TIER_LABEL[page.tier]}. The route, shell and data behind it are live.`}
        action={
          <Link to={pagePath(role, page.slug)} className="text-primary underline">
            Back to {page.label}
          </Link>
        }
      />
    </div>
  );
}
