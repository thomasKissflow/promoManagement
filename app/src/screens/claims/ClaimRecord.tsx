import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FileSearch, Gavel } from "lucide-react";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import { ROLE_PERSON } from "@/app/identity";
import { formatAed, formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Loaded } from "../shared/Loaded";
import { recordHref } from "../shared/links";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";
import { ClaimDocument } from "./ClaimDocument";
import { CLAIM_KEYS, claimRecordView, type ClaimRecordView, type ClaimSlice } from "./claimRecord.logic";
import { DisputeComposer } from "./DisputeComposer";
import { draftDispute, type DisputeDraft } from "./dispute.logic";
import { EvidenceGatePanel } from "./EvidenceGatePanel";
import { MatchRows } from "./MatchRows";
import { SettlementsPanel } from "./SettlementsPanel";

const STATUS = { open: { label: "Open", tone: "attention" }, closed: { label: "Closed", tone: "proof" }, void: { label: "Void", tone: "neutral" } } as const;

function Body({ v, w }: { v: ClaimRecordView; w: ClaimSlice }) {
  const { role } = useSession();
  const asOf = useAsOf();
  const people = w.people;
  const [open, setOpen] = useState<DisputeDraft | null>(null);
  const [prefill, setPrefill] = useState<string[] | undefined>(undefined);
  const [params, setParams] = useSearchParams();
  const draft = useMemo(() => {
    const me = w.people.find((p) => p.id === ROLE_PERSON.claims);
    return role === "claims" && me !== undefined ? draftDispute(w, v.claim.id, asOf, { name: me.name, title: me.title }) : null;
  }, [w, v.claim.id, asOf, role]);
  const openComposer = (lineIds?: string[]) => {
    setPrefill(lineIds);
    setOpen(draft);
    window.requestAnimationFrame(() => document.getElementById("dispute-composer")?.scrollIntoView({ block: "start" }));
  };
  // Ask's "Draft a dispute" (Phase 10) links here with ?draft=<line ids>: the composer opens with those lines picked,
  // and the parameter is dropped so closing the composer does not reopen it.
  const asked = params.get("draft");
  useEffect(() => {
    if (asked === null) return;
    if (draft !== null) openComposer(asked.split(",").filter((x) => x !== ""));
    setParams({}, { replace: true });
  }, [asked, draft]);
  const promoHref = v.promotion === null ? null : recordHref(role, "promotion", v.promotion.id);
  const photoLines = v.lines.filter((l) => l.stores !== null);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title={
          <>
            <span className="font-mono">{v.claim.id}</span> · {v.partnerName}
          </>
        }
        chips={
          <>
            <StatusChip tone={STATUS[v.claim.status].tone}>{STATUS[v.claim.status].label}</StatusChip>
            {role !== "claims" && <StatusChip>View only</StatusChip>}
          </>
        }
        actions={
          draft !== null && open === null ? (
            <Button variant="primary" icon={<Gavel />} onClick={() => openComposer()}>
              Draft dispute · {formatAed(draft.total, { fils: true })}
            </Button>
          ) : undefined
        }
        meta={
          <>
            Received {formatDateTime(v.claim.receivedAt)} · {v.lines.length} lines ·{" "}
            {v.promotion === null ? (
              "promotion not identified"
            ) : promoHref !== null ? (
              <Link to={promoHref} className="text-primary hover:underline">
                {v.promotion.name}
              </Link>
            ) : (
              v.promotion.name
            )}
          </>
        }
      />
      <StatStrip
        label="Claim position"
        stats={[
          { label: "Claimed", value: formatAed(v.totals.claimed) },
          { label: "Accepted", value: formatAed(v.totals.accepted), note: `${formatAed(v.totals.settled)} settled` },
          { label: "Disputed", value: formatAed(v.totals.disputed), note: "Open with the retailer" },
          { label: "Recovered", value: formatAed(v.totals.recovered), note: `${formatAed(v.totals.writtenOff)} written off` },
          { label: "Undecided", value: formatAed(v.totals.undecided), note: v.totals.undecided > 0 ? "Awaiting a decision" : "Every line decided" }
        ]}
      />
      {open !== null && (
        <div id="dispute-composer" className="scroll-mt-4">
          <DisputeComposer key={(prefill ?? []).join(",")} draft={open} initialLineIds={prefill} onClose={() => setOpen(null)} />
        </div>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-4">
          <ClaimDocument v={v} role={role} />
          <SettlementsPanel v={v} role={role} people={people} />
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-8">
          <MatchRows
            v={v}
            role={role}
            disputeAction={(l) =>
              draft?.items.some((x) => x.lineId === l.line.id) === true ? (
                <Button size="sm" icon={<Gavel />} onClick={() => openComposer()}>
                  Draft dispute
                </Button>
              ) : null
            }
          />
          {photoLines.map((l) => (
            <EvidenceGatePanel key={l.line.id} line={l} people={people} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Reconcile (the claim record): document left, match rows right, the evidence gate and the settlements (Act 2). */
export default function ClaimRecord({ id }: { id: string }) {
  const slice = useWorldSlice(CLAIM_KEYS);
  const view = useMemo(() => (slice.data === undefined ? undefined : { v: claimRecordView(slice.data, id), w: slice.data }), [slice.data, id]);
  const { role } = useSession();
  return (
    <Loaded slice={{ ...slice, data: view }} label="This claim" skeleton={<PageSkeleton />}>
      {({ v, w }) =>
        v === null ? (
          <div className="p-6">
            <EmptyState
              icon={<FileSearch />}
              title={`Claim ${id} was not found`}
              body="It may have a different document number. The inbox lists every document the agents read."
              action={
                <Link to={pagePath(role, role === "claims" ? "inbox" : "money-trail")} className="text-primary underline">
                  {role === "claims" ? "Back to the inbox" : "Back to Money trail"}
                </Link>
              }
            />
          </div>
        ) : (
          <Body v={v} w={w} />
        )
      }
    </Loaded>
  );
}
