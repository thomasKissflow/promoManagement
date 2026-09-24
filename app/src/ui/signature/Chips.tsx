import { Bot, Sigma } from "lucide-react";
import { StatusChip } from "@/ui/StatusChip";

/** Deterministic output: neutral, never AI teal (AI-CATALOGUE §0). */
export function RulesChip({ label = "Rules" }: { label?: string }) {
  return (
    <StatusChip tone="neutral" icon={<Sigma aria-hidden />}>
      {label}
    </StatusChip>
  );
}

/** An agent actor. Agents that are pure rules must not wear AI colour. */
export function AgentChip({ name, kind }: { name: string; kind: "rules" | "ai+rules" }) {
  return (
    <StatusChip tone="neutral" icon={<Bot aria-hidden />}>
      {name}
      <span className="font-normal text-muted">· {kind === "rules" ? "Rules" : "AI + rules"}</span>
    </StatusChip>
  );
}
