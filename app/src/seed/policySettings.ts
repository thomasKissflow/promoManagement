// Configuration seed: PG Policy keys for timers and switches (design v2 §3.6), one row per key from
// CONFIG_POLICY_DEFAULTS. Timer defaults are assumptions until a customer confirms them (D36).
import { CONFIG_POLICY_DEFAULTS, LOCKED_POLICY_KEYS, type PolicyGroup, type PolicyKey, type PolicySetting } from "@/domain/types";

type Meta = [label: string, group: PolicyGroup, unit: string | null, note: string, flags?: { assumption?: boolean; locked?: boolean }];

const META: Record<PolicyKey, Meta> = {
  "routing.preset": ["Approval preset", "routing", null, "Which approval rules apply: Reference, Governed (default), Lean or Custom"],
  "sla.approvalDays": ["Approval deadline per level", "timers", "days", "After this, the level moves to its overdue twin with the escalation approver", { assumption: true }],
  "sla.escalateToSecondary": ["Escalate overdue approvals", "timers", null, "Overdue twins add the escalation approver"],
  "proof.graceDays": ["Proof grace after the end date", "timers", "days", "Proof_Due_Date = end date + this", { assumption: true }],
  "exec.autoConfirmAtStart": ["Confirm execution at the start date", "timers", null, "The Deadline Shepherd moves approved activities into execution on their start date"],
  "deduction.claimWindowDays": ["Deduction claim window", "timers", "days", "Unclaimed deduction remainders are force-submitted after this", { assumption: true }],
  "deduction.claimerPositions": ["Who may claim a deduction", "routing", null, "Positions of levels 1–3 by default"],
  "draft.retireAfterDays": ["Retire drafts after", "timers", "days", "Old drafts are retitled [RETIRED]; nothing is deleted", { assumption: true }],
  "change.windowDays": ["Change request window", "timers", "days", "How long before the start date a revision may still be raised", { assumption: true }],
  "cancel.duringCampaignLevel": ["Cancellation during the campaign", "cancellation", "level", "Approved at this level of record, with the fallback chain"],
  "cancel.approverLevel": ["Cancellation approver", "cancellation", "level", "Level of record that approves a cancellation, with the fallback chain"],
  "cancel.allowAfterProof": ["Allow cancelling after proof", "cancellation", null, "Off: cancel after proof or posting is not allowed (D36)"],
  "retro.approvalLevels": ["Retroactive activity levels", "routing", "levels", "Fast lane for activities created from deductions (D28)"],
  "retro.capPct": ["Retroactive cap", "routing", "% of the deduction", "A retroactive activity cannot claim more than this share of its deduction"],
  "envelope.gate": ["Envelope gate", "finance", null, "Advisory: the envelope bar warns but never blocks submit"],
  "fund.moduleEnabled": ["Principal fund module", "finance", null, "Off: the posting fund check is NA and recovery always uses a debit note"],
  "routing.noMatch": ["When no approver is found", "routing", null, "Block (default), Fallback position, or Skip (Reference preset only, with a warning) (D33)"],
  "routing.fallbackPosition": ["Fallback position", "routing", null, "Resolved with the same steps when no approver is found and the mode is Fallback"],
  "routing.sod": ["Segregation of duties", "routing", null, "Next candidate: the initiator and anyone holding another level are skipped, by PG Person identity"],
  "routing.escalationFallback": ["Escalation fallback", "routing", null, "When no escalation row matches: next level's approver, then the fallback position, then the Admin queue"],
  "finance.assignment": ["Finance step assignment", "finance", null, "Role queue with a directory-preferred reviewer (D36)"],
  "settler.mayCompleteFinanceReview": ["Settler may complete finance review", "finance", null, "Within its confidence and value limits (D29)"],
  "settler.mayApprovePosting": ["Settler may approve posting", "finance", null, "Posting approval always stays human (D29)"],
  "agreement.endAtFiscalYearEnd": ["Agreements end at fiscal year end", "agreements", null, "Off: agreements keep their own end date"],
  "agreement.principalApproval": ["Principal approval of agreements", "agreements", null, "If the principal has workspace access"],
  "rebate.autoCreateLimit": ["Rebate Accruer limit", "agreements", "AED", "Above this the accruer escalates to Commercial Finance"],
  "erp.postingDelay": ["ERP posting delay", "finance", null, "Simulated ERP posts at the next catch-up"],
  "erp.statusConvention.activity": ["Activity ERP status convention", "finance", null, "Report the level now pending"],
  "erp.statusConvention.agreement": ["Agreement ERP status convention", "finance", null, "Report the last level approved"],
  "notify.customerOnCancelDuringCampaign": ["Tell the customer about a cancellation", "notifications", null, "When an activity is cancelled during its campaign"],
  "bulk.allowStepJump": ["Bulk step jump", "imports", null, "Off and not built: no backdoor to move items between steps"]
};

export const policySettings: PolicySetting[] = (Object.keys(CONFIG_POLICY_DEFAULTS) as PolicyKey[]).map((key) => {
  const [label, group, unit, note, flags] = META[key];
  return { id: `pol-${key.replace(/\./g, "-")}`, key, value: CONFIG_POLICY_DEFAULTS[key], label, group, unit, assumption: flags?.assumption ?? false, locked: LOCKED_POLICY_KEYS.has(key) || (flags?.locked ?? false), note };
});
