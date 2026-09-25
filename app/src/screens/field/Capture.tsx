import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Camera, Check, CircleCheck, ImageIcon, LocateFixed, MapPin, MapPinOff, Mic, Minus, Plus, TriangleAlert } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { pagePath } from "@/app/roles";
import { useSession } from "@/app/session";
import type { Person, Store } from "@/domain/types";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Button } from "@/ui/Button";
import { ButtonLink } from "@/ui/ButtonLink";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { AiCard } from "@/ui/signature/AiCard";
import { RulesChip } from "@/ui/signature/Chips";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";
import { EvidenceCard } from "../shared/EvidenceCard";
import { Loaded } from "../shared/Loaded";
import { SavedNote } from "../shared/SavedNote";
import { useWrite } from "../shared/useWrite";
import {
  CAPTURE_KEYS, captureInput, captureView, checkSentences, completionChecklist, demoLocation, fixAtCapture, geofenceText, illustrativeChecks, ISSUE_LABEL, nextVisitId, parseUpdate, verdictsFrom,
  type CaptureFix, type CaptureView, type PhotoChecks
} from "./capture.logic";

const TONE = { pass: "proof", warn: "attention", fail: "critical" } as const;

/** The phone's location only when the browser already allows it (or when Joel asks); otherwise a labelled demo location. */
async function locate(store: Store, visitId: string, radiusM: number, ask: boolean): Promise<CaptureFix> {
  const demo = () => fixAtCapture(demoLocation(store, visitId), "demo", store, radiusM);
  if (typeof navigator === "undefined" || navigator.geolocation === undefined) return demo();
  try {
    if (!ask) {
      const perm = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
      if (perm?.state !== "granted") return demo();
    }
    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("timeout")), 8_000);
      navigator.geolocation.getCurrentPosition(
        (p) => (window.clearTimeout(timer), resolve(p)),
        (e) => (window.clearTimeout(timer), reject(e)),
        { enableHighAccuracy: true, timeout: 7_000, maximumAge: 60_000 }
      );
    });
    return fixAtCapture({ lat: pos.coords.latitude, lng: pos.coords.longitude }, "device", store, radiusM);
  } catch {
    return demo();
  }
}

function Section({ step, title, done, children, label }: { step: number; title: string; done: boolean; children: ReactNode; label: string }) {
  return (
    <section aria-label={label} className="space-y-3 rounded-panel border border-border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className={cn("grid size-6 place-items-center rounded-full text-xs tabular-nums", done ? "bg-proof-soft text-proof" : "bg-surface text-muted")} aria-hidden>
          {done ? <Check className="size-3.5" /> : step}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Toggle({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={cn("min-h-8 rounded-control border px-2.5 text-sm", pressed ? "border-primary bg-primary-soft font-medium text-primary" : "border-border hover:bg-surface")}>
      {children}
    </button>
  );
}

function GeofenceLine({ fix, storeName }: { fix: CaptureFix; storeName: string }) {
  const inside = fix.geofence.verdict === "inside";
  return (
    <p className={cn("flex items-start gap-1.5 text-sm", inside ? "text-proof" : "text-critical-ink")}>
      {inside ? <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /> : <MapPinOff className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <span className="min-w-0">
        {geofenceText(fix, storeName)} <RulesChip label="Geofence" />
      </span>
    </p>
  );
}

function PhotoStep({ v, personId, asOf, people }: { v: CaptureView; personId: string; asOf: string; people: Person[] }) {
  const [fix, setFix] = useState<CaptureFix | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [checks, setChecks] = useState<PhotoChecks>(() => illustrativeChecks(v.rangeSize));
  const [locating, setLocating] = useState(false);
  const save = useWrite((s, input: ReturnType<typeof captureInput>) => s.execution.addEvidence(input, { kind: "human", personId }));
  useEffect(() => () => void (preview !== null && URL.revokeObjectURL(preview)), [preview]);
  const saved = v.photos[0] ?? null;
  const takeShot = async (url: string | null, ask = false) => {
    setLocating(true);
    setPreview(url);
    setChecks(illustrativeChecks(v.rangeSize));
    setFix(await locate(v.store, v.visit.id, v.radiusM, ask));
    setLocating(false);
  };
  const retake = () => {
    setFix(null);
    setPreview(null);
    save.reset();
  };
  const preview5 = illustrativeChecks(v.rangeSize);
  const sentences = checkSentences(preview5, v.rangeSize);
  const aiVerdicts = verdictsFrom(preview5, v.rangeSize);

  if (saved !== null && fix === null) {
    return (
      <div className="space-y-2">
        <EvidenceCard evidence={saved} storeName={v.store.name} people={people} />
        <SavedNote saved={save.saved} error={null} />
        <p className="text-xs text-muted">Checked by you at capture; the AI photo check connects in Phase 7. The saved record uses an illustrative shelf image until photos are stored in Kissflow.</p>
        {v.visit.status !== "completed" && (
          <Button size="sm" icon={<Camera />} onClick={retake}>
            Take another photo
          </Button>
        )}
      </div>
    );
  }
  if (fix === null) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted">Photograph the gondola end from the aisle, with the price tags in view.</p>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-control bg-primary px-3 text-sm font-medium text-on-primary hover:bg-primary-hover focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary">
            <Camera className="size-4" aria-hidden /> Take photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Take a shelf photo"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void takeShot(file !== undefined ? URL.createObjectURL(file) : null);
              }}
            />
          </label>
          <Button icon={<ImageIcon />} loading={locating} onClick={() => void takeShot(null)}>
            Use illustrative photo
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-control border border-border bg-surface">
        {preview !== null ? (
          <img src={preview} alt={`Shelf photo at ${v.store.name}`} className="h-full w-full object-cover" />
        ) : (
          <ShelfIllustration seed={`capture-${v.visit.id}-${v.photos.length + 1}`} display={checks.display} priceTag={checks.promoPrice ? "promo" : "old"} brandHue={v.brandHue} />
        )}
        <StatusChip className="absolute start-2 bottom-2 bg-bg">{preview !== null ? "Stays on this phone" : "Illustrative"}</StatusChip>
      </div>
      <GeofenceLine fix={fix} storeName={v.store.name} />
      {fix.source === "demo" && (
        <Button size="sm" variant="ghost" icon={<LocateFixed />} loading={locating} onClick={() => void takeShot(preview, true)}>
          Use this phone&apos;s location
        </Button>
      )}
      <AiCard title="AI photo check" state="preview" connectsIn="Phase 7" illustrative basis="illustrative verdicts for the demo shelf">
        <ul aria-label="AI verdicts" className="flex flex-wrap gap-1.5">
          {aiVerdicts.map((x) => (
            <li key={x.check}>
              <StatusChip tone={TONE[x.state]} icon={x.state === "pass" ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}>
                {sentences[x.check]}
              </StatusChip>
            </li>
          ))}
        </ul>
      </AiCard>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Confirm what you see</legend>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm">Display present</span>
          <span className="flex gap-1.5">
            <Toggle pressed={checks.display} onClick={() => setChecks({ ...checks, display: true })}>Yes</Toggle>
            <Toggle pressed={!checks.display} onClick={() => setChecks({ ...checks, display: false })}>No</Toggle>
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm">Promoted SKUs visible</span>
          <span className="flex items-center gap-1.5">
            <Button size="sm" variant="secondary" aria-label="One fewer SKU" icon={<Minus />} disabled={checks.skusVisible <= 0} onClick={() => setChecks({ ...checks, skusVisible: checks.skusVisible - 1 })} />
            <span className="min-w-14 text-center text-sm tabular-nums" aria-live="polite">
              {checks.skusVisible} of {v.rangeSize}
            </span>
            <Button size="sm" variant="secondary" aria-label="One more SKU" icon={<Plus />} disabled={checks.skusVisible >= v.rangeSize} onClick={() => setChecks({ ...checks, skusVisible: checks.skusVisible + 1 })} />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm">Price tag</span>
          <span className="flex gap-1.5">
            <Toggle pressed={checks.promoPrice} onClick={() => setChecks({ ...checks, promoPrice: true })}>Promo price</Toggle>
            <Toggle pressed={!checks.promoPrice} onClick={() => setChecks({ ...checks, promoPrice: false })}>Old price</Toggle>
          </span>
        </div>
        <p className="text-xs text-muted">Until the AI photo check connects, these checks are yours and are saved with the photo.</p>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          icon={<Check />}
          loading={save.pending}
          onClick={() =>
            void save
              .run(captureInput(v, fix, checks, personId, asOf))
              .then(() => {
                setFix(null);
                setPreview(null);
              })
              .catch(() => undefined)
          }
        >
          Save photo
        </Button>
        <Button variant="ghost" onClick={retake}>
          Retake
        </Button>
      </div>
      <SavedNote saved={null} error={save.error} />
    </div>
  );
}

function UpdateStep({ v, personId, asOf }: { v: CaptureView; personId: string; asOf: string }) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseUpdate(text, asOf), [text, asOf]);
  const log = useWrite((s, input: { text: string; issue: ReturnType<typeof parseUpdate> }) =>
    s.execution.logUpdate(v.visit.id, { byPersonId: personId, text: input.text, issue: input.issue.issue === null ? null : { check: input.issue.issue, owner: input.issue.owner, dueAt: input.issue.dueAt } })
  );
  const closed = v.visit.status === "completed";
  return (
    <div className="space-y-3">
      {v.updates.length > 0 && (
        <ol aria-label="Updates from this visit" className="space-y-2">
          {v.updates.map((u) => (
            <li key={u.at + u.text} className="rounded-control border border-border bg-surface px-3 py-2 text-sm">
              <p>&ldquo;{u.text}&rdquo;</p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <span className="tabular-nums">{formatDateTime(u.at)}</span>
                <StatusChip>Execution update</StatusChip>
                {u.issue !== null && (
                  <StatusChip tone="critical" icon={<TriangleAlert aria-hidden />}>
                    Exception: {ISSUE_LABEL[u.issue.check].toLowerCase()}
                    {u.issue.dueAt !== null && ` · fix by ${u.issue.dueAt.slice(11, 16)}`}
                  </StatusChip>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
      {!closed && (
        <>
          <div className="space-y-1.5">
            <label htmlFor="visit-update" className="text-sm font-medium">
              What did you find?
            </label>
            <textarea
              id="visit-update"
              rows={2}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                log.reset();
              }}
              placeholder="e.g. Price tag is wrong, store manager will fix by 4 pm"
              className="w-full rounded-control border border-border bg-bg px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" icon={<Mic />} disabled aria-describedby="voice-note">
                Speak
              </Button>
              <span id="voice-note" className="text-xs text-muted">
                <StatusChip tone="ai">AI voice · preview</StatusChip> connects in Phase 10; type the update for now.
              </span>
            </div>
          </div>
          {text.trim() !== "" && (
            <div className="space-y-1 rounded-control border border-border px-3 py-2 text-sm" aria-label="What this update becomes">
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <RulesChip label="Read by rules" /> This update becomes:
              </p>
              <ul className="space-y-0.5">
                <li>An execution update on this visit, for Trade Marketing</li>
                {parsed.issue !== null && (
                  <li className="font-medium text-critical-ink">
                    An exception: {ISSUE_LABEL[parsed.issue].toLowerCase()} at {v.store.name}
                    {parsed.owner !== null && `, ${parsed.owner} to fix`}
                    {parsed.dueAt !== null && ` by ${parsed.dueAt.slice(11, 16)} today`}
                  </li>
                )}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={text.trim() === ""}
              loading={log.pending}
              onClick={() =>
                void log
                  .run({ text, issue: parsed })
                  .then(() => setText(""))
                  .catch(() => undefined)
              }
            >
              {parsed.issue !== null ? `Log update and raise the ${ISSUE_LABEL[parsed.issue].toLowerCase()}` : "Log update"}
            </Button>
            <SavedNote saved={log.saved} error={log.error} />
          </div>
        </>
      )}
      {closed && v.updates.length === 0 && <p className="text-sm text-muted">No updates were logged on this visit.</p>}
    </div>
  );
}

function Body({ v, personId, asOf, people }: { v: CaptureView; personId: string; asOf: string; people: Person[] }) {
  const closed = v.visit.status === "completed";
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const photoSaved = v.photos.length > 0;
  const items = v.tasks.map((t) => ({ label: t, done: /photo/i.test(t) ? photoSaved : ticked[t] === true }));
  const complete = useWrite((s, input: { note: string | null }) => s.execution.recordVisit(v.visit.id, { byPersonId: personId, checklist: completionChecklist(items, photoSaved), note: input.note }));
  const lastUpdate = v.updates[v.updates.length - 1]?.text ?? null;
  return (
    <div className="space-y-3 p-4">
      <header className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-semibold">{v.store.name}</h2>
          <StatusChip tone={closed ? "proof" : "primary"}>{closed ? "Done" : "To do"}</StatusChip>
        </div>
        <p className="text-sm text-muted">
          {v.promotion.name} · {v.partnerName}
        </p>
        <p className="text-xs text-muted tabular-nums">{closed && v.visit.visitedAt !== null ? `Visited ${formatDateTime(v.visit.visitedAt)}` : `Planned ${formatDateTime(v.visit.scheduledFor)}`}</p>
      </header>

      <Section step={1} label="Checklist" title={`Checklist · ${v.promotion.name}`} done={closed || items.every((i) => i.done)}>
        <ul className="space-y-1.5">
          {(closed ? v.visit.checklist : items).map((c) => {
            const auto = /photo/i.test(c.label);
            return (
              <li key={c.label}>
                <label className={cn("flex items-start gap-2 text-sm", (closed || auto) && "text-muted")}>
                  <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={c.done} disabled={closed || auto} onChange={(e) => setTicked({ ...ticked, [c.label]: e.target.checked })} />
                  <span className="min-w-0">
                    {c.label}
                    {auto && !closed && <span className="block text-xs">Ticked when the photo is saved</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section step={2} label="Shelf photo" title="Shelf photo" done={photoSaved}>
        <PhotoStep v={v} personId={personId} asOf={asOf} people={people} />
      </Section>

      <Section step={3} label="Update" title="Update" done={v.updates.length > 0}>
        <UpdateStep v={v} personId={personId} asOf={asOf} />
      </Section>

      {closed ? (
        <section aria-label="Visit complete" className="space-y-2 rounded-panel border border-proof/30 bg-proof-soft p-3">
          <p className="flex items-center gap-2 font-semibold text-proof">
            <CircleCheck className="size-4" aria-hidden /> Visit complete
          </p>
          <p className="text-sm">Trade Marketing&apos;s live status for {v.promotion.name}:</p>
          <p className="text-md font-semibold">{v.liveStatus}</p>
          <RulesChip label="Live status by rules" />
          <div className="pt-1">
            <ButtonLink to={pagePath("field", "today")}>Back to Today</ButtonLink>
          </div>
        </section>
      ) : (
        <div className="space-y-1.5">
          <Button variant="primary" className="w-full" icon={<CircleCheck />} disabled={!photoSaved} loading={complete.pending} onClick={() => void complete.run({ note: lastUpdate ?? "Visit completed on the phone" }).catch(() => undefined)}>
            Complete visit
          </Button>
          {!photoSaved && <p className="text-xs text-muted">Save the shelf photo before you complete the visit.</p>}
          <SavedNote saved={complete.saved} error={complete.error} />
        </div>
      )}
    </div>
  );
}

/** Capture / Visit (Act 9): one visit on Joel's phone. With no visit named, it opens his next visit today. */
export default function Capture({ id }: { id?: string }) {
  const slice = useWorldSlice(CAPTURE_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const personId = ROLE_PERSON[role];
  const view = useMemo(() => {
    if (slice.data === undefined) return undefined;
    const visitId = id ?? nextVisitId(slice.data, personId, asOf);
    return { visitId, v: visitId === null ? null : captureView(slice.data, visitId), people: slice.data.people };
  }, [slice.data, id, personId, asOf]);
  return (
    <Loaded
      slice={{ ...slice, data: view }}
      label="Visit"
      skeleton={
        <div className="space-y-3 p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      {({ v, visitId, people }) =>
        v === null ? (
          <div className="p-4">
            <EmptyState
              icon={<Camera />}
              title={visitId === null ? "No visit to capture" : `No visit ${visitId}`}
              body="Start a visit from Today: each planned visit opens here with its checklist, the shelf photo and your update."
              action={<ButtonLink to={pagePath("field", "today")}>Open Today</ButtonLink>}
            />
          </div>
        ) : (
          <Body key={v.visit.id} v={v} personId={personId} asOf={asOf} people={people} />
        )
      }
    </Loaded>
  );
}

