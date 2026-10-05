// Typed reads of the configuration policy keys (design v2 §3.6). A key with no row falls back to the shipped default.
import { CONFIG_POLICY_DEFAULTS, type PolicyKey, type PolicySetting, type PolicyValues } from "@/domain/types";

export function settingValue<K extends PolicyKey>(settings: readonly PolicySetting[], key: K): PolicyValues[K] {
  const row = settings.find((s) => s.key === key);
  return (row === undefined ? CONFIG_POLICY_DEFAULTS[key] : row.value) as PolicyValues[K];
}
