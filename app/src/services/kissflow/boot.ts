// Connects and hydrates for the provider: picks the transport for the data source, reads every flow with progress,
// and builds the Kissflow services. Loaded lazily, so the demo never ships the SDK path in its first chunk.
import { hydrate, type Hydrated, type HydrateProgress } from "./hydrate";
import { createKissflowServices, type KissflowServices } from "./index";
import type { KfTransport } from "./transport";
import { connectProxy } from "./transport-proxy";
import { connectSdk } from "./transport-sdk";

export interface BootResult {
  services: KissflowServices;
  transport: KfTransport;
  hydrated: Hydrated;
}

export async function bootKissflow(source: "sdk" | "proxy", opts: { clock: { now(): number; readonly worldOffsetMs: number }; onProgress: (p: HydrateProgress) => void; onTransport: (label: string) => void }): Promise<BootResult> {
  const transport = source === "sdk" ? await connectSdk() : await connectProxy();
  opts.onTransport(transport.status().label);
  const hydrated = await hydrate(transport, { offsetMs: opts.clock.worldOffsetMs, onProgress: opts.onProgress });
  return { services: createKissflowServices({ transport, hydrated, clock: opts.clock }), transport, hydrated };
}
