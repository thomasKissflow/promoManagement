// The builder's trade-activity pieces (rebase T2.4, design v2 §2.2, §5): the PG Trade Activity fields on the first
// step (activity type, sales unit, chain or account, the principal's co-funding, references), the principal's return
// banner, and a lump-sum line on the lines step (D32). Every save goes through tradeActivities.update or
// promotions.updateDraft and is read back; routing and the bounce check recompute from the saved activity.
import { useId, useState } from "react";
import { CornerDownLeft, Plus, Save } from "lucide-react";
import type { ActivityOptions, ActivityPatch } from "@/services/contracts";
import { formatAed, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { ActingAsNote } from "../shared/ActivityParts";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import type { ActivityPanelView, BuilderView } from "./builder.logic";
import { activityForm, activityOptionsFrom, lumpSumInput, type ActivityForm } from "./builderActivity.logic";
import { field, useDraftWrite } from "./BuilderPlan";
import { applyLineEdits } from "./builderForms.logic";

/** One tradeActivities.update for the current activity, as the person who holds its step. */
export function useActivityWrite(v: BuilderView) {
  return useWrite((s, input: { patch: ActivityPatch; byPersonId: string }) => s.tradeActivities.update(v.promotion.id, input.patch, { byPersonId: input.byPersonId }));
}

/** The principal disputed the activity and sent it back to the initiator (ACT.PRINCIPAL_RET). */
export function PrincipalReturnBanner({ a }: { a: ActivityPanelView }) {
  if (a.principalReturn === null) return null;
  return (
    <section aria-label="Returned by the principal" className="flex gap-3 rounded-panel border border-attention/50 bg-attention-soft p-3 text-sm">
      <CornerDownLeft className="mt-0.5 size-4 shrink-0 text-attention-ink" aria-hidden />
      <span className="min-w-0">
        <span className="block font-medium">Returned by {a.principalReturn.byName} on {formatDateTime(a.principalReturn.at)}</span>
        <span className="block">{a.principalReturn.reason}</span>
        <span className="block text-xs text-muted">Edit and resubmit: routing runs again, then the full chain from level 1, then the principal.</span>
      </span>
    </section>
  );
}

export function ActivityPanel({ v, a }: { v: BuilderView; a: ActivityPanelView }) {
  const ids = { type: useId(), unit: useId(), cofund: useId(), ref: useId(), doc: useId(), sellOut: useId() };
  const [form, setForm] = useState<ActivityForm>(() => activityForm(a));
  const write = useActivityWrite(v);
  const { options, error } = activityOptionsFrom(a, form);
  const set = <K extends keyof ActivityForm>(k: K, value: ActivityForm[K]) => {
    write.reset();
    setForm((f) => ({ ...f, [k]: value }));
  };
  const save = async (o: ActivityOptions) => {
    if (a.acting === null) return;
    await write.run({ patch: { activity: o }, byPersonId: a.acting.personId }).catch(() => undefined);
  };
  const disabled = !a.editable;
  return (
    <Panel title="Trade activity" actions={<StatusChip tone={a.editable ? "neutral" : "primary"}>{a.stageLabel}</StatusChip>}>
      <div className="space-y-4 text-sm">
        <PrincipalReturnBanner a={a} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label htmlFor={ids.type} className="block min-w-0 space-y-1">
            <span className="block font-medium">Activity type</span>
            <select id={ids.type} disabled={disabled} value={form.typeId} onChange={(e) => set("typeId", e.target.value)} className={field}>
              {a.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.note}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={ids.unit} className="block min-w-0 space-y-1">
            <span className="block font-medium">Sales unit</span>
            <select id={ids.unit} disabled={disabled} value={form.salesUnitId} onChange={(e) => set("salesUnitId", e.target.value)} className={field}>
              {a.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="min-w-0 space-y-1">
            <legend className="font-medium">Plans at</legend>
            <div className="flex flex-wrap gap-3 pt-1">
              {(["chain", "account"] as const).map((lvl) => (
                <label key={lvl} className="inline-flex items-center gap-2">
                  <input type="radio" name={`${ids.unit}-level`} disabled={disabled || (lvl === "chain" && !a.chainAllowed)} checked={form.accountLevel === lvl} onChange={() => set("accountLevel", lvl)} className="size-4 accent-[var(--primary)]" />
                  {lvl === "chain" ? "Chain level" : "This account"}
                </label>
              ))}
            </div>
            {!a.chainAllowed && <span className="block text-xs text-muted">Chain level needs the chain&apos;s settlement account.</span>}
          </fieldset>
          <label htmlFor={ids.cofund} className="block min-w-0 space-y-1">
            <span className="block font-medium">Principal co-funding, %</span>
            <input id={ids.cofund} inputMode="decimal" disabled={disabled} value={form.cofunding} placeholder="0 to 100" onChange={(e) => set("cofunding", e.target.value)} className={field} />
            <span className="block text-xs text-muted">Below 100% runs level 4 under Governed; above 0% runs the principal&apos;s approval.</span>
          </label>
          <label htmlFor={ids.ref} className="block min-w-0 space-y-1">
            <span className="block font-medium">Principal reference</span>
            <input id={ids.ref} disabled={disabled} value={form.principalReference} placeholder="The principal's own number" onChange={(e) => set("principalReference", e.target.value)} className={field} />
          </label>
          <label htmlFor={ids.doc} className="block min-w-0 space-y-1">
            <span className="block font-medium">Supporting document</span>
            <input id={ids.doc} disabled={disabled} value={form.supportingDocumentRef} placeholder="File name of the signed plan" onChange={(e) => set("supportingDocumentRef", e.target.value)} className={field} />
            <span className="block text-xs text-muted">The reference only: files stay out of Kissflow.</span>
          </label>
        </div>
        <label htmlFor={ids.sellOut} className="inline-flex items-center gap-2">
          <input id={ids.sellOut} type="checkbox" disabled={disabled} checked={form.isSellOut} onChange={(e) => set("isSellOut", e.target.checked)} className="size-4 accent-[var(--primary)]" />
          Sell-out activity (lifts the cap on the claim)
        </label>
        {a.editable && (
          <div className="space-y-2">
            <ActingAsNote acting={a.acting} />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" icon={<Save aria-hidden />} disabled={options === null || a.acting === null} loading={write.pending} onClick={() => options !== null && void save(options)}>
                Save activity
              </Button>
              {error !== null ? <p className="text-critical-ink">{error}</p> : <SavedNote saved={write.saved} error={write.error} />}
            </div>
          </div>
        )}
        <dl aria-label="Activity facts" className="grid gap-x-4 gap-y-3 border-t border-border pt-3 sm:grid-cols-2">
          {a.facts.map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="text-xs text-muted">{f.label}</dt>
              <dd className="font-medium">{f.value}</dd>
              {f.note !== undefined && f.note !== "" && <dd className="text-xs text-muted">{f.note}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  );
}

/** Adds a lump-sum line (D32): one amount for the whole activity, no SKU and no store, for a mechanic that needs neither. */
export function LumpSumLine({ v }: { v: BuilderView }) {
  const ids = { mech: useId(), desc: useId(), amount: useId() };
  const [mechanicId, setMechanicId] = useState(v.lines.lumpSumMechanics[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const write = useDraftWrite(v);
  if (!v.editable || v.activity === null || v.lines.lumpSumMechanics.length === 0) return null;
  const r = lumpSumInput(mechanicId, description, amount);
  const add = async () => {
    if (r.input === null) return;
    const lines = [...applyLineEdits(v.lines.rows, {}).inputs, r.input];
    await write
      .run({ lines })
      .then(() => {
        setDescription("");
        setAmount("");
      })
      .catch(() => undefined);
  };
  return (
    <Panel title="Add a lump-sum line" actions={<RulesChip label="Tax per line" />}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">One amount for the whole activity, excluding tax, with no SKU or store: a listing fee, a flyer insertion or an event. The forecast treats it as not applicable; tax comes from the plan&apos;s brand.</p>
        <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_10rem_auto] sm:items-end">
          <label htmlFor={ids.mech} className="block min-w-0 space-y-1">
            <span className="block text-xs text-muted">Mechanic</span>
            <select id={ids.mech} value={mechanicId} onChange={(e) => setMechanicId(e.target.value)} className={field}>
              {v.lines.lumpSumMechanics.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor={ids.desc} className="block min-w-0 space-y-1">
            <span className="block text-xs text-muted">Description</span>
            <input id={ids.desc} value={description} placeholder="e.g. Iftar tent at the flagship store" onChange={(e) => setDescription(e.target.value)} className={field} />
          </label>
          <label htmlFor={ids.amount} className="block min-w-0 space-y-1">
            <span className="block text-xs text-muted">Amount, AED</span>
            <input id={ids.amount} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={cn(field, "tabular-nums")} />
          </label>
          <Button variant="primary" icon={<Plus aria-hidden />} disabled={r.input === null} loading={write.pending} onClick={() => void add()}>
            Add line{r.input !== null ? ` · ${formatAed(r.input.unitRate)}` : ""}
          </Button>
        </div>
        {r.error !== null && (amount !== "" || description !== "") ? <p className="text-critical-ink">{r.error}</p> : <SavedNote saved={write.saved} error={write.error} />}
      </div>
    </Panel>
  );
}
