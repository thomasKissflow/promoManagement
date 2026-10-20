// The D62 gate (as amended by D95): the compatibility map is gone, and no screen, engine, agent or shell module reads
// the legacy stage / status a promotion carries. Where an activity stands comes from its stage code (stagePredicates.ts).
// The legacy pair survives as one projection, services/legacyStage.ts, imported only by the modules that D95 lists.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../..");
const APP = path.resolve(SRC, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const rel = (f: string) => path.relative(APP, f);

/** Reads of the legacy pair by its words: the legacy-only statuses and stages, and the retired tables and names. */
const LEGACY_READ = [
  /\.status\s*[!=]==\s*"(pending_funds|pending_authority|sent_back)"/,
  /\.stage\s*[!=]==\s*"(proposal|budget|build|approve|publish|readiness|execute|claim|settle|closed)"/,
  /\b(PROMOTION_STAGES|COMMITTING_STATUSES|PHASE_OF_STAGE|STAGE_COMPAT|legacyStageStatus|stageCodeForLegacy|syncLegacyStage|legacyMatchesStage|activityStageCode)\b/,
  /(?<![A-Z_])STATUS_LABEL\[(p|x|promotion|promo)\.status\]/
];

describe("the D62 gate: stage codes everywhere, the legacy pair in one place (D95)", () => {
  const readers = ["screens", "domain/engines", "agents", "shell", "app", "copilot"].flatMap((d) => {
    const dir = path.join(SRC, d);
    try {
      return sources(dir);
    } catch {
      return [];
    }
  });
  it("finds the screens, engines and agents", () => {
    expect(readers.some((f) => f.endsWith("stagePredicates.ts"))).toBe(true);
    expect(readers.length).toBeGreaterThan(100);
  });
  it("no screen, engine, agent or shell module reads the legacy stage or status", () => {
    const hits = readers.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .flatMap((line, i) => (LEGACY_READ.some((re) => re.test(line)) ? [`${rel(f)}:${i + 1}: ${line.trim()}`] : []))
    );
    expect(hits).toEqual([]);
  });
  it("the compatibility map module is gone", () => {
    expect(() => statSync(path.join(SRC, "domain/engines/stageCompat.ts"))).toThrow();
  });
  it("only the modules D95 lists import the legacy projection", () => {
    const all = [...sources(SRC), ...sources(path.join(APP, "scripts"))];
    const importers = all.filter((f) => /from\s+["'](?:\.\.?\/)+(?:src\/services\/)?legacyStage["']/.test(readFileSync(f, "utf8"))).map(rel).sort();
    expect(importers).toEqual([
      "scripts/kf-rebase.ts", "src/services/demo/store.ts", "src/services/demo/writes-activity.ts", "src/services/demo/writes-agents.ts", "src/services/demo/writes-change.ts", "src/services/demo/writes-deduction.ts",
      "src/services/demo/writes-field.ts", "src/services/demo/writes-finance.ts", "src/services/kissflow/inverse.ts"
    ]);
  });
  it("no legacy write moves a trade activity (fix-1): followLegacyWrite and the legacy promotion writes are gone, and the services gate on stage codes", () => {
    const all = [...sources(SRC), ...sources(path.join(APP, "scripts"))].filter((f) => !f.endsWith("stageGate.test.ts"));
    expect(all.filter((f) => /\bfollowLegacyWrite\b/.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
    expect(all.filter((f) => /\.promotions\.(submit|approveFunds|approveAuthority|sendBack|reject|advance)\(/.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
    const services = sources(path.join(SRC, "services")).filter((f) => !/testkit|contract\.ts$/.test(f));
    const gate = /\b(?:p|promo|promotion)\.(?:status\s*[!=]==\s*"(?:pending_funds|pending_authority|sent_back)"|stage\s*[!=]==\s*"(?:proposal|budget|build|approve|publish|readiness|execute|claim|settle|closed)")/;
    expect(services.filter((f) => gate.test(readFileSync(f, "utf8"))).map(rel)).toEqual([]);
  });
});
