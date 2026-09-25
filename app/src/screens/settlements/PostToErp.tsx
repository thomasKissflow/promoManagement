import { Send } from "lucide-react";
import { actorFor } from "@/app/identity";
import { ROLES } from "@/app/roles";
import { useSession } from "@/app/session";
import { simulatedErp, type ErpPosting } from "@/integrations/erp";
import { Button } from "@/ui/Button";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";

/**
 * Presenter only: stands in for the ERP accepting a queued posting (in production the ERP posts it and answers with its
 * document number). A services write through the simulated ERP adapter: queued → posted, read back, one activity entry.
 * An internal role's person is the actor; external roles never see it.
 */
export function PostToErp({ posting }: { posting: ErpPosting }) {
  const { presenter, role } = useSession();
  const write = useWrite((s, id: string) => simulatedErp(s).postSettlement(id, actorFor(ROLES[role].side === "external" ? "claims" : role)));
  if (!presenter || ROLES[role].side === "external") return null;
  if (posting.state !== "queued") return write.saved !== null || write.error !== null ? <SavedNote saved={write.saved} error={write.error} /> : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" icon={<Send />} className="sm:whitespace-nowrap" loading={write.pending} onClick={() => void write.run(posting.settlement.id).catch(() => undefined)} title="Presenter only: the simulated ERP accepts this posting">
        Post to ERP (simulated)
      </Button>
      <SavedNote saved={write.saved} error={write.error} />
    </span>
  );
}
