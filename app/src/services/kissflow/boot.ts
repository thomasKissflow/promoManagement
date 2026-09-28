// Connects and hydrates for the provider: picks the transport for the data source, reads every flow with progress
// (or opens on this browser's copy of the last load and re-reads in the background, snapshot.ts), and builds the
// Kissflow services. Loaded lazily, so the demo never ships the SDK path in its first chunk.
import { hydrate, type Hydrated, type HydrateProgress } from "./hydrate";
import { createKissflowServices, type KissflowServices } from "./index";
import type { KfTransport } from "./transport";
import { connectProxy } from "./transport-proxy";
import { connectSdk } from "./transport-sdk";
import { readSnapshot, snapshotUsable, writeSnapshot } from "./snapshot";

export interface BootResult {
  services: KissflowServices;
  transport: KfTransport;
  hydrated: Hydrated;
  /** Opened from this browser's copy of the last load; a fresh read runs in the background. */
  fromSnapshot: boolean;
}

export async function bootKissflow(source: "sdk" | "proxy", opts: { clock: { now(): number; readonly worldOffsetMs: number }; onProgress: (p: HydrateProgress) => void; onTransport: (label: string) => void }): Promise<BootResult> {
  const transport = source === "sdk" ? await connectSdk() : await connectProxy();
  opts.onTransport(transport.status().label);
  const onHydrated = (h: Hydrated) => void writeSnapshot(h);
  const snap = await readSnapshot();
  if (snapshotUsable(snap, Date.now(), opts.clock.worldOffsetMs)) {
    const services = createKissflowServices({ transport, hydrated: snap.hydrated, clock: opts.clock, onHydrated });
    // The screens open on the copy; the fresh read swaps in quietly when it lands (or leaves the copy if it fails).
    void services.refresh().catch(() => false);
    return { services, transport, hydrated: snap.hydrated, fromSnapshot: true };
  }
  const hydrated = await hydrate(transport, { offsetMs: opts.clock.worldOffsetMs, onProgress: opts.onProgress });
  void writeSnapshot(hydrated);
  return { services: createKissflowServices({ transport, hydrated, clock: opts.clock, onHydrated }), transport, hydrated, fromSnapshot: false };
}
