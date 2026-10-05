import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FastForward, FlaskConical, Info, PanelBottom, Presentation, RotateCcw, Undo2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useSession } from "@/app/session";
import { reanchorWarning } from "@/dev/dataPage.logic";
import { cn } from "@/lib/cn";
import { errorMessage } from "@/lib/errors";
import { readStored, writeStored } from "@/lib/storage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { fastForwardIntoAct9 } from "@/screens/shared/fieldActivity.logic";
import { fastForwardToPrincipalDispute, sideKamMessage } from "@/screens/shared/sideTrip.logic";
import { useDemoClock, useServices } from "@/services/provider";
import { applyPreference } from "@/services/source";
import { Button } from "@/ui/Button";
import { StatusChip } from "@/ui/StatusChip";
import { DataSourceSwitch } from "./DataSourceSwitch";
import { act9Message, GUIDED_STEPS, guidedKey, isAt, landsOn, neighbour, progressOf, SIDE_STEPS, STORY_STEPS, stepIndex, targetPath, type GuidedStep } from "./guided.logic";
import { GUIDED_SCENES, type GuidedScene } from "./guidedSteps";

const OPEN_KEY = "pg.guided.open";
const STEP_KEY = "pg.guided.step";
/** From here the full guide docks beside the app; below it, it opens as a bottom sheet. */
const WIDE_QUERY = "(min-width: 1024px)";
/**
 * From here the dock can stay open beside the page: the page keeps the 1,048px it has at 1280 without the guide. Below
 * it the screens' own breakpoints would squeeze under the dock, so Go folds the guide back into the bar under the page.
 */
const ROOMY_QUERY = "(min-width: 1600px)";
/** The bar's height: the app shells size themselves to the rest of the screen through --app-vh. */
const barVars = (rem: number) => ({ "--app-vh": `calc(100dvh - ${rem}rem - env(safe-area-inset-bottom, 0px))` }) as CSSProperties;

interface GuidedContextValue {
  open: boolean;
  toggle: () => void;
  /** The shell folds its rail while the full guide is docked beside a screen narrower than 1600px. */
  foldRail: boolean;
}

const GuidedContext = createContext<GuidedContextValue | null>(null);

/** The presenter's guide, or null for a real user (the button, the bar and the dock never render for them). */
export function useGuided(): GuidedContextValue | null {
  return useContext(GuidedContext);
}

/** Wraps every route. A real user gets the app untouched; the presenter gets the guided demo with it. */
export function GuidedFrame({ children }: { children: ReactNode }) {
  const { presenter } = useSession();
  return presenter ? <GuidedHost>{children}</GuidedHost> : <>{children}</>;
}

type RunNote = { tone: "proof" | "attention" | "critical"; text: string; stepId: string | null };

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest("input, textarea, select, [role='menu'], [role='listbox'], [role='combobox']") !== null;
}

/**
 * Two forms. Expanded, the full guide (every step, its talking point, Reset demo) docks beside the app on a wide screen
 * or opens as a bottom sheet on a narrow one. Collapsed, a bar under the page carries the current step, its talking point
 * and Previous/Next without taking any width. Go collapses the guide unless the screen has room for the dock.
 */
function GuidedHost({ children }: { children: ReactNode }) {
  const wide = useMediaQuery(WIDE_QUERY);
  const roomy = useMediaQuery(ROOMY_QUERY);
  const navigate = useNavigate();
  const services = useServices();
  const clock = useDemoClock();
  const [open, setOpenState] = useState(() => readStored(OPEN_KEY) === "1");
  const [expanded, setExpanded] = useState(true);
  const [index, setIndexState] = useState(() => stepIndex(readStored(STEP_KEY)));
  const [running, setRunning] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState<RunNote | null>(null);
  const [resetting, setResetting] = useState(false);

  const setOpen = useCallback((v: boolean) => {
    setOpenState(v);
    writeStored(OPEN_KEY, v ? "1" : "0");
    setExpanded(true);
  }, []);
  const setIndex = useCallback((i: number) => {
    setIndexState(i);
    writeStored(STEP_KEY, GUIDED_STEPS[i].id);
  }, []);

  const busy = running !== null || resetting;
  const go = useCallback(
    async (i: number) => {
      const step = GUIDED_STEPS[i];
      setIndex(i);
      setNote(null);
      if (step.action === "side-kam-fast-forward") {
        setRunning({ done: 0, total: 0 });
        try {
          const outcome = await fastForwardToPrincipalDispute(services);
          setNote({ ...sideKamMessage(outcome), stepId: step.id });
        } catch (e) {
          setNote({ tone: "critical", text: `Not saved: ${errorMessage(e)}`, stepId: step.id });
        } finally {
          setRunning(null);
        }
      }
      if (step.action === "act9-fast-forward") {
        setRunning({ done: 0, total: 0 });
        try {
          const outcome = await fastForwardIntoAct9(services, clock, (done, total) => setRunning({ done, total }));
          setNote({ ...act9Message(outcome), stepId: step.id });
        } catch (e) {
          setNote({ tone: "critical", text: `Not saved: ${errorMessage(e)}`, stepId: step.id });
        } finally {
          setRunning(null);
        }
      }
      navigate(targetPath(step.target));
      if (!roomy) setExpanded(false);
    },
    [clock, navigate, roomy, services, setIndex]
  );
  const move = useCallback(
    (dir: 1 | -1) => {
      const next = neighbour(index, dir);
      if (next !== null && !busy) void go(next);
    },
    [busy, go, index]
  );
  const reset = useCallback(async () => {
    setResetting(true);
    setNote(null);
    try {
      await services.reset();
      clock.reset();
      setIndex(0);
      navigate(targetPath(GUIDED_STEPS[0].target));
      setNote({ tone: "proof", text: "Demo reset: the starting data is back, the clock is on real time and the guide is at Act 1.", stepId: null });
    } catch (e) {
      setNote({ tone: "critical", text: `Not reset: ${errorMessage(e)}`, stepId: null });
    } finally {
      setResetting(false);
    }
  }, [clock, navigate, services, setIndex]);

  // On live Kissflow data nothing is reset (nothing there is ever deleted): the guide and the clock start over only.
  const restartGuide = useCallback(() => {
    setNote(null);
    clock.reset();
    setIndex(0);
    navigate(targetPath(GUIDED_STEPS[0].target));
    setNote({ tone: "attention", text: "The guide is back at Act 1 and the clock is on real time. The live Kissflow data is unchanged: what was done during the demo stays.", stepId: null });
  }, [clock, navigate, setIndex]);

  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const key = guidedKey({ key: e.key, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, typing: isTyping(e.target) });
      if (key === null || (key !== "toggle" && !open)) return;
      e.preventDefault();
      if (key === "toggle") toggle();
      else move(key === "next" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, open, toggle]);

  const docked = open && wide && expanded;
  const barred = open && !docked;
  const ctx = useMemo<GuidedContextValue>(() => ({ open, toggle, foldRail: docked && !roomy }), [docked, open, roomy, toggle]);
  const panel: PanelProps = { index, busy, running, note, resetting, live: services.kind === "kissflow", onGo: (i) => void go(i), onMove: move, onReset: () => void reset(), onRestartGuide: restartGuide, worldOffsetMs: clock.worldOffsetMs };
  const close = <IconButton label="Close the guided demo" onClick={() => setOpen(false)} icon={<X />} />;
  return (
    <GuidedContext.Provider value={ctx}>
      {/* The wrappers are display: contents while the guide is closed, so the app lays out exactly as it does for a real user. */}
      <div className={docked ? "flex h-dvh" : open ? "flex h-dvh flex-col" : "contents"}>
        <div data-guided-pane className={open ? "relative min-h-0 min-w-0 flex-1 overflow-y-auto" : "contents"} style={barred ? barVars(wide ? 4.5 : 3.5) : undefined}>
          {children}
        </div>
        {docked && (
          <aside aria-label="Guided demo" className="flex h-dvh w-80 shrink-0 flex-col border-s border-border bg-bg">
            <GuidedPanel
              {...panel}
              headerAction={
                <>
                  <IconButton label="Fold into the bar" onClick={() => setExpanded(false)} icon={<PanelBottom />} />
                  {close}
                </>
              }
            />
          </aside>
        )}
        {barred && <GuidedBar {...panel} wide={wide} expanded={expanded} onExpand={() => setExpanded(true)} onClose={() => setOpen(false)} />}
      </div>
      {open && !wide && (
        <Dialog.Root open={expanded} onOpenChange={setExpanded}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-[14px] border-t border-border bg-bg pb-[env(safe-area-inset-bottom)] shadow-popover outline-none">
              <Dialog.Title className="sr-only">Guided demo</Dialog.Title>
              <GuidedPanel {...panel} headerAction={<IconButton label="Fold into the bar" icon={<ChevronDown />} onClick={() => setExpanded(false)} />} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </GuidedContext.Provider>
  );
}

interface PanelProps {
  index: number;
  busy: boolean;
  running: { done: number; total: number } | null;
  note: RunNote | null;
  resetting: boolean;
  /** The Kissflow services are live: Reset cannot restore anything, so it says so and offers Rehearsal. */
  live: boolean;
  onGo: (i: number) => void;
  onMove: (dir: 1 | -1) => void;
  onReset: () => void;
  onRestartGuide: () => void;
  worldOffsetMs: number;
}

const IconButton = ({ label, icon, onClick, disabled }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="inline-flex size-8 shrink-0 items-center justify-center rounded-control text-muted hover:bg-surface hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4">
    {icon}
  </button>
);

const NOTE_TONE: Record<RunNote["tone"], string> = {
  proof: "border-proof/25 bg-proof-soft text-proof",
  attention: "border-attention/40 bg-attention-soft text-attention-ink",
  critical: "border-critical/25 bg-critical-soft text-critical-ink"
};

function RunStatus({ running, note }: { running: PanelProps["running"]; note: RunNote | null }) {
  if (running !== null) {
    return (
      <p role="status" className="flex items-center gap-1.5 text-xs text-muted tabular-nums">
        <FastForward className="size-3.5 shrink-0 text-primary" aria-hidden />
        {running.total === 0 ? "Moving the demo clock into the Ramadan window…" : `Writing simulated field activity · ${running.done} of ${running.total}`}
      </p>
    );
  }
  if (note === null) return null;
  return (
    <p role="status" className={cn("rounded-control border px-2 py-1.5 text-xs", NOTE_TONE[note.tone])}>
      {note.text}
    </p>
  );
}

/** The guide itself, docked on a wide screen and in the bottom sheet on a narrow one. */
function GuidedPanel({ index, busy, running, note, resetting, live, onGo, onMove, onReset, onRestartGuide, worldOffsetMs, headerAction }: PanelProps & { headerAction: ReactNode }) {
  const current = GUIDED_STEPS[index];
  const progress = progressOf(current);
  const warning = reanchorWarning(worldOffsetMs);
  const [confirming, setConfirming] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [index]);
  const prev = neighbour(index, -1);
  const next = neighbour(index, 1);
  const story = GUIDED_SCENES.filter((s) => s.kind !== "side");
  const side = GUIDED_SCENES.filter((s) => s.kind === "side");
  const renderScene = (scene: GuidedScene) => (
    <SceneItem key={scene.id} scene={scene} index={index} busy={busy} peek={peek} onPeek={setPeek} onGo={onGo} currentRef={currentRef} running={running} note={note} />
  );
  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
        <Presentation className="size-4 shrink-0 text-primary" aria-hidden />
        <h2 className="whitespace-nowrap text-md font-semibold">Guided demo</h2>
        <span className="ms-auto" />
        {headerAction}
      </header>
      <div className="shrink-0 space-y-2 border-b border-border px-4 py-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate tabular-nums" aria-live="polite">
            <span className="font-medium">{progress.label}</span>
            <span className="text-muted"> · {current.story ? current.scene.label : "off the story path"}</span>
          </span>
          <StatusChip tone="primary">Presenter only</StatusChip>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-surface" aria-hidden>
          <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out-quart", current.story ? "bg-primary" : "bg-muted")} style={{ width: `${(progress.value / progress.max) * 100}%` }} />
        </div>
        {warning !== null && (
          <p role="status" className="flex flex-wrap items-center gap-1.5 text-xs">
            <StatusChip tone="attention">Re-anchor</StatusChip>
            {warning}
          </p>
        )}
        {note !== null && note.stepId === null && <RunStatus running={null} note={note} />}
        <DataSourceSwitch className="pt-1" />
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto pb-3">
        <section aria-label="Storyline">
          <h3 className="px-4 pb-1 pt-3 text-xs font-medium text-muted">Storyline · {STORY_STEPS.length} steps</h3>
          <ol>{story.map(renderScene)}</ol>
        </section>
        <section aria-label="Side trips" className="mt-2 border-t border-border">
          <h3 className="px-4 pb-1 pt-3 text-xs font-medium text-muted">Side trips for questions · {SIDE_STEPS.length}</h3>
          <ol>{side.map(renderScene)}</ol>
        </section>
      </div>
      <footer className="shrink-0 space-y-2 border-t border-border p-3">
        {confirming && live ? (
          <section aria-label="Live Kissflow data can't be reset" className="space-y-2">
            <p className="text-sm">
              <span className="font-medium">Live Kissflow data can't be reset.</span> Nothing in Kissflow is ever deleted, so what was done during the demo stays there. To rehearse with data you can reset, switch to Rehearsal (local demo data).
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon={<FlaskConical />} onClick={() => applyPreference("rehearsal")}>
                Switch to rehearsal
              </Button>
              <Button
                size="sm"
                icon={<Undo2 />}
                onClick={() => {
                  onRestartGuide();
                  setConfirming(false);
                }}
              >
                Restart the guide only
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </section>
        ) : confirming ? (
          <section aria-label="Reset the demo?" className="space-y-2">
            <p className="text-sm">
              <span className="font-medium">Reset the demo?</span> Every change made during the demo is cleared, the clock goes back to real time and the guide returns to Act 1.
            </p>
            <div className="flex gap-2">
              <Button
                variant="danger"
                size="sm"
                icon={<RotateCcw />}
                loading={resetting}
                onClick={() => {
                  onReset();
                  setConfirming(false);
                }}
              >
                Reset demo
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </section>
        ) : (
          <>
            <p className="truncate text-xs text-muted">{next === null ? "This is the last step." : `Up next: ${GUIDED_STEPS[next].heading}`}</p>
            <div className="flex gap-2">
              <Button size="sm" icon={<ChevronLeft className="rtl:rotate-180" />} disabled={prev === null || busy} aria-label={prev === null ? "Previous" : `Previous: ${GUIDED_STEPS[prev].heading}`} onClick={() => onMove(-1)}>
                Previous
              </Button>
              <Button size="sm" variant="primary" className="flex-1" disabled={next === null || busy} aria-label={next === null ? "Next" : `Next: ${GUIDED_STEPS[next].heading}`} onClick={() => onMove(1)}>
                Next
                <ChevronRight className="rtl:rotate-180" aria-hidden />
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <Button size="sm" variant="ghost" icon={<RotateCcw />} disabled={busy} onClick={() => setConfirming(true)}>
                Reset demo…
              </Button>
              <span className="hidden text-[11px] text-muted lg:inline">
                <kbd className="rounded-[4px] border border-border px-1 font-mono">G</kbd> show or hide · <kbd className="rounded-[4px] border border-border px-1 font-mono">[</kbd> <kbd className="rounded-[4px] border border-border px-1 font-mono">]</kbd> step
              </span>
            </div>
          </>
        )}
      </footer>
    </>
  );
}

function SceneItem({
  scene, index, busy, peek, onPeek, onGo, currentRef, running, note
}: {
  scene: GuidedScene;
  index: number;
  busy: boolean;
  peek: string | null;
  onPeek: (id: string | null) => void;
  onGo: (i: number) => void;
  currentRef: RefObject<HTMLLIElement | null>;
  running: PanelProps["running"];
  note: RunNote | null;
}) {
  const steps = GUIDED_STEPS.filter((s) => s.scene.id === scene.id);
  const inScene = steps.some((s) => s.index === index);
  return (
    <li className="px-2 pt-2">
      <div className="flex items-baseline gap-2 px-2">
        {scene.kind !== "side" && <span className={cn("shrink-0 text-xs font-semibold tabular-nums", inScene ? "text-primary" : "text-muted")}>{scene.label}</span>}
        <span className="min-w-0 flex-1 text-sm font-medium">{scene.title}</span>
        {scene.optional && scene.kind !== "side" && <span className="shrink-0 text-xs text-muted">optional</span>}
        {scene.time !== null && <span className="shrink-0 text-xs tabular-nums text-muted">{scene.time}</span>}
      </div>
      <ol className="mt-1 space-y-1">
        {steps.map((step) => (
          <BeatItem key={step.id} step={step} multi={steps.length > 1} current={step.index === index} busy={busy} open={step.index === index || peek === step.id} onPeek={onPeek} onGo={onGo} itemRef={step.index === index ? currentRef : undefined} running={running} note={note} />
        ))}
      </ol>
    </li>
  );
}

function BeatItem({
  step, multi, current, busy, open, onPeek, onGo, itemRef, running, note
}: {
  step: GuidedStep;
  multi: boolean;
  current: boolean;
  busy: boolean;
  open: boolean;
  onPeek: (id: string | null) => void;
  onGo: (i: number) => void;
  itemRef?: RefObject<HTMLLIElement | null>;
  running: PanelProps["running"];
  note: RunNote | null;
}) {
  const location = useLocation();
  const here = isAt(step.target, location.pathname, location.search);
  const { who, where } = landsOn(step.target);
  const detailId = `guided-${step.id}`;
  return (
    <li ref={itemRef} aria-current={current ? "step" : undefined} className={cn("rounded-control border px-2 py-1.5", current ? "border-primary/35 bg-primary-soft/50" : "border-transparent hover:bg-surface")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {multi && <p className="text-sm font-medium">{step.name}</p>}
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs">
            <span className="min-w-0 truncate">{who}</span>
            {here && <StatusChip tone="primary">You are here</StatusChip>}
          </p>
          <p className="truncate text-xs text-muted">{where}</p>
        </div>
        <Button size="sm" variant={current ? "primary" : "secondary"} disabled={busy} loading={current && running !== null} aria-label={`Go to ${step.heading}`} onClick={() => onGo(step.index)}>
          Go
        </Button>
      </div>
      {!current && (
        <button type="button" aria-expanded={open} aria-controls={detailId} onClick={() => onPeek(open ? null : step.id)} className="mt-0.5 inline-flex items-center gap-1 rounded-control text-xs text-primary hover:underline">
          {open ? <ChevronUp className="size-3" aria-hidden /> : <ChevronDown className="size-3" aria-hidden />}
          Talking point
        </button>
      )}
      {open && (
        <div id={detailId} className="mt-1.5 space-y-1.5">
          <p className="text-sm leading-snug">{step.talkingPoint}</p>
          {step.scene.shows !== null && (
            <p className="text-xs text-muted">
              <span className="font-medium text-ink">Shows:</span> {step.scene.shows}
            </p>
          )}
          {step.action === "side-kam-fast-forward" && (
            <p className="flex gap-1.5 text-xs text-muted">
              <FastForward className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
              Go walks Chill Back to School on its own steps to Halden&apos;s pricing dispute (links, finance review, posting approval, the Simulated ERP), each step decided by its holder.
            </p>
          )}
          {step.action === "act9-fast-forward" && (
            <p className="flex gap-1.5 text-xs text-muted">
              <FastForward className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
              Go fast-forwards the demo clock into the Ramadan window and writes the simulated field activity, labelled on screen.
            </p>
          )}
          {step.note !== undefined && (
            <p className="flex gap-1.5 rounded-control border border-attention/40 bg-attention-soft px-2 py-1 text-xs text-attention-ink">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                <span className="font-medium">Presenter note:</span> {step.note}
              </span>
            </p>
          )}
          {current && (running !== null || note?.stepId === step.id) && <RunStatus running={running} note={note} />}
        </div>
      )}
    </li>
  );
}

/**
 * The collapsed guide: a bar under the page that never takes its width. On a wide screen it carries the current step,
 * where it landed and its talking point; on a narrow one the step and the indicator, and it opens the bottom sheet.
 */
function GuidedBar({ index, busy, running, note, onMove, wide, expanded, onExpand, onClose }: PanelProps & { wide: boolean; expanded: boolean; onExpand: () => void; onClose: () => void }) {
  const current = GUIDED_STEPS[index];
  const prev = neighbour(index, -1);
  const next = neighbour(index, 1);
  const { who, where } = landsOn(current.target);
  const progress = progressOf(current).label;
  const warn = note !== null && note.tone !== "proof" && (note.stepId === null || note.stepId === current.id) ? note : null;
  const status = running !== null ? (running.total === 0 ? "Moving the demo clock into the Ramadan window…" : `Writing simulated field activity · ${running.done} of ${running.total}`) : null;
  const prevLabel = prev === null ? "Previous" : `Previous: ${GUIDED_STEPS[prev].heading}`;
  const nextLabel = next === null ? "Next" : `Next: ${GUIDED_STEPS[next].heading}`;
  if (!wide) {
    const sub = status ?? warn?.text ?? `${progress} · ${who.split(" · ")[0]}`;
    return (
      <section aria-label="Guided demo" className="flex h-14 shrink-0 items-center gap-1 border-t border-border bg-bg px-1.5 pb-[env(safe-area-inset-bottom)]">
        <IconButton label={prevLabel} icon={<ChevronLeft className="rtl:rotate-180" />} disabled={prev === null || busy} onClick={() => onMove(-1)} />
        <button type="button" aria-expanded={expanded} aria-haspopup="dialog" aria-label={`Show all steps: ${current.heading}, ${sub}`} onClick={onExpand} className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-2 py-1 text-start hover:bg-surface">
          <Presentation className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{current.heading}</span>
            <span className={cn("block truncate text-xs tabular-nums", warn !== null && status === null ? "text-attention-ink" : "text-muted")}>{sub}</span>
          </span>
          <ChevronUp className="size-4 shrink-0 text-muted" aria-hidden />
        </button>
        <IconButton label={nextLabel} icon={<ChevronRight className="rtl:rotate-180" />} disabled={next === null || busy} onClick={() => onMove(1)} />
        <IconButton label="Close the guided demo" icon={<X />} onClick={onClose} />
      </section>
    );
  }
  return (
    <section aria-label="Guided demo" className="flex h-[4.5rem] shrink-0 items-center gap-3 border-t border-border bg-bg px-4">
      <Button size="sm" icon={<ChevronLeft className="rtl:rotate-180" />} disabled={prev === null || busy} aria-label={prevLabel} onClick={() => onMove(-1)}>
        Previous
      </Button>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-baseline gap-2">
          <Presentation className="size-3.5 shrink-0 self-center text-primary" aria-hidden />
          <span className="shrink-0 text-sm font-semibold">{current.heading}</span>
          <span className="min-w-0 truncate text-xs text-muted tabular-nums">
            {progress} · {who} · {where}
          </span>
        </p>
        {status !== null ? (
          <p role="status" className="mt-0.5 truncate text-xs text-muted tabular-nums">
            {status}
          </p>
        ) : warn !== null ? (
          <p role="status" className="mt-0.5 truncate text-xs text-attention-ink">
            {warn.text}
          </p>
        ) : current.note !== undefined ? (
          <>
            <p className="mt-0.5 truncate text-xs leading-snug">{current.talkingPoint}</p>
            <p className="truncate text-xs leading-snug text-attention-ink">
              <span className="font-medium">Presenter note:</span> {current.note}
            </p>
          </>
        ) : (
          <p className="mt-0.5 line-clamp-2 text-xs leading-snug">{current.talkingPoint}</p>
        )}
      </div>
      <Button size="sm" variant="primary" disabled={next === null || busy} aria-label={nextLabel} onClick={() => onMove(1)}>
        Next
        <ChevronRight className="rtl:rotate-180" aria-hidden />
      </Button>
      <IconButton label="Show all steps" icon={<ChevronUp />} onClick={onExpand} />
      <IconButton label="Close the guided demo" icon={<X />} onClick={onClose} />
    </section>
  );
}
