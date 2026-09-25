import { useMemo } from "react";
import { ArrowLeft, FileX, Printer } from "lucide-react";
import { scopeFor } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { RECORD_ROUTES } from "../shared/links";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { CreditNoteDocument } from "./CreditNoteDocument";
import { PostToErp } from "./PostToErp";
import { creditNoteDoc, SETTLEMENT_KEYS } from "./settlements.logic";

/** A credit note as its printable, e-invoice style document; a retail partner opens only its own. */
export default function CreditNoteRecord({ id }: { id: string }) {
  const slice = useWorldSlice(SETTLEMENT_KEYS);
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : { d: creditNoteDoc(slice.data, id, { partnerId: scopeFor(role, slice.data.people).partnerId }) }), [slice.data, id, role]);
  const back = RECORD_ROUTES.creditNote[role];
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div data-no-print className="space-y-3">
        {back !== undefined && (
          <ButtonLink to={pagePath(role, back)} icon={<ArrowLeft />}>
            Back
          </ButtonLink>
        )}
        <ScreenHeader title={`Credit note ${id}`} meta="E-invoice style, English and Arabic headings, filled by code from the settlement" />
        {view?.d != null && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" icon={<Printer />} onClick={() => window.print()}>
              Print
            </Button>
            <PostToErp posting={view.d.posting} />
          </div>
        )}
      </div>
      <Loaded slice={{ ...slice, data: view }} label="Credit note" skeleton={<Skeleton className="h-96 w-full" />}>
        {({ d }) => (d === null ? <EmptyState icon={<FileX />} title="Credit note not found" body={`${id} does not exist, or it was issued to another retail partner.`} /> : <div className="max-w-4xl"><CreditNoteDocument d={d} /></div>)}
      </Loaded>
    </div>
  );
}
