import { CONFIG_LABELS, type DisputeRoute, type NotificationRule } from "@/domain/types";
import { formatDateTime } from "@/lib/format";
import { Panel } from "@/ui/Panel";
import { StatusChip } from "@/ui/StatusChip";
import { recipientText, type HubSlice } from "../config.logic";
import { CrudPanel } from "./CrudPanel";

const L = CONFIG_LABELS;
const OUTBOX_SHOWN = 8;

function Outbox({ w }: { w: HubSlice }) {
  const recent = [...w.notificationLog].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, OUTBOX_SHOWN);
  return (
    <Panel title="Notification log" actions={<StatusChip>{w.notificationLog.length} notices</StatusChip>}>
      {recent.length === 0 ? (
        <p className="text-sm text-muted">Nothing sent yet. Every in-app notice and simulated email lands here, addressed by the rules above; no recipient is hard-coded anywhere else.</p>
      ) : (
        <ul aria-label="Latest notices" className="divide-y divide-border">
          {recent.map((n) => (
            <li key={n.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-sm">
              <span className="font-medium">{n.subject}</span>
              <span className="text-muted">to {n.recipientLabel}</span>
              <StatusChip>{L.notificationChannel[n.channel]}</StatusChip>
              <time dateTime={n.at} className="ms-auto text-xs text-muted tabular-nums">{formatDateTime(n.at)}</time>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Notification matrix and dispute routes (design v2 §3.8). */
export function NotificationsTab({ w, asOf }: { w: HubSlice; asOf: string }) {
  const rules = [...w.notificationRules].sort((a, b) => a.code.localeCompare(b.code));
  // One route per reason: a new route is offered only while a reason has none.
  const freeReason = (Object.keys(L.disputeReason) as DisputeRoute["reason"][]).find((r) => !w.disputeRoutes.some((d) => d.reason === r));
  return (
    <div className="space-y-6">
      <CrudPanel
        collection="notificationRules"
        w={w}
        asOf={asOf}
        title="Notification rules"
        noun="notification rule"
        rows={rules}
        nameOf={(r: NotificationRule) => r.code}
        retired={(r: NotificationRule) => !r.active}
        retireLabel="Switch off"
        restoreLabel="Switch on"
        retiredLabel="Show switched off"
        columns={[
          { key: "code", header: "Code", cell: (r) => <span className="font-mono text-xs">{r.code}</span> },
          {
            key: "event", header: "When",
            cell: (r) => (
              <span className="block py-1.5">
                <span className="block font-medium">{L.notificationEvent[r.event]}</span>
                <span className="block text-xs text-muted">{r.subjectEn}</span>
              </span>
            )
          },
          { key: "to", header: "Who hears", cell: (r) => <span className="text-sm">{r.recipients.map(recipientText).join(", ")}</span> },
          { key: "channel", header: "Channel", hideOnMobile: true, cell: (r) => <StatusChip>{L.notificationChannel[r.channel]}</StatusChip> },
          { key: "offset", header: "Offset", align: "end", hideOnMobile: true, cell: (r) => (r.daysOffset === 0 ? "On the event" : `${r.daysOffset > 0 ? "+" : ""}${r.daysOffset} days`) }
        ]}
        empty={{ title: "No notification rules", body: "Add a rule per event: who hears about it, how, and what the message says in English and Arabic." }}
        footnote="Recipients are roles of the item (initiator, level approvers, principal contacts…), resolved when the event happens. Email is simulated: it goes to the notification log."
        wide
      />
      <Outbox w={w} />
      <CrudPanel
        collection="disputeRoutes"
        w={w}
        asOf={asOf}
        title="Dispute routes"
        noun="dispute route"
        nameOf={(r: DisputeRoute) => r.label}
        retired={(r: DisputeRoute) => !r.active}
        retireLabel="Switch off"
        restoreLabel="Switch on"
        retiredLabel="Show switched off"
        canAdd={freeReason !== undefined}
        blankExtra={freeReason === undefined ? undefined : { reason: freeReason }}
        columns={[
          { key: "reason", header: "Reason", cell: (r) => <span className="font-medium">{L.disputeReason[r.reason]}</span> },
          { key: "category", header: "Category", hideOnMobile: true, cell: (r) => L.disputeCategory[r.category] },
          { key: "routeTo", header: "Routes to", cell: (r) => <StatusChip>{L.routeTo[r.routeTo]}</StatusChip> },
          { key: "extra", header: "Extra approval", hideOnMobile: true, cell: (r) => (r.requiresExtraApproval ? "Level 4" : "—") },
          { key: "sla", header: "SLA", align: "end", cell: (r) => `${r.slaDays} days` }
        ]}
        empty={{ title: "No dispute routes", body: "Add a route per dispute reason: who reviews it, and how fast." }}
        footnote={`One route per reason${freeReason === undefined ? " (every reason has one: edit a route to change it)" : ""}. A principal dispute goes to the review step its route names; a customer dispute's owner is set from the route. An SLA breach escalates.`}
      />
    </div>
  );
}
