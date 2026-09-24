// Typed read hooks for screens. Writes: call useServices() inside a TanStack useMutation; the provider
// invalidates the affected queries when the write lands.
import { useQuery } from "@tanstack/react-query";
import type { RecordRef } from "@/domain/types";
import type { PromotionFilter, Services, SummaryScope } from "./contracts";
import { useServices } from "./provider";

type Arg<F> = F extends (arg: infer A) => unknown ? A : never;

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
