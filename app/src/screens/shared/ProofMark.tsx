import { ProofRing } from "@/ui/signature/ProofRing";

/** The proof ring with its count always written beside it (2A carry-over: a compact signature never stands alone). */
export function ProofMark({ verified, total, blocked = 0, size = 20, suffix = "stores verified" }: { verified: number; total: number; blocked?: number; size?: number; suffix?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <ProofRing verified={verified} total={total} blocked={blocked} size={size} />
      <span className="tabular-nums">
        {verified} of {total}
      </span>
      <span className="text-muted">{suffix}</span>
    </span>
  );
}
