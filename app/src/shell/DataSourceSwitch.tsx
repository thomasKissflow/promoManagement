// The presenter's data switch: Kissflow (live) or Rehearsal (local demo data). Inside Kissflow the app runs on live
// data by default, and a demo walked on live data cannot be walked again the same way (nothing there is ever deleted);
// Rehearsal runs the same app on the local demo seed, which Reset restores. The choice is kept in this browser and
// applied with a reload, because the services are picked once, at load. A ?data= in the address still wins.
import { FlaskConical } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useDataSource } from "@/services/provider";
import { applyPreference, DATA_PREFERENCE_LABEL, effectivePreference, inFrameNow, urlOverride, type DataPreference } from "@/services/source";
import { StatusChip } from "@/ui/StatusChip";

const OPTIONS: Array<{ key: DataPreference; title: string; caption: string }> = [
  { key: "kissflow", title: "Kissflow", caption: "live, single-use" },
  { key: "rehearsal", title: "Rehearsal", caption: "local demo data" }
];

function nowLine(kind: string, rehearsal: boolean, inFrame: boolean, override: "demo" | "kf" | null): string {
  if (kind !== "demo") return "Every action writes to the live Kissflow app, and nothing there can be reset.";
  if (rehearsal) return "Nothing reaches Kissflow; Reset restores the seed.";
  if (override === "demo") return "?data=demo in the address keeps demo data.";
  return inFrame ? "Demo data." : "Outside Kissflow the app runs on demo data; ?data=kf reads the live app through the dev proxy.";
}

export function DataSourceSwitch({ className }: { className?: string }) {
  const source = useDataSource();
  const chosen = effectivePreference(source);
  const [pending, setPending] = useState<DataPreference | null>(null);
  const inFrame = inFrameNow();
  const choose = (next: DataPreference) => {
    if (next === chosen || pending !== null) return;
    setPending(next);
    applyPreference(next);
  };
  return (
    <fieldset className={cn("min-w-0 space-y-1.5", className)}>
      <legend className="mb-1.5 text-xs font-medium text-muted">Data</legend>
      <div role="radiogroup" aria-label="Data source" className="grid grid-cols-2 gap-1.5">
        {OPTIONS.map((o) => {
          const on = (pending ?? chosen) === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={DATA_PREFERENCE_LABEL[o.key]}
              disabled={pending !== null}
              onClick={() => choose(o.key)}
              className={cn(
                "min-w-0 rounded-control border px-2 py-1.5 text-start text-xs disabled:cursor-wait",
                on ? "border-primary bg-primary-soft text-primary" : "border-border text-ink hover:bg-surface"
              )}
            >
              <span className="block font-medium">{o.title}</span>
              <span className={cn("block truncate", on ? "text-primary" : "text-muted")}>{o.caption}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted">{pending !== null ? `Switching to ${DATA_PREFERENCE_LABEL[pending]}…` : nowLine(source.kind, source.kind === "demo" && source.rehearsal === true, inFrame, urlOverride(window.location.search))}</p>
    </fieldset>
  );
}

/** On every screen while the presenter rehearses inside Kissflow on local demo data. */
export function RehearsalChip({ className, shortOnPhone = false }: { className?: string; shortOnPhone?: boolean }) {
  const source = useDataSource();
  if (source.kind !== "demo" || source.rehearsal !== true) return null;
  return (
    <StatusChip tone="attention" icon={<FlaskConical />} className={className}>
      {shortOnPhone ? (
        <>
          <span className="sm:hidden" aria-hidden>
            Rehearsal
          </span>
          <span className="max-sm:sr-only">Rehearsal: local demo data</span>
        </>
      ) : (
        "Rehearsal: local demo data"
      )}
    </StatusChip>
  );
}

/** The phone shell's form of the chip: a thin strip under the header, where the title row has no room for it. */
export function RehearsalStrip() {
  const source = useDataSource();
  if (source.kind !== "demo" || source.rehearsal !== true) return null;
  return (
    <div className="flex shrink-0 items-center border-b border-attention/40 bg-attention-soft px-4 py-1">
      <RehearsalChip />
    </div>
  );
}
