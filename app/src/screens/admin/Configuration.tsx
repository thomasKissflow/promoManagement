import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { settingValue } from "@/domain/engines";
import { CONFIG_LABELS } from "@/domain/types";
import { useAsOf } from "@/services/clock-context";
import { useDataSourceLabel, useWorldSlice } from "@/services/hooks";
import { PageSkeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { Loaded } from "../shared/Loaded";
import { ScreenHeader } from "../shared/ScreenHeader";
import { CONFIG_HUB_KEYS, CONFIG_TABS, policyChanges, tabFrom, type ConfigTab, type HubSlice, type PolicyDraft } from "./config.logic";
import { ActivityTypesTab } from "./config/ActivityTypesTab";
import { ApprovalRulesTab } from "./config/ApprovalRulesTab";
import { ChangeLogTab } from "./config/ChangeLogTab";
import { DelegationTab } from "./config/DelegationTab";
import { DirectoryTab } from "./config/DirectoryTab";
import { FinanceTab } from "./config/FinanceTab";
import { NotificationsTab } from "./config/NotificationsTab";
import { OrganisationTab } from "./config/OrganisationTab";
import { Phase2Chip } from "./config/parts";
import { PoliciesTab } from "./config/PoliciesTab";
import { StageMapTab } from "./config/StageMapTab";

function Hub({ w, asOf, tab, onTab }: { w: HubSlice; asOf: string; tab: ConfigTab; onTab: (t: ConfigTab) => void }) {
  // Unsaved policy edits live here, so switching tabs never loses them (the dirty-save pattern, §3.1).
  const [policyDraft, setPolicyDraft] = useState<PolicyDraft>({});
  const unsaved = policyChanges(w.policySettings, policyDraft).changes.length;
  useEffect(() => {
    if (unsaved === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  return (
    <Tabs value={tab} onValueChange={(v) => onTab(tabFrom(v))}>
      <div className="relative overflow-x-auto" data-scroll-x>
        <TabsList label="Configuration areas" className="min-w-max">
          {CONFIG_TABS.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label}
              {t.key === "policies" && unsaved > 0 && <span className="text-attention-ink"> ({unsaved} unsaved)</span>}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value="rules"><ApprovalRulesTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="directory"><DirectoryTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="delegation"><DelegationTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="stages"><StageMapTab w={w} /></TabsContent>
      <TabsContent value="types"><ActivityTypesTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="notifications"><NotificationsTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="finance"><FinanceTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="policies"><PoliciesTab w={w} draft={policyDraft} setDraft={setPolicyDraft} /></TabsContent>
      <TabsContent value="organisation"><OrganisationTab w={w} asOf={asOf} /></TabsContent>
      <TabsContent value="log"><ChangeLogTab w={w} /></TabsContent>
    </Tabs>
  );
}

/**
 * Admin · Configuration (rebase T1.4, design v2 §3.1): the rules the workflow will run on, edited here; promotions switch
 * to them in Phase 2 (today they route on the Authority matrix, and the hub says so). Saves go through
 * the services (writer.ts on Kissflow data), each with an activity entry; rows are retired, never deleted.
 */
export default function Configuration() {
  const dataSource = useDataSourceLabel();
  const slice = useWorldSlice(CONFIG_HUB_KEYS);
  const asOf = useAsOf();
  const [params, setParams] = useSearchParams();
  const tab = tabFrom(params.get("tab"));
  const preset = useMemo(() => (slice.data === undefined ? null : settingValue(slice.data.policySettings, "routing.preset")), [slice.data]);
  return (
    <div className="space-y-6 p-4 sm:p-6">
      <ScreenHeader
        title="Configuration"
        meta="Who approves, which levels run, what each stage is called, how money posts and when timers fire. Every save is logged; nothing is deleted."
        chips={
          <>
            <StatusChip>{dataSource}</StatusChip>
            {preset !== null && <StatusChip tone="primary">{CONFIG_LABELS.preset[preset]} preset</StatusChip>}
          </>
        }
      />
      <p className="flex flex-wrap items-center gap-2 rounded-panel border border-border bg-surface px-4 py-2.5 text-sm">
        <Phase2Chip />
        <span className="min-w-0 flex-1 basis-64 text-muted">
          The simulator, the coverage reports and the posting preview run on these rules now. Promotions submitted today still route on the{" "}
          <Link to="/admin/authority" className="font-medium text-primary hover:underline">
            Authority matrix
          </Link>
          ; Phase 2 switches submit to these rules. Masters edits apply at once.
        </span>
      </p>
      <Loaded slice={slice} label="Configuration" skeleton={<PageSkeleton />}>
        {(w) => <Hub w={w} asOf={asOf} tab={tab} onTab={(t) => setParams(t === "rules" ? {} : { tab: t }, { replace: true })} />}
      </Loaded>
    </div>
  );
}
