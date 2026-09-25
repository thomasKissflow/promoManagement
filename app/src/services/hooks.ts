// Typed read hooks for screens. Writes: call useServices() inside a TanStack useMutation; the provider
// invalidates the affected queries when the write lands.
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { RecordRef, World } from "@/domain/types";
import { readCollection, sliceQueryKey, type ReadableKey } from "./collections";
import type { PromotionFilter, Services, SummaryScope } from "./contracts";
import { useServices } from "./provider";

type Arg<F> = F extends (arg: infer A) => unknown ? A : never;

/** The honest source label for the screens' chips: "Kissflow data" when the Kissflow services are live. */
export function useDataSourceLabel(): "Kissflow data" | "Demo data" {
  return useServices().kind === "kissflow" ? "Kissflow data" : "Demo data";
}

export function useWorldSummary(scope?: SummaryScope) {
  const s = useServices();
  return useQuery({ queryKey: ["summary", scope ?? {}], queryFn: () => s.summary(scope) });
}
export function usePromotions(filter?: PromotionFilter) {
  const s = useServices();
  return useQuery({ queryKey: ["promotions", "list", filter ?? {}], queryFn: () => s.promotions.list(filter) });
}
export function usePromotion(id: string) {
  const s = useServices();
  return useQuery({ queryKey: ["promotions", "get", id], queryFn: () => s.promotions.get(id) });
}
export function usePromotionLines(promotionId: string) {
  const s = useServices();
  return useQuery({ queryKey: ["promotions", "lines", promotionId], queryFn: () => s.promotions.lines(promotionId) });
}
export function useEnvelopes(filter?: Arg<Services["envelopes"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["envelopes", "list", filter ?? {}], queryFn: () => s.envelopes.list(filter) });
}
export function useClaims(filter?: Arg<Services["claims"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["claims", "list", filter ?? {}], queryFn: () => s.claims.list(filter) });
}
export function useClaim(id: string) {
  const s = useServices();
  return useQuery({ queryKey: ["claims", "get", id], queryFn: () => s.claims.get(id) });
}
export function useClaimLines(filter: Arg<Services["claims"]["lines"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["claims", "lines", filter], queryFn: () => s.claims.lines(filter) });
}
export function useDisputes(filter?: Arg<Services["disputes"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["disputes", "list", filter ?? {}], queryFn: () => s.disputes.list(filter) });
}
export function useClaimPacks(filter?: Arg<Services["claimPacks"]["list"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["claimPacks", "list", filter ?? {}], queryFn: () => s.claimPacks.list(filter) });
}
export function useVisits(filter?: Arg<Services["execution"]["visits"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["execution", "visits", filter ?? {}], queryFn: () => s.execution.visits(filter) });
}
export function useAgentRuns(filter?: Arg<Services["agents"]["runs"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["agents", "runs", filter ?? {}], queryFn: () => s.agents.runs(filter) });
}
export function useActivity(filter?: { recordRef?: RecordRef; limit?: number }) {
  const s = useServices();
  return useQuery({ queryKey: ["activity", "list", filter ?? {}], queryFn: () => s.activity.list(filter) });
}
export function usePeople(filter?: Arg<Services["masters"]["people"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["masters", "people", filter ?? {}], queryFn: () => s.masters.people(filter) });
}
export function useStores(filter?: Arg<Services["masters"]["stores"]>) {
  const s = useServices();
  return useQuery({ queryKey: ["masters", "stores", filter ?? {}], queryFn: () => s.masters.stores(filter) });
}

export interface WorldSlice<K extends ReadableKey> {
  /**
   * The collections, once every one of them has loaded. The object keeps its identity until a collection's data
   * changes, so screens memoise engine calls on it: one computation per world version, not per render.
   */
  data: Pick<World, K> | undefined;
  isPending: boolean;
  error: unknown;
  refetch: () => void;
}

/**
 * Whole collections for the 2C engines, which take Pick<World, …> slices (plan 2C, notes G). Each collection is
 * cached under the summary root, which every services write invalidates, so an engine-derived number never goes stale
 * after a write. A refetch with unchanged content keeps the old reference (structural sharing), so views memoised on an
 * unchanged collection do not recompute.
 */
export function useWorldSlice<K extends ReadableKey>(keys: readonly K[]): WorldSlice<K> {
  const s = useServices();
  const results = useQueries({ queries: keys.map((k) => ({ queryKey: sliceQueryKey(k), queryFn: () => readCollection(s, k) })) });
  const isPending = results.some((r) => r.isPending);
  const failed = results.find((r) => r.isError);
  const hasError = failed !== undefined;
  const parts = results.map((r) => r.data);
  // One dependency per collection (the keys are fixed at each call site, so the list length never changes).
  // Query data keeps its reference until a refetch returns different content (structural sharing).
  const data = useMemo(
    () => (isPending || hasError ? undefined : (Object.fromEntries(keys.map((k, i) => [k, parts[i]])) as Pick<World, K>)),
    [keys.join(","), isPending, hasError, ...parts]
  );
  return { data, isPending, error: failed?.error ?? null, refetch: () => results.forEach((r) => void r.refetch()) };
}
