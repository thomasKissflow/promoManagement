// Test-only (never imported by the app): the demo and the Kissflow services the shared suites run on
// (contract-suite.ts, activity-suite.ts). The Kissflow services run over the simulated Kissflow, seeded from the same
// seed world through the forward map, as the seeding run leaves the live app.
import type { World } from "@/domain/types";
import { memoryStore, type KeyValueStore } from "@/lib/storage";
import { DEMO_DESIGN_NOW, SEED_VERSION } from "@/seed/constants";
import { buildSeedWorld } from "@/seed/world";
import type { Services } from "./contracts";
import { createDemoServices } from "./demo";
import { SNAPSHOT_KEY } from "./demo/store";
import { createFakeKissflow, type FakeKissflow, type FakeOptions, type FakeSnapshot } from "./kissflow/fakeTransport";
import { hydrate, noSeriesCache, type Hydrated } from "./kissflow/hydrate";
import { createKissflowServices, type KissflowServices } from "./kissflow/index";

export interface TestServices extends Services {
  debugWorld(): World;
}

export interface ServicesFactory {
  name: string;
  /** Fresh services on the seed world at `now` (default: the design instant), world offset 0. */
  make(now?: string): TestServices;
  /** Fresh services on a changed seed world (e.g. people with their own Kissflow users, for the M2 hand-off). */
  makeWith(patch: (w: World) => void, now?: string): TestServices;
  /** The saved state opened again at another time: the demo's storage, or a fresh read of Kissflow. */
  reopen(svc: TestServices, now: string): Promise<TestServices>;
  /** Reset restores the seed (demo); the Kissflow services re-read Kissflow instead, where nothing is deleted. */
  resetRestoresSeed: boolean;
  /** Rows the backend holds in its activity log (Kissflow: PG Activity Log), when there is a backend. */
  storedActivityCount?(svc: TestServices): number;
}

const clockAt = (now: string) => ({ now: () => Date.parse(now), worldOffsetMs: 0 });

export function demoFactory(): ServicesFactory {
  const storages = new WeakMap<object, KeyValueStore>();
  const open = (now: string, storage: KeyValueStore) => {
    const svc = createDemoServices({ clock: clockAt(now), storage });
    storages.set(svc, storage);
    return svc;
  };
  return {
    name: "demo",
    resetRestoresSeed: true,
    make: (now = DEMO_DESIGN_NOW) => open(now, memoryStore()),
    makeWith(patch, now = DEMO_DESIGN_NOW) {
      // The demo store lays a saved snapshot over the seed: save the changed collections as one.
      const w = buildSeedWorld();
      patch(w);
      const storage = memoryStore();
      storage.set(SNAPSHOT_KEY, JSON.stringify({ version: SEED_VERSION, offsetMs: 0, collections: w }));
      return open(now, storage);
    },
    reopen: async (svc, now) => open(now, storages.get(svc) ?? memoryStore())
  };
}

export interface KissflowFactory extends ServicesFactory {
  fakeOf(svc: TestServices): FakeKissflow;
}

/** The Kissflow services over a simulated Kissflow (D22 applied by default: the target configuration). */
export function kissflowFactory(opts: FakeOptions = { d22Applied: true }): KissflowFactory {
  const fakes = new WeakMap<object, FakeKissflow>();
  let template: FakeSnapshot | null = null;
  const seeded = (): FakeKissflow => {
    const fake = createFakeKissflow({ ...opts });
    if (template === null) {
      fake.seedWorld(buildSeedWorld());
      template = fake.snapshot();
    } else fake.restore(template);
    return fake;
  };
  const build = (fake: FakeKissflow, hydrated: Hydrated, now: string): KissflowServices => {
    const svc = createKissflowServices({ transport: fake, hydrated, clock: clockAt(now) });
    fakes.set(svc, fake);
    return svc;
  };
  return {
    name: "Kissflow",
    resetRestoresSeed: false,
    make(now = DEMO_DESIGN_NOW) {
      const fake = seeded();
      const hydrated: Hydrated = { world: buildSeedWorld(), ids: fake.idMap(), flows: [], warnings: [], integrity: [], offsetMs: 0, ms: 0, loadedAt: now };
      return build(fake, hydrated, now);
    },
    makeWith(patch, now = DEMO_DESIGN_NOW) {
      const world = buildSeedWorld();
      patch(world);
      const fake = createFakeKissflow({ ...opts });
      fake.seedWorld(world);
      const hydrated: Hydrated = { world, ids: fake.idMap(), flows: [], warnings: [], integrity: [], offsetMs: 0, ms: 0, loadedAt: now };
      return build(fake, hydrated, now);
    },
    async reopen(svc, now) {
      const fake = fakes.get(svc) as FakeKissflow;
      return build(fake, await hydrate(fake, { offsetMs: 0, cache: noSeriesCache }), now);
    },
    storedActivityCount: (svc) => (fakes.get(svc) as FakeKissflow).rows("activityLog").length,
    fakeOf: (svc) => fakes.get(svc) as FakeKissflow
  };
}
