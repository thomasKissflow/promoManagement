// Admin · AI settings (Phase 7): how this page reaches Gemini, the key status (never the key), the model, a switch per
// feature, a self-test and the measured cost. Switches and the meter are kept in this browser (AI Settings in Kissflow
// holds no secret until O2, D17 I7).
import { useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/app/session";
import { Activity, KeyRound, Power, Trash2 } from "lucide-react";
import { AI_FEATURES, AI_MODEL, AI_PRICE_USD_PER_MTOK, AI_THINKING_LEVEL, type AiFeature } from "@/ai/config";
import { fact } from "@/ai/facts";
import { textPrompt } from "@/ai/features";
import { callsInLastDay, clearMeter, formatUsd, meterSummary, readMeter, type MeterRow } from "@/ai/meter";
import { AI_DAILY_CALL_CAP, aiMode, notifyAiChange, onAiChange, readPastedKey, writePastedKey, writeSwitch } from "@/ai/runtime";
import { useAiCall, useAiStatus, useAiSwitches } from "@/ai/useLiveAi";
import { cn } from "@/lib/cn";
import { browserStore } from "@/lib/storage";
import { Button } from "@/ui/Button";
import { DataTable, type Column } from "@/ui/DataTable";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { AGENT_FEATURES } from "@/ai/agents";
import { ScreenHeader } from "../shared/ScreenHeader";
import { StatStrip } from "../shared/StatStrip";

const MODE_TEXT = {
  proxy: "Dev proxy: the Vite dev server adds the key from its .env; the browser never holds it",
  bundled: "Key built into this zip (BUNDLE_AI_KEY=1, D21), sent in the x-goog-api-key header only",
  pasted: "Key pasted by an admin in this browser: sent to Google in the x-goog-api-key header only, never stored in Kissflow",
  none: "No key in this build: every AI card shows its stored or illustrative text"
} as const;
const KEY_TEXT = { present: "Present", missing: "Missing", stubbed: "Stubbed (test run)" } as const;

let meterSnapshot = JSON.stringify(readMeter(browserStore));
const subscribeMeter = (l: () => void) =>
  onAiChange(() => {
    meterSnapshot = JSON.stringify(readMeter(browserStore));
    l();
  });

function useMeter() {
  const snap = useSyncExternalStore(subscribeMeter, () => meterSnapshot);
  return JSON.parse(snap) as ReturnType<typeof readMeter>;
}

function Switch({ feature, label, on }: { feature: AiFeature; label: string; on: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => writeSwitch(browserStore, feature, !on)}
      className={cn("inline-flex h-7 items-center gap-2 rounded-full border ps-1 pe-2.5 text-sm font-medium", on ? "border-proof/40 bg-proof-soft text-proof" : "border-border bg-surface text-muted")}
    >
      <span className={cn("grid size-5 place-items-center rounded-full", on ? "bg-proof text-bg" : "bg-border text-muted")}>
        <Power className="size-3" aria-hidden />
      </span>
      {on ? "On" : "Off"}
    </button>
  );
}

function SelfTest() {
  const call = useAiCall<{ text: string; textAr: string | null }>("selfTest");
  const status = useAiStatus();
  // The self-test runs on the Governance Explainer agent when the agents are reachable, else on Gemini.
  const answering = typeof status?.agents === "string" ? "the Kissflow Governance Explainer agent" : AI_MODEL;
  const run = () =>
    void call
      .run(textPrompt({ feature: "selfTest", task: "Confirm in one short sentence that the AI connection for Promotion Governance works, naming what answers by its token.", facts: [fact("model", "what answers", answering)], maxWords: 20 }))
      .catch(() => undefined);
  const r = call.result;
  return (
    <Panel title="Self-test" actions={<Button size="sm" icon={<Activity />} loading={call.pending} disabled={call.reason !== null} onClick={run}>Run self-test</Button>}>
      <div className="space-y-2 text-sm">
        {call.reason !== null && <p className="text-muted">The self-test needs the model: {call.reason}.</p>}
        {call.error !== null && (
          <p className="flex flex-wrap items-center gap-2">
            <StatusChip tone="critical">Failed</StatusChip> {call.error}
          </p>
        )}
        {r !== null && (
          <AiCard title="Self-test answer" state="ready" model={r.usage.model} basis="a one-line test prompt" footerExtra={<span className="tabular-nums">{Math.round(r.usage.latencyMs).toLocaleString("en-US")} ms · {(r.usage.inputTokens + r.usage.outputTokens).toLocaleString("en-US")} tokens · {formatUsd(r.usage.costUsd)}</span>}>
            {r.value.text}
          </AiCard>
        )}
        {r === null && call.error === null && call.reason === null && <p className="text-muted">One short call through the same path every feature uses: it reports latency, tokens and cost.</p>}
      </div>
    </Panel>
  );
}

const COLUMNS: Column<MeterRow>[] = [
  { key: "feature", header: "Feature", cell: (r) => r.label },
  { key: "calls", header: "Calls", align: "end", cell: (r) => <span className="tabular-nums">{r.calls}{r.failed > 0 ? ` (${r.failed} failed)` : ""}</span> },
  { key: "in", header: "Input tokens", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.inputTokens.toLocaleString("en-US")}</span> },
  { key: "out", header: "Output tokens", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.outputTokens.toLocaleString("en-US")}</span> },
  { key: "latency", header: "Avg latency", align: "end", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.avgLatencyMs === null ? "—" : `${(r.avgLatencyMs / 1000).toFixed(1)} s`}</span> },
  { key: "cost", header: "Cost (USD)", align: "end", cell: (r) => <span className="tabular-nums">{formatUsd(r.costUsd)}</span> }
];

/**
 * Admin only: paste a Gemini key for the features that still need one (the copilot, the voice update). It is kept in
 * this browser's storage only, never shown again, never written to a Kissflow record, and sent only to Google.
 */
function KeyPanel() {
  const { role } = useSession();
  const qc = useQueryClient();
  const [draft, setDraft] = useState("");
  const [saved, setSaved] = useState(() => readPastedKey() !== "");
  const built = aiMode() === "bundled" || aiMode() === "proxy";
  const apply = (key: string) => {
    writePastedKey(key);
    setSaved(key.trim() !== "");
    setDraft("");
    void qc.invalidateQueries({ queryKey: ["ai", "status"] });
    notifyAiChange();
  };
  return (
    <Panel title="Gemini or other LLM API key">
      <div className="space-y-3 text-sm">
        <p className="text-muted">
          Ask and the voice update still need an LLM key; every other AI feature runs on the app&apos;s Kissflow Custom Agents. Only Gemini keys are wired in this POC.
        </p>
        {built ? (
          <p>This build already has a key ({aiMode() === "proxy" ? "the dev server's .env" : "bundled"}); a pasted key is not used.</p>
        ) : role !== "admin" ? (
          <p>Only the Admin role can set the key. Switch to Admin in the presenter menu.</p>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim() !== "") apply(draft);
            }}
          >
            <label htmlFor="ai-key" className="block font-medium">
              {saved ? "A key is saved in this browser. Paste a new one to replace it" : "Paste a Gemini API key"}
            </label>
            <input
              id="ai-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={saved ? "Saved · the value is never shown" : "Gemini API key"}
              className="w-full rounded-control border border-border bg-bg p-2"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" icon={<KeyRound />} disabled={draft.trim() === ""}>
                Save key
              </Button>
              {saved && (
                <Button type="button" size="sm" variant="secondary" icon={<Trash2 />} onClick={() => apply("")}>
                  Remove key
                </Button>
              )}
            </div>
            <p className="text-xs text-muted">
              Kept in this browser only and sent only to Google. Anyone using this browser profile can use it, so use a restricted key and remove it after the demo. Run the self-test to check it.
            </p>
          </form>
        )}
      </div>
    </Panel>
  );
}

export default function AiSettings() {
  const status = useAiStatus();
  const switches = useAiSwitches();
  const meter = useMeter();
  const { rows, total } = meterSummary(meter);
  const today = callsInLastDay(meter, Date.now());
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader title="AI settings" meta="Kissflow Custom Agents and Gemini for the AI features: code computes every figure and decides every action; the model reads and explains." chips={<StatusChip>Settings kept in this browser</StatusChip>} />
      <StatStrip
        label="AI connection"
        stats={[
          { label: "Key", value: status === undefined ? "Checking" : KEY_TEXT[status.key], note: "The value is never shown" },
          { label: "Model", value: AI_MODEL, note: `Thinking ${AI_THINKING_LEVEL} · chosen from ListModels (D23)` },
          { label: "Calls, last 24 h", value: `${today} of ${AI_DAILY_CALL_CAP}`, note: "Daily cap" },
          { label: "Measured cost", value: formatUsd(total.costUsd), note: `${total.calls} calls in this browser` },
          { label: "Avg latency", value: total.avgLatencyMs === null ? "—" : `${(total.avgLatencyMs / 1000).toFixed(1)} s`, note: "Successful calls" }
        ]}
      />
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 xl:col-span-7">
          <Panel title="Features">
            <p className="flex items-start gap-1.5 text-sm text-muted">
              <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
              {status === undefined
                ? "Checking the connection"
                : status.mode === "none" && typeof status.agents === "string"
                  ? "No Gemini key in this build: the copilot answers its suggested questions from the rules and a typed field update is read by rules"
                  : MODE_TEXT[status.mode]}
            </p>
            <p className="mt-1 text-sm text-muted">
              {status === undefined
                ? null
                : typeof status.agents === "string"
                  ? `${status.agents}: the features marked "Kissflow agent" run on the app's Custom Agents, server-side in Kissflow, with no AI key. The copilot and voice use Gemini.`
                  : "Kissflow agents are not reachable from this page (outside Kissflow): every feature uses Gemini."}
            </p>
            <ul className="divide-y divide-border">
              {AI_FEATURES.filter((f) => f.key !== "selfTest").map((f) => (
                <li key={f.key} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{f.label}</span> <span className="text-muted">· {f.catalogue} · {f.where}</span>
                    {AGENT_FEATURES.has(f.key) && <span className="ms-2 rounded border border-border px-1.5 py-0.5 text-xs text-muted">Kissflow agent</span>}
                  </span>
                  <Switch feature={f.key} label={f.label} on={switches[f.key]} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">A feature switched off shows its stored or illustrative text, labelled; the copilot then answers its suggested questions from the rules, and a typed field update is read by rules.</p>
          </Panel>
          <Panel
            title="Measured cost"
            actions={
              <Button size="sm" variant="ghost" icon={<Trash2 />} disabled={meter.length === 0} onClick={() => (clearMeter(browserStore), notifyAiChange())}>
                Clear
              </Button>
            }
            bodyClassName="p-0"
          >
            <DataTable columns={COLUMNS} rows={rows} rowKey={(r) => r.feature} caption="AI calls and cost by feature" />
            <p className="px-4 py-3 text-xs text-muted">
              Tokens as the API reports them, priced at Google&apos;s list price for {AI_MODEL}: ${AI_PRICE_USD_PER_MTOK.input.toFixed(2)} per million input tokens and ${AI_PRICE_USD_PER_MTOK.output.toFixed(2)} per million output tokens, thinking included (through 31 Dec 2026). Kept in this browser.
            </p>
          </Panel>
        </div>
        <div className="min-w-0 space-y-6 xl:col-span-5">
          <KeyPanel />
          <SelfTest />
          <Panel title="Where the key lives">
            <ul className="list-disc space-y-1 ps-5 text-sm">
              <li>Dev and tests: the dev server&apos;s .env; the page calls /ai-proxy, which adds the key server-side.</li>
              <li>Kissflow zip: only when built with BUNDLE_AI_KEY=1, and then sent in the x-goog-api-key header, never in a URL (D21). A default build carries no key.</li>
              <li>Restrict the key to the Generative Language API and the Kissflow domain, keep the zip private, and rotate the key after the POC. Production needs a server-side proxy.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
