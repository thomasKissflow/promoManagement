import { Link } from "react-router-dom";
import { EmptyState } from "@/ui/EmptyState";

export function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <EmptyState title="That page doesn't exist" body="The link may be from an older build." action={<Link to="/" className="text-primary underline">Go to your home screen</Link>} />
    </div>
  );
}
