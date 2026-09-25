// Demo writes for terms, stock readiness, store visits and evidence.
import type { Evidence } from "@/domain/types";
import type { ExecutionApi } from "../contracts";
import { copyOf, human, invalid, log, must, mustIso, nextNumber, refuse } from "./support";
import type { DemoStore } from "./store";

const wholeQty = (q: number) => {
  if (!Number.isInteger(q) || q < 0) invalid("Quantity must be a whole number of zero or more.");
};

export function executionWrites(s: DemoStore): Omit<ExecutionApi, "terms" | "readiness" | "visits" | "evidence"> {
  return {
    acceptTerms: async (id, input) =>
      s.write(["tradeTerms", "promotions"], (w) => {
        const t = must(w.tradeTerms.find((x) => x.id === id), `Trade terms ${id}`);
        if (t.status !== "sent") refuse("Only terms that were sent can be accepted.");
        if (input.slotsCommitted.trim() === "") invalid("Say which slots are committed.");
        const p = must(w.promotions.find((x) => x.id === t.promotionId), `Promotion ${t.promotionId}`);
        Object.assign(t, { status: "accepted", acceptedAt: s.nowIso(), acceptedById: input.byPersonId, slotsCommitted: input.slotsCommitted, erpOrderRef: `SO-${p.id.slice(4)}` });
        p.partnerCommitment = input.slotsCommitted;
        if (p.stage === "publish") p.stage = "readiness";
        log(w, s.nowIso(), human(input.byPersonId), "terms.accepted", { kind: "tradeTerms", id }, `Accepted terms for ${p.name}; order recorded to the simulated ERP`);
        return copyOf(t);
      }),
    confirmReadiness: async (id, input) =>
      s.write(["storeReadiness"], (w) => {
        wholeQty(input.confirmedQty);
        const r = must(w.storeReadiness.find((x) => x.id === id), `Readiness ${id}`);
        // Closed at the deadline itself, the instant the Deadline Shepherd (2C) locks the window.
        if (s.nowIso() >= r.confirmBy) refuse("The confirmation window has closed.");
        r.confirmedQty = input.confirmedQty;
        r.confirmedAt = s.nowIso();
        log(w, s.nowIso(), human(input.byPersonId), "readiness.confirmed", { kind: "storeReadiness", id }, `Confirmed ${input.confirmedQty} cases`);
        return copyOf(r);
      }),
    recordReceipt: async (id, input) =>
      s.write(["storeReadiness"], (w) => {
        wholeQty(input.receivedQty);
        const r = must(w.storeReadiness.find((x) => x.id === id), `Readiness ${id}`);
        if (r.confirmedQty === null) refuse("Confirm the quantity before recording receipt.");
        r.receivedQty = input.receivedQty;
        r.receivedAt = s.nowIso();
        r.redispatchRequested = input.receivedQty < r.plannedQty;
        log(w, s.nowIso(), human(input.byPersonId), "readiness.received", { kind: "storeReadiness", id }, r.redispatchRequested ? `Received ${input.receivedQty} of ${r.plannedQty} cases; re-dispatch requested` : `Received ${input.receivedQty} cases`);
        return copyOf(r);
      }),
    recordVisit: async (id, input) =>
      s.write(["storeVisits"], (w) => {
        const v = must(w.storeVisits.find((x) => x.id === id), `Visit ${id}`);
        if (v.status === "completed") refuse("This visit is already complete.");
        Object.assign(v, { status: "completed", visitedAt: s.nowIso(), checklist: input.checklist, note: input.note ?? v.note });
        log(w, s.nowIso(), human(input.byPersonId), "visit.completed", { kind: "storeVisit", id }, "Visit completed");
        return copyOf(v);
      }),
    addEvidence: async (input, by) =>
      s.write(["evidence"], (w) => {
        must(w.promotions.find((p) => p.id === input.promotionId), `Promotion ${input.promotionId}`);
        must(w.stores.find((st) => st.id === input.storeId), `Store ${input.storeId}`);
        if (input.visitId !== null) must(w.storeVisits.find((v) => v.id === input.visitId), `Visit ${input.visitId}`);
        const { capturedAt, ...rest } = input;
        if (capturedAt !== undefined) mustIso(capturedAt, "capture time");
        const e: Evidence = { ...rest, id: nextNumber(w.evidence.map((x) => x.id), "EV-N-"), capturedAt: capturedAt ?? s.nowIso(), override: null };
        w.evidence.push(e);
        log(w, s.nowIso(), by, "evidence.captured", { kind: "evidence", id: e.id }, "Shelf photo captured");
        return copyOf(e);
      }),
    overrideVerdict: async (evidenceId, input) =>
      s.write(["evidence"], (w) => {
        if (input.note.trim() === "") invalid("Say why the verdict is overridden.");
        const e = must(w.evidence.find((x) => x.id === evidenceId), `Evidence ${evidenceId}`);
        // One override per photo: the evidence gate (2C) reads this single slot, so a second one would silently erase the first.
        if (e.override !== null) refuse("This photo already has an override.");
        e.override = { byId: input.byPersonId, check: input.check, state: input.state, note: input.note, at: s.nowIso() };
        log(w, s.nowIso(), human(input.byPersonId), "evidence.overridden", { kind: "evidence", id: evidenceId }, `Overrode the ${input.check} check: ${input.state}`, input.note);
        return copyOf(e);
      })
  };
}
