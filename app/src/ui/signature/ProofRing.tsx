import { proofRingModel } from "./geometry";

/** The product's signature (DESIGN-DIRECTION §7): coverage ring, becoming a hallmark seal when proof is complete. */
export function ProofRing({ verified, total, blocked = 0, size = 24 }: { verified: number; total: number; blocked?: number; size?: number }) {
  const m = proofRingModel(verified, total, blocked);
  const cx = size / 2;
  if (m.complete) {
    const s = size;
    return (
      <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} role="img" aria-label={m.label} className="shrink-0">
        <circle cx={cx} cy={cx} r={cx - 1} fill="var(--proof)" />
        <circle cx={cx} cy={cx} r={cx - 3.5} fill="none" stroke="var(--bg)" strokeWidth={1} opacity={0.7} />
        <path d={`M ${s * 0.3} ${s * 0.52} L ${s * 0.45} ${s * 0.66} L ${s * 0.72} ${s * 0.38}`} fill="none" stroke="var(--bg)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  const r = cx - 2.5;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={m.label} className="shrink-0">
      <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--border)" strokeWidth={3} />
      {m.fraction > 0 && (
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--proof)" strokeWidth={3} strokeLinecap="round" strokeDasharray={`${c * m.fraction} ${c}`} transform={`rotate(-90 ${cx} ${cx})`} />
      )}
      {m.blockedFraction > 0 && (
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--critical)" strokeWidth={3} strokeDasharray={`${c * m.blockedFraction} ${c}`} strokeDashoffset={-c * m.fraction} transform={`rotate(-90 ${cx} ${cx})`} />
      )}
    </svg>
  );
}
