// The retail partner's reply to a dispute (Act 3): per store, concede or send a photo; for anything else, concede
// or reply in words. The reply text is built by code from the choices. Photos are checked by rules for their date
// now and by a person for the display; the AI photo check (F6) reads a partner photo when it is attached and its reading is stored on the evidence; the image itself is not stored in this POC.
import type { Actor } from "@/domain/types";
import { formatAed } from "@/lib/format";
import { dubaiDayStart, shiftIso } from "@/lib/time";
import type { Services } from "@/services/contracts";
import type { DisputeView } from "../shared/disputeView.logic";

export type StoreDecision = { storeId: string; action: "concede" } | { storeId: string; action: "counter"; fileName: string; takenOn: string };
export type Reply = { kind: "stores"; decisions: StoreDecision[] } | { kind: "concede" } | { kind: "note"; body: string };

const join = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** A real calendar date from the date input ("2026-02-30" is not). Writes accept only canonical Dubai dates. */
export function isCalendarDate(date: string): boolean {
  try {
    dubaiDayStart(date);
    return true;
  } catch {
    return false;
  }
}

/** The partner says the day a photo was taken; it is stored at 12:00 Dubai that day, in canonical form. */
export const middayOn = (date: string): string => shiftIso(dubaiDayStart(date), 12 * 3_600_000);

/** The reply's closing message. No dates: stored text must stay true when the world is re-dated. */
export function replySummary(v: DisputeView, reply: Reply): string {
  if (reply.kind === "note") return reply.body.trim();
  if (reply.kind === "concede") return v.duplicateOf !== null ? `We accept: this line repeats ${v.duplicateOf.retailerRef}, already deducted on ${v.duplicateOf.claimId}.` : `We accept the deduction of ${formatAed(v.dispute.amount, { fils: true })}.`;
  const name = (id: string) => v.stores.find((s) => s.storeId === id)?.name ?? id;
  const conceded = reply.decisions.filter((d) => d.action === "concede").map((d) => name(d.storeId));
  const countered = reply.decisions.filter((d) => d.action === "counter").map((d) => name(d.storeId));
  const per = v.gate?.perStoreAmount ?? 0;
  const parts: string[] = [];
  if (conceded.length > 0) parts.push(`We accept the deduction for ${join(conceded)} (${formatAed(per * conceded.length, { fils: true })}).`);
  if (countered.length > 0) parts.push(`We attached a photo from our staff for ${join(countered)}.`);
  return parts.join(" ");
}

/** A reply is complete when every disputed store has a decision and every photo has a file and a date. */
export function replyReady(v: DisputeView, reply: Reply): boolean {
  if (reply.kind === "note") return reply.body.trim() !== "";
  if (reply.kind === "concede") return true;
  return v.stores.every((s) => reply.decisions.some((d) => d.storeId === s.storeId && (d.action === "concede" || (d.fileName !== "" && isCalendarDate(d.takenOn)))));
}

/**
 * Sends the reply, one write after another: each photo becomes an Evidence record (the partner's, no location on an
 * uploaded file, display not yet checked) posted to the thread, then the closing message. Returns each photo's
 * Evidence id by store, so the screen can store the AI photo check's reading on it.
 */
export async function sendReply(s: Services, v: DisputeView, reply: Reply, by: Actor & { kind: "human" }): Promise<Record<string, string>> {
  const evidenceIds: Record<string, string> = {};
  if (reply.kind === "stores") {
    for (const d of reply.decisions) {
      if (d.action !== "counter" || v.promotion === null) continue;
      const store = v.stores.find((x) => x.storeId === d.storeId);
      const ev = await s.execution.addEvidence(
        {
          visitId: null,
          promotionId: v.promotion.id,
          storeId: d.storeId,
          capturedBy: { kind: "retailer", personId: by.personId },
          capturedAt: middayOn(d.takenOn),
          lat: 0,
          lng: 0,
          geofence: "unknown",
          photo: { kind: "illustration", seed: d.fileName, display: true, priceTag: "promo", brandHue: 40 },
          verdicts: [{ check: "display", state: "warn", label: "Display not yet checked" }],
          source: "rules",
          aiConfidence: null
        },
        by
      );
      evidenceIds[d.storeId] = ev.id;
      await s.disputes.respond(v.dispute.id, { by, body: `Photo from our staff for ${store?.name ?? d.storeId}.`, evidenceId: ev.id });
    }
  }
  await s.disputes.respond(v.dispute.id, { by, body: replySummary(v, reply) });
  return evidenceIds;
}
