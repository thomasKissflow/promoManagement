// Writes from screens: useServices() inside a TanStack mutation (plan 2B Task 12). The provider invalidates the
// affected queries when the write lands, so the screen re-reads the record; `saved` drives the read-back note.
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { Services } from "@/services/contracts";
import { useServices } from "@/services/provider";

export interface Saved {
  ms: number;
  target: "demo" | "kissflow";
}

export function useWrite<I, R>(write: (s: Services, input: I) => Promise<R>) {
  const services = useServices();
  const [saved, setSaved] = useState<Saved | null>(null);
  const m = useMutation({
    mutationFn: async (input: I) => {
      const t0 = performance.now();
      const result = await write(services, input);
      return { result, ms: performance.now() - t0 };
    },
    onMutate: () => setSaved(null),
    onSuccess: ({ ms }) => setSaved({ ms, target: services.kind })
  });
  return {
    run: async (input: I): Promise<R> => (await m.mutateAsync(input)).result,
    pending: m.isPending,
    error: m.error,
    saved,
    reset: () => {
      m.reset();
      setSaved(null);
    }
  };
}
