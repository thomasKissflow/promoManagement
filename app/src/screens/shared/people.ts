// Names for ids and actors. Agents are visible actors, not people (D6).
import { AGENTS, type Actor, type Person } from "@/domain/types";

export function personName(people: readonly Person[], id: string | null): string {
  if (id === null) return "Unknown";
  return people.find((p) => p.id === id)?.name ?? id;
}

export function actorName(people: readonly Person[], actor: Actor): string {
  return actor.kind === "agent" ? AGENTS[actor.agent].name : personName(people, actor.personId);
}
