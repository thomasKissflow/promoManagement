import { useId, useState } from "react";
import { Send } from "lucide-react";
import type { DisplayObservation } from "@/ai/features";
import { blobToInline } from "@/ai/files";
import type { AiResult } from "@/ai/gemini";
import { useAiCall } from "@/ai/useLiveAi";
import { ROLE_PERSON } from "@/app/identity";
import { capturedInWindow } from "@/domain/engines";
import { formatAed } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { Button } from "@/ui/Button";
import { partnerPhotoNote, partnerPhotoSpec } from "../shared/aiFacts.logic";
import type { DisputeView } from "../shared/disputeView.logic";
import { PARTNER_PHOTO_BASIS, PartnerPhotoReading, type PartnerCheck } from "../shared/PartnerPhotoCheck";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { isCalendarDate, middayOn, replyReady, replySummary, sendReply, type Reply, type StoreDecision } from "./response.logic";

const choice = "flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft";

function StoreChoice({ v, storeId, value, onChange, onFile }: { v: DisputeView; storeId: string; value: StoreDecision | undefined; onChange: (d: StoreDecision) => void; onFile: (f: File | null) => void }) {
  const id = useId();
  const store = v.stores.find((s) => s.storeId === storeId);
  const start = v.promotion?.start.slice(0, 10) ?? "";
  const end = v.promotion?.end.slice(0, 10) ?? "";
  const counter = value?.action === "counter" ? value : null;
  return (
    <fieldset className="space-y-2 rounded-panel border border-border p-3">
      <legend className="px-1 text-sm font-semibold">{store?.name}</legend>
      <p className="text-xs text-muted">{formatAed(v.gate?.perStoreAmount ?? 0, { fils: true })} for this store</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={choice}>
          <input type="radio" name={id} checked={value?.action === "concede"} onChange={() => onChange({ storeId, action: "concede" })} className="size-4 accent-[var(--primary)]" />
          Accept the deduction
        </label>
        <label className={choice}>
          <input type="radio" name={id} checked={counter !== null} onChange={() => onChange({ storeId, action: "counter", fileName: "", takenOn: store?.missedOn?.slice(0, 10) ?? start })} className="size-4 accent-[var(--primary)]" />
          Send a photo
        </label>
      </div>
      {counter !== null && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="text-muted">Photo from your staff</span>
            <input type="file" accept="image/*" aria-label={`Photo for ${store?.name ?? storeId}`} onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                onChange({ ...counter, fileName: file?.name ?? "" });
                onFile(file);
              }} className="block w-full text-sm file:me-2 file:h-9 file:rounded-control file:border file:border-border file:bg-bg file:px-3" />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-muted">Date taken</span>
            <input type="date" aria-label={`Date the photo for ${store?.name ?? storeId} was taken`} min={start} max={end} value={counter.takenOn} onChange={(e) => onChange({ ...counter, takenOn: e.target.value })} className="h-11 w-full rounded-control border border-border bg-bg px-2" />
          </label>
        </div>
      )}
    </fieldset>
  );
}

/** Faisal's reply: per store for missing evidence, otherwise accept or answer in words. Works one-handed at 390px. */
export function ReplyForm({ v }: { v: DisputeView }) {
  const noteId = useId();
  const storeMode = v.stores.length > 0 && v.duplicateOf === null;
  const [decisions, setDecisions] = useState<StoreDecision[]>([]);
  const [mode, setMode] = useState<"concede" | "note">("concede");
  const [note, setNote] = useState("");
  const reply: Reply = storeMode ? { kind: "stores", decisions } : mode === "concede" ? { kind: "concede" } : { kind: "note", body: note };
  const ready = replyReady(v, reply);
  const asOf = useAsOf();
  const photoAi = useAiCall<DisplayObservation>("partnerPhotoCheck");
  const [checks, setChecks] = useState<Record<string, PartnerCheck>>({});
  const inWindow = (d: StoreDecision): boolean | null => (d.action !== "counter" || v.promotion === null || !isCalendarDate(d.takenOn) ? null : capturedInWindow(middayOn(d.takenOn), v.promotion));
  const by = { kind: "human" as const, personId: ROLE_PERSON.retail };
  const write = useWrite(async (s, input: { reply: Reply; readings: Record<string, AiResult<DisplayObservation>> }) => {
    const evidenceIds = await sendReply(s, v, input.reply, by);
    // The model's reading of each photo is stored on its evidence (a person still confirms the display, D19).
    for (const [storeId, r] of Object.entries(input.readings)) {
      const evId = evidenceIds[storeId];
      const d = input.reply.kind === "stores" ? input.reply.decisions.find((x) => x.storeId === storeId) : undefined;
      if (evId === undefined || d === undefined) continue;
      await s.learning.saveAiOutput(
        {
          kind: "photo_check_note", recordRef: { kind: "evidence", id: evId }, tag: "AI + rules", state: "ready", model: r.usage.model, basis: PARTNER_PHOTO_BASIS, generatedAt: asOf,
          text: partnerPhotoNote(r.value, v.range.length, inWindow(d)), textAr: null,
          live: { factsKey: `partner-photo:${evId}`, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, latencyMs: Math.round(r.usage.latencyMs) }
        },
        by
      );
    }
  });
  const set = (d: StoreDecision) => setDecisions((prev) => [...prev.filter((x) => x.storeId !== d.storeId), d]);
  const readPhoto = async (storeId: string, file: File | null) => {
    setChecks(({ [storeId]: _, ...rest }) => rest);
    if (file === null || photoAi.reason !== null) return;
    const name = v.stores.find((s) => s.storeId === storeId)?.name ?? storeId;
    setChecks((c) => ({ ...c, [storeId]: { pending: true } }));
    try {
      const image = await blobToInline(file, "image/jpeg");
      const r = await photoAi.run(partnerPhotoSpec(image, { storeName: name, skuNames: v.range }));
      setChecks((c) => ({ ...c, [storeId]: { result: r } }));
    } catch (e) {
      setChecks((c) => ({ ...c, [storeId]: { error: e instanceof Error ? e.message : "The model call failed." } }));
    }
  };
  const countered = decisions.filter((d): d is Extract<StoreDecision, { action: "counter" }> => d.action === "counter" && d.fileName !== "");
  const readings = Object.fromEntries(
    countered.flatMap((d) => {
      const c = checks[d.storeId];
      return c !== undefined && "result" in c ? [[d.storeId, c.result] as const] : [];
    })
  );
  return (
    <div className="space-y-4">
      {storeMode ? (
        v.stores.map((s) => <StoreChoice key={s.storeId} v={v} storeId={s.storeId} value={decisions.find((d) => d.storeId === s.storeId)} onChange={set} onFile={(f) => void readPhoto(s.storeId, f)} />)
      ) : (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={choice}>
              <input type="radio" name={noteId} checked={mode === "concede"} onChange={() => setMode("concede")} className="size-4 accent-[var(--primary)]" />
              Accept the deduction
            </label>
            <label className={choice}>
              <input type="radio" name={noteId} checked={mode === "note"} onChange={() => setMode("note")} className="size-4 accent-[var(--primary)]" />
              Reply with a note
            </label>
          </div>
          {mode === "note" && <textarea aria-label="Your reply" value={note} onChange={(e) => setNote(e.target.value)} rows={4} className="w-full rounded-control border border-border bg-bg p-3 text-sm" />}
        </div>
      )}
      {countered.map((d) => (
        <PartnerPhotoReading key={d.storeId} storeName={v.stores.find((s) => s.storeId === d.storeId)?.name ?? d.storeId} check={checks[d.storeId]} reason={photoAi.reason} rangeTotal={v.range.length} inWindow={inWindow(d)} />
      ))}
      {ready && (
        <div className="rounded-panel border border-border bg-surface p-3 text-sm">
          <p className="text-xs text-muted">Your reply will read</p>
          <p className="mt-1">{replySummary(v, reply)}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Send />} className="min-h-11 w-full sm:w-auto" disabled={!ready} loading={write.pending} onClick={() => void write.run({ reply, readings }).catch(() => undefined)}>
          Send reply to Crescent Bay
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}
