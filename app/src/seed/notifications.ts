// Configuration seed: the 22 default notification rules and the 8 dispute routes (design v2 §3.8).
// No recipient is hard-coded anywhere else; email is simulated and every message lands in PG Notification Log.
import type { DisputeRoute, NotificationEvent, NotificationRecipient, NotificationRule } from "@/domain/types";

type Row = [event: NotificationEvent, recipients: NotificationRecipient[], channel: NotificationRule["channel"], en: [string, string], ar: [string, string], daysOffset?: number];

const initiator: NotificationRecipient = { kind: "initiator" };
const ofRecord: NotificationRecipient = { kind: "approvers_of_record" };
const admin: NotificationRecipient = { kind: "admin" };
const customer: NotificationRecipient = { kind: "customer_contact" };
const principal = (contactRole: "trade" | "marketing" | "finance" | null): NotificationRecipient => ({ kind: "principal_contacts", contactRole });

const ROWS: Row[] = [
  ["submitted", [{ kind: "level_approvers", level: 1 }], "in_app",
    ["{{activity}} is waiting for your approval", "{{initiator}} submitted {{activity}} ({{amount}}). It is waiting for your approval at level 1."],
    ["{{activity}} بانتظار اعتمادك", "قدّم {{initiator}} النشاط {{activity}} ({{amount}}) وهو بانتظار اعتمادك في المستوى الأول."]],
  ["level_pending", [{ kind: "level_approvers", level: "current" }], "in_app",
    ["{{activity}}: level {{level}} approval pending", "Level {{level}} ({{position}}) approval is pending on {{activity}}."],
    ["{{activity}}: اعتماد المستوى {{level}} معلّق", "اعتماد المستوى {{level}} ({{position}}) معلّق على النشاط {{activity}}."]],
  ["sent_back", [initiator, { kind: "level_approvers", level: "previous" }], "in_app",
    ["{{activity}} was sent back", "{{actor}} sent {{activity}} back: {{reason}}"],
    ["أُعيد النشاط {{activity}}", "أعاد {{actor}} النشاط {{activity}}: {{reason}}"]],
  ["escalated", [{ kind: "escalation" }, { kind: "level_approvers", level: "current" }], "in_app",
    ["{{activity}} is overdue at level {{level}}", "Level {{level}} approval on {{activity}} passed its {{days}}-day deadline and was escalated."],
    ["النشاط {{activity}} متأخر في المستوى {{level}}", "تجاوز اعتماد المستوى {{level}} للنشاط {{activity}} مهلته البالغة {{days}} أيام وتم تصعيده."]],
  ["principal_approval_needed", [principal("trade")], "email",
    ["Your approval is needed: {{activity}}", "{{activity}} with {{customer}} needs your approval ({{amount}}, co-funded at {{cofunding}}%)."],
    ["مطلوب اعتمادكم: {{activity}}", "النشاط {{activity}} مع {{customer}} بحاجة إلى اعتمادكم ({{amount}} بمساهمة {{cofunding}}٪)."]],
  ["activity_approved", [ofRecord, principal("marketing"), customer], "email",
    ["{{activity}} approved: agreement issued", "{{activity}} is approved and its agreement has been issued. It starts on {{startDate}}."],
    ["اعتُمد النشاط {{activity}} وصدرت الاتفاقية", "تم اعتماد النشاط {{activity}} وإصدار اتفاقيته، ويبدأ في {{startDate}}."]],
  ["cancel_requested", [ofRecord], "in_app",
    ["Cancellation requested: {{activity}}", "{{actor}} asked to cancel {{activity}}: {{reason}}"],
    ["طلب إلغاء: {{activity}}", "طلب {{actor}} إلغاء النشاط {{activity}}: {{reason}}"]],
  ["cancellation_approved", [ofRecord, principal(null)], "in_app",
    ["{{activity}} cancelled", "The cancellation of {{activity}} was approved: {{reason}}"],
    ["أُلغي النشاط {{activity}}", "تمت الموافقة على إلغاء النشاط {{activity}}: {{reason}}"]],
  ["cancelled_during_campaign", [customer], "email",
    ["{{activity}} has been cancelled", "We have cancelled {{activity}} during the campaign. Your account team will contact you."],
    ["تم إلغاء النشاط {{activity}}", "قمنا بإلغاء النشاط {{activity}} أثناء الحملة، وسيتواصل معكم فريق حسابكم."]],
  ["proof_due", [initiator, { kind: "level_approvers", level: 1 }], "in_app",
    ["Proof due for {{activity}}", "Proof for {{activity}} is due on {{dueDate}}."],
    ["موعد تقديم الإثبات للنشاط {{activity}}", "يستحق تقديم إثبات النشاط {{activity}} في {{dueDate}}."], -2],
  ["finance_returned", [initiator], "in_app",
    ["Finance returned {{activity}}", "Finance review returned {{activity}}: {{reason}}"],
    ["أعادت المالية النشاط {{activity}}", "أعادت المراجعة المالية النشاط {{activity}}: {{reason}}"]],
  ["posted", [principal("finance")], "email",
    ["Proof and notes: {{activity}}", "{{activity}} is posted. The proof pack and notes are attached for your records."],
    ["الإثباتات والملاحظات: {{activity}}", "تم ترحيل النشاط {{activity}}، ومرفق ملف الإثباتات والملاحظات لسجلاتكم."]],
  ["principal_comment", [principal(null)], "in_app",
    ["New comment on {{activity}}", "{{actor}}: {{comment}}"],
    ["تعليق جديد على {{activity}}", "{{actor}}: {{comment}}"]],
  ["principal_dispute", [{ kind: "route_owner" }], "in_app",
    ["Principal dispute on {{activity}}", "{{principal}} disputed {{activity}}: {{reason}}. It is routed to you."],
    ["اعتراض من المورّد على {{activity}}", "اعترض {{principal}} على النشاط {{activity}}: {{reason}}، وتمت إحالته إليك."]],
  ["deduction_to_claim", [{ kind: "claimers" }], "in_app",
    ["Deduction to claim: {{deduction}}", "{{amount}} of deduction {{deduction}} is unmatched. Claim it within {{days}} days."],
    ["خصم بحاجة إلى مطالبة: {{deduction}}", "مبلغ {{amount}} من الخصم {{deduction}} غير مطابق. يرجى المطالبة به خلال {{days}} يومًا."]],
  ["rebate_due", [{ kind: "role_queue", role: "finance" }, { kind: "role_queue", role: "claims" }], "in_app",
    ["Rebate due: {{agreement}}", "A rebate of {{amount}} is due on {{agreement}} for {{period}}."],
    ["خصم مستحق: {{agreement}}", "يستحق خصم بقيمة {{amount}} على الاتفاقية {{agreement}} عن الفترة {{period}}."]],
  ["agreement_activated", [{ kind: "agreement_owner" }, principal(null), customer], "email",
    ["Agreement active: {{agreement}}", "{{agreement}} with {{customer}} is active from {{startDate}}."],
    ["الاتفاقية سارية: {{agreement}}", "الاتفاقية {{agreement}} مع {{customer}} سارية اعتبارًا من {{startDate}}."]],
  ["draft_retired", [initiator, { kind: "level_approvers", level: 1 }], "in_app",
    ["Draft retired: {{activity}}", "{{activity}} stayed in draft for {{days}} days and was retired. Nothing was deleted."],
    ["تم إيقاف المسودة: {{activity}}", "بقي النشاط {{activity}} مسودة لمدة {{days}} أيام فتم إيقافه، ولم يُحذف شيء."]],
  ["bulk_import_completed", [{ kind: "requester" }], "in_app",
    ["Bulk import finished", "{{count}} activities were created from your file; {{failed}} rows need attention."],
    ["اكتمل الاستيراد الجماعي", "تم إنشاء {{count}} نشاطًا من ملفك، و{{failed}} صفوف بحاجة إلى مراجعة."]],
  ["delegation_changed", [{ kind: "delegate" }, { kind: "absent_person" }, admin], "in_app",
    ["Cover update: {{delegate}} for {{absent}}", "{{delegate}} covers {{position}} for {{absent}} from {{startDate}} to {{endDate}}. Status: {{state}}."],
    ["تحديث التفويض: {{delegate}} بدلًا من {{absent}}", "يتولى {{delegate}} مهام {{position}} بدلًا من {{absent}} من {{startDate}} إلى {{endDate}}. الحالة: {{state}}."]],
  ["routing_blocked", [admin, initiator], "in_app",
    ["Routing blocked: {{activity}}", "{{activity}} cannot be submitted: {{reason}}"],
    ["تعذّر التوجيه: {{activity}}", "لا يمكن تقديم النشاط {{activity}}: {{reason}}"]],
  ["routing_tampered", [admin], "in_app",
    ["Routing check failed: {{activity}}", "The approvers stored on {{activity}} no longer match its routing record at level {{level}}."],
    ["فشل التحقق من التوجيه: {{activity}}", "لم يعد المعتمدون المسجّلون على النشاط {{activity}} مطابقين لسجل التوجيه في المستوى {{level}}."]]
];

export const notificationRules: NotificationRule[] = ROWS.map(([event, recipients, channel, [subjectEn, bodyEn], [subjectAr, bodyAr], daysOffset], i) => {
  const code = `NTF-${String(i + 1).padStart(2, "0")}`;
  return { id: code.toLowerCase(), code, event, recipients, channel, subjectEn, bodyEn, subjectAr, bodyAr, daysOffset: daysOffset ?? 0, active: true };
});

/** Our eight dispute reasons. Most route to Finance; pricing to the initiator; missing evidence (execution) to level 3; over-claims need an extra approval. */
export const disputeRoutes: DisputeRoute[] = [
  { id: "drt-missing-evidence", reason: "missing_evidence", label: "Missing Evidence", category: "non_finance", counterparty: "both", routeTo: "level_3", requiresExtraApproval: false, slaDays: 10, active: true },
  { id: "drt-duplicate", reason: "duplicate", label: "Duplicate Deduction", category: "finance", counterparty: "customer", routeTo: "finance", requiresExtraApproval: false, slaDays: 10, active: true },
  { id: "drt-over-claim", reason: "over_claim", label: "Over-claim vs Plan", category: "finance", counterparty: "both", routeTo: "finance", requiresExtraApproval: true, slaDays: 10, active: true },
  { id: "drt-rate-mismatch", reason: "rate_mismatch", label: "Rate Mismatch", category: "finance", counterparty: "both", routeTo: "finance", requiresExtraApproval: false, slaDays: 10, active: true },
  { id: "drt-quantity-mismatch", reason: "quantity_mismatch", label: "Quantity Mismatch", category: "finance", counterparty: "both", routeTo: "finance", requiresExtraApproval: false, slaDays: 10, active: true },
  { id: "drt-pricing", reason: "price_mismatch", label: "Pricing Issue", category: "non_finance", counterparty: "both", routeTo: "initiator", requiresExtraApproval: false, slaDays: 10, active: true },
  { id: "drt-outside-window", reason: "outside_window", label: "Outside Window", category: "finance", counterparty: "both", routeTo: "finance", requiresExtraApproval: false, slaDays: 10, active: true },
  { id: "drt-other", reason: "not_in_plan", label: "Other", category: "other", counterparty: "both", routeTo: "finance", requiresExtraApproval: false, slaDays: 10, active: true }
];
