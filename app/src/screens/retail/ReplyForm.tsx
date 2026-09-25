import { useId, useState } from "react";
import { Send } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { formatAed } from "@/lib/format";
import { Button } from "@/ui/Button";
import { AiCard } from "@/ui/signature/AiCard";
import type { DisputeView } from "../shared/disputeView.logic";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import { replyReady, replySummary, sendReply, type Reply, type StoreDecision } from "./response.logic";

const choice = "flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft";

function StoreChoice({ v, storeId, value, onChange }: { v: DisputeView; storeId: string; value: StoreDecision | undefined; onChange: (d: StoreDecision) => void }) {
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
            <input type="file" accept="image/*" aria-label={`Photo for ${store?.name ?? storeId}`} onChange={(e) => onChange({ ...counter, fileName: e.target.files?.[0]?.name ?? "" })} className="block w-full text-sm file:me-2 file:h-9 file:rounded-control file:border file:border-border file:bg-bg file:px-3" />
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
  const write = useWrite((s, r: Reply) => sendReply(s, v, r, { kind: "human", personId: ROLE_PERSON.retail }));
  const set = (d: StoreDecision) => setDecisions((prev) => [...prev.filter((x) => x.storeId !== d.storeId), d]);
  const photos = decisions.some((d) => d.action === "counter");
  return (
    <div className="space-y-4">
      {storeMode ? (
        v.stores.map((s) => <StoreChoice key={s.storeId} v={v} storeId={s.storeId} value={decisions.find((d) => d.storeId === s.storeId)} onChange={set} />)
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
      {photos && <AiCard title="AI photo check" state="preview" connectsIn="the final pass" />}
      {ready && (
        <div className="rounded-panel border border-border bg-surface p-3 text-sm">
          <p className="text-xs text-muted">Your reply will read</p>
          <p className="mt-1">{replySummary(v, reply)}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Send />} className="min-h-11 w-full sm:w-auto" disabled={!ready} loading={write.pending} onClick={() => void write.run(reply).catch(() => undefined)}>
          Send reply to Crescent Bay
        </Button>
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </div>
  );
}
