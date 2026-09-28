import { Link } from "react-router-dom";
import { pagePath, type NavPage, type RoleKey } from "@/app/roles";
import { EmptyState } from "@/ui/EmptyState";

/** A record URL under a page that has no record screen (typed or stale links): says so and leads back to the page. */
export function RecordPlaceholder({ role, page, id }: { role: RoleKey; page: NavPage; id: string }) {
  return (
    <div className="p-6">
      <EmptyState
        icon={<page.icon />}
        title={`${page.label} has no record page for ${id}`}
        body="Records open from the page that lists them. Go back and pick it there."
        action={
          <Link to={pagePath(role, page.slug)} className="text-primary underline">
            Back to {page.label}
          </Link>
        }
      />
    </div>
  );
}
