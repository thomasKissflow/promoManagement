import { useMemo, useState } from "react";
import { ArrowRight, Copy, Plus, Repeat } from "lucide-react";
import { approvalRuleIssues, settingValue } from "@/domain/engines";
import { APPROVAL_PRESETS, CONFIG_LABELS, type ApprovalPresetKey, type ApprovalRule, type LevelMode } from "@/domain/types";
import { cn } from "@/lib/cn";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Panel } from "@/ui/Panel";
import { StatusChip, type Tone } from "@/ui/StatusChip";
import { RulesChip } from "@/ui/signature/Chips";
import { SavedNote } from "../../shared/SavedNote";
import { copyRules, MODE_SHORT, PRESET_KEYS, presetDiff, ruleConditions, rulesCsv, rulesOf, type HubSlice, type PlanSummary } from "../config.logic";
import { blankRow, configFields } from "../configFields";
import { ExportButton, IssueList, Phase2Chip, RetireDialog, RetiredToggle, RowActions, RowDialog, StatusCell, useConfigWrite, useRowEditor } from "./parts";

const L = CONFIG_LABELS;
const MODE_TONE: Record<LevelMode, Tone> = { required: "primary", if_found: "neutral", off: "neutral" };

function ModeChip({ level, mode }: { level: number; mode: LevelMode }) {
  return (
    <StatusChip tone={MODE_TONE[mode]} className={cn(mode === "off" && "text-muted")}>
      L{level} {MODE_SHORT[mode]}
    </StatusChip>
  );
}

function PlanCell({ plan, muted }: { plan: PlanSummary; muted?: boolean }) {
  if (plan.noRuleMatched) return <span className="text-sm text-attention-ink">No rule matches: every level required (fail safe)</span>;
  return (
    <span className={cn("flex flex-wrap gap-1", muted === true && "opacity-80")}>
      {plan.levels.map((l) => (
        <ModeChip key={l.level} level={l.level} mode={l.mode} />
      ))}
      {plan.funds && <StatusChip tone="primary">Funds review</StatusChip>}
      {plan.principal && <StatusChip>Principal</StatusChip>}
      <span className="sr-only">{plan.text}</span>
    </span>
  );
}

function PresetPanel({ w, asOf }: { w: HubSlice; asOf: string }) {
  const active = settingValue(w.policySettings, "routing.preset");
  const [target, setTarget] = useState<ApprovalPresetKey>(active);
  const write = useConfigWrite();
  const diff = useMemo(() => (target === active ? null : presetDiff(w, target, asOf)), [w, target, active, asOf]);
  const hasRow = w.policySettings.some((p) => p.key === "routing.preset");
  const count = (p: ApprovalPresetKey) => w.approvalRules.filter((r) => r.preset === p && r.status === "active").length;
  const empty = diff !== null && diff.ruleCounts.to === 0;
  return (
    <Panel title="Approval preset" actions={<RulesChip label="Strictest matching rule wins" />}>
      <div role="radiogroup" aria-label="Approval preset" className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {PRESET_KEYS.map((p) => {
          const on = target === p;
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${L.preset[p]}${p === active ? ", active" : ""}`}
              aria-describedby={`preset-${p}-summary`}
              onClick={() => setTarget(p)}
              className={cn("min-w-0 space-y-1 rounded-panel border p-3 text-start transition-colors", on ? "border-primary bg-primary-soft" : "border-border hover:bg-surface")}
            >
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">{L.preset[p]}</span>
                {p === active && <StatusChip tone="proof">Active</StatusChip>}
                <span className="ms-auto text-xs text-muted tabular-nums">{count(p)} rules</span>
              </span>
              <span id={`preset-${p}-summary`} className="block text-xs text-muted">{APPROVAL_PRESETS[p].summary}</span>
            </button>
          );
        })}
      </div>
      {diff === null ? (
        <p className="mt-3 text-sm text-muted">
          {L.preset[active]} is active. Choose another preset to see, item by item, what switching would change before you switch.
        </p>
      ) : (
        <section aria-label={`What switching to ${L.preset[target]} changes`} className="mt-4 space-y-3">
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {L.preset[diff.from]} <ArrowRight className="size-4 text-muted rtl:rotate-180" aria-hidden /> {L.preset[diff.to]}
            <StatusChip tone={diff.changedCount > 0 ? "attention" : "neutral"}>{diff.changedCount === 0 ? "No change" : `${diff.changedCount} changes`}</StatusChip>
          </h3>
          <div data-scroll-x className="relative overflow-x-auto rounded-panel border border-border">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <caption className="sr-only">Routing before and after the switch</caption>
              <thead>
                <tr className="border-b border-border text-xs text-muted">
                  <th scope="col" className="h-9 px-3 text-start font-medium">Sample item or control</th>
                  <th scope="col" className="h-9 px-3 text-start font-medium">Now · {L.preset[diff.from]}</th>
                  <th scope="col" className="h-9 px-3 text-start font-medium">After · {L.preset[diff.to]}</th>
                </tr>
              </thead>
              <tbody>
                {diff.controls.map((c) => (
                  <tr key={c.label} className={cn("border-b border-border", c.changed && "bg-attention-soft")}>
                    <th scope="row" className="px-3 py-2 text-start font-medium">{c.label}</th>
                    <td className="px-3 py-2">{c.from}</td>
                    <td className="px-3 py-2">
                      {c.to} {c.changed && <span className="sr-only">(changes)</span>}
                    </td>
                  </tr>
                ))}
                {diff.scenarios.map((s) => (
                  <tr key={s.scenario.key} className={cn("border-b border-border last:border-0", s.changed && "bg-attention-soft")}>
                    <th scope="row" className="px-3 py-2 text-start font-medium">{s.scenario.label}</th>
                    <td className="px-3 py-2"><PlanCell plan={s.from} muted /></td>
                    <td className="px-3 py-2">
                      <PlanCell plan={s.to} /> {s.changed && <span className="sr-only">(changes)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">Each sample item is routed by the routing engine under both presets; this is how submit will route once Phase 2 switches promotions to these rules (today's promotions use the Authority matrix). Shaded rows change.</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Repeat />} disabled={empty || !hasRow} loading={write.pending} onClick={() => void write.run({ op: "preset", value: target }).catch(() => undefined)}>
              Switch to {L.preset[target]}
            </Button>
            <Button variant="ghost" onClick={() => setTarget(active)}>
              Keep {L.preset[active]}
            </Button>
            <Phase2Chip />
            {empty && <span className="text-sm text-muted">{L.preset[target]} has no active rules yet: copy a preset into it below first.</span>}
            {!hasRow && <span className="text-sm text-muted">The policy key routing.preset is not in this app yet; it arrives with the configuration seed.</span>}
          </div>
        </section>
      )}
      <div className="mt-2">
        <SavedNote saved={write.saved} error={write.error} />
      </div>
    </Panel>
  );
}

function RuleItem({ r, w, onEdit, onRetire, onRestore }: { r: ApprovalRule; w: HubSlice; onEdit: () => void; onRetire: () => void; onRestore: () => void }) {
  const retired = r.status === "retired";
  return (
    <li className={cn("space-y-2 px-4 py-3", retired && "opacity-70")}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{r.name}</p>
          <p className="text-xs text-muted">{ruleConditions(r, w.activityTypes).join(" · ")}</p>
        </div>
        <StatusChip>{L.ruleProcess[r.process]}</StatusChip>
        {retired && <StatusCell active={false} />}
        <RowActions name={r.name} retired={retired} onEdit={onEdit} onRetire={onRetire} onRestore={onRestore} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5" aria-label={`${r.name}: what it requires`}>
        {r.levelModes.map((m, i) => (
          <ModeChip key={i} level={i + 1} mode={m} />
        ))}
        {r.fundsMode === "required" && <StatusChip tone="primary">Funds review</StatusChip>}
        {r.principalMode !== "off" && <StatusChip>Principal: {L.principalMode[r.principalMode].toLowerCase()}</StatusChip>}
        {r.notes !== "" && <span className="text-xs text-muted">{r.notes}</span>}
      </div>
    </li>
  );
}

function RulesPanel({ w, asOf }: { w: HubSlice; asOf: string }) {
  const active = settingValue(w.policySettings, "routing.preset");
  const [preset, setPreset] = useState<ApprovalPresetKey>(active);
  const [showRetired, setShowRetired] = useState(false);
  const [copyFrom, setCopyFrom] = useState<ApprovalPresetKey>("governed");
  const write = useConfigWrite();
  const ed = useRowEditor<Partial<ApprovalRule>>();
  const all = rulesOf(w.approvalRules, preset);
  const retiredCount = all.filter((r) => r.status === "retired").length;
  const rows = showRetired ? all : all.filter((r) => r.status === "active");
  const issues = approvalRuleIssues(w.approvalRules.filter((r) => r.preset === preset), w.activityTypes);
  const open = (row: Partial<ApprovalRule>, isNew: boolean) => {
    write.reset();
    ed.setEditing({ row, isNew });
  };
  return (
    <Panel
      title="Rules"
      actions={
        <>
          <ExportButton filename="approval-rules.csv" csv={() => rulesCsv(w.approvalRules, w.activityTypes)} />
          <Button size="sm" variant="primary" icon={<Plus />} onClick={() => open(blankRow("approvalRules", w, asOf, { preset }), true)}>
            Add rule
          </Button>
        </>
      }
      bodyClassName="p-0"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
        <div role="group" aria-label="Show the rules of" className="flex flex-wrap gap-1">
          {PRESET_KEYS.map((p) => (
            <Button key={p} size="sm" variant={preset === p ? "primary" : "secondary"} aria-pressed={preset === p} onClick={() => setPreset(p)}>
              {L.preset[p]} <span className="tabular-nums opacity-80">({w.approvalRules.filter((r) => r.preset === p && r.status === "active").length})</span>
            </Button>
          ))}
        </div>
        <RetiredToggle count={retiredCount} shown={showRetired} onChange={setShowRetired} />
        <SavedNote saved={write.saved} error={ed.editing === null && ed.retiring === null ? write.error : null} />
      </div>
      {issues.length > 0 && (
        <div className="border-b border-border px-4 py-3">
          <IssueList issues={issues} label="Rule checks" />
        </div>
      )}
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={`No ${L.preset[preset]} rules yet`}
            body={preset === "custom" ? "Custom starts from a copy of another preset; edit the copies afterwards." : "Add a rule, or copy another preset's rules here."}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="text-sm" htmlFor="copy-from">
                  Copy from
                </label>
                <select id="copy-from" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value as ApprovalPresetKey)} className="h-9 rounded-control border border-border bg-bg px-2 text-sm">
                  {PRESET_KEYS.filter((p) => p !== preset).map((p) => (
                    <option key={p} value={p}>
                      {L.preset[p]}
                    </option>
                  ))}
                </select>
                <Button
                  icon={<Copy />}
                  loading={write.pending}
                  disabled={copyRules(w.approvalRules, copyFrom, preset).length === 0}
                  onClick={() => void write.run({ op: "saveMany", collection: "approvalRules", rows: copyRules(w.approvalRules, copyFrom, preset), note: `Copied from the ${L.preset[copyFrom]} preset` }).catch(() => undefined)}
                >
                  Copy {copyRules(w.approvalRules, copyFrom, preset).length} rules
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <ul aria-label={`${L.preset[preset]} rules`} className="divide-y divide-border">
          {rows.map((r) => (
            <RuleItem
              key={r.id}
              r={r}
              w={w}
              onEdit={() => open(r, false)}
              onRetire={() => {
                write.reset();
                ed.setRetiring({ id: r.id, name: r.name });
              }}
              onRestore={() => void write.run({ op: "restore", collection: "approvalRules", id: r.id }).catch(() => undefined)}
            />
          ))}
        </ul>
      )}
      <p className="border-t border-border px-4 py-2 text-xs text-muted">
        Every active rule that matches an item applies, and the strictest mode wins: Required beats If found, which beats Off. Up to four internal levels per process, plus funds review, principal approval and re-approval.
      </p>
      <RowDialog
        open={ed.editing !== null}
        onOpenChange={(o) => !o && ed.setEditing(null)}
        title={ed.editing?.isNew === true ? `New ${L.preset[preset]} rule` : `Edit rule`}
        description={ed.editing?.isNew === true ? `Added to the ${L.preset[preset]} preset.` : (ed.editing?.row.name ?? "")}
        sections={ed.editing === null ? [] : configFields("approvalRules", w, ed.editing.row)}
        row={(ed.editing?.row ?? {}) as Record<string, unknown>}
        check={(row) => approvalRuleIssues([row as unknown as ApprovalRule], w.activityTypes)}
        onSave={(row) => write.run({ op: "save", collection: "approvalRules", row: row as never })}
        pending={write.pending}
        error={write.error}
        wide
      />
      <RetireDialog
        open={ed.retiring !== null}
        onOpenChange={(o) => !o && ed.setRetiring(null)}
        name={ed.retiring?.name ?? ""}
        onRetire={(note) => write.run({ op: "retire", collection: "approvalRules", id: ed.retiring?.id ?? "", note })}
        pending={write.pending}
        error={write.error}
      />
    </Panel>
  );
}

export function ApprovalRulesTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  return (
    <div className="space-y-6">
      <PresetPanel w={w} asOf={asOf} />
      <RulesPanel w={w} asOf={asOf} />
    </div>
  );
}
