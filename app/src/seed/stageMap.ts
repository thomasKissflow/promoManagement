// Configuration seed: the stage map (design v2 §3.4). One row per stage code; native step names are neutral and
// frozen, business labels show in the Custom UI only, ERP statuses are generic placeholders.
import type { ApprovalLevel, PositionKey, SpineStage, StageMapRow, StageProcess } from "@/domain/types";

type Row = [
  code: string, label: string, spine: SpineStage, native: string | null,
  extra?: { level?: ApprovalLevel; position?: PositionKey; twinOf?: string; erp?: string | null; sendBack?: string | null; cancel?: string | null; open?: StageMapRow["openClosed"]; phase?: StageMapRow["cancelPhase"] | "none" }
];

const ACTIVITY_POSITIONS: Record<ApprovalLevel, [PositionKey, string]> = {
  1: ["key_account_lead", "Key Account Lead"],
  2: ["sales_manager", "Sales Manager"],
  3: ["sales_unit_head", "Sales Unit Head"],
  4: ["commercial_director", "Commercial Director"]
};

const levelRows = (): Row[] =>
  ([1, 2, 3, 4] as const).flatMap((n): Row[] => {
    const [position, title] = ACTIVITY_POSITIONS[n];
    return [
      [`ACT.L${n}`, `Pending ${title} approval`, "approval", `Approval level ${n}`, { level: n, position, erp: `PENDING-L${n}`, sendBack: "RETURNED" }],
      [`ACT.L${n}_OD`, `${title} approval overdue`, "approval", `Approval level ${n} – overdue`, { level: n, position, twinOf: `ACT.L${n}`, erp: `PENDING-L${n}`, sendBack: "RETURNED" }]
    ];
  });

/** The 41 activity codes of §2.4: ACT.ROUTE is a marker, not a Kissflow step; ACT.CANCELLED is an explicit terminal row. */
const ACTIVITY: Row[] = [
  ["ACT.REQ", "Request", "request", "Request", { erp: "DRAFT" }],
  ["ACT.ROUTE", "Role assignment", "routing", null, { erp: null }],
  ["ACT.UPLOAD", "Bulk upload document", "request", "Bulk upload", { erp: "DRAFT" }],
  ["ACT.PRE", "Principal pre-agreement", "principal", "Principal pre-agreement", { erp: "PENDING-PRINCIPAL-PRE", sendBack: "RETURNED" }],
  ["ACT.FUNDS", "Funds review", "approval", "Funds review", { erp: "PENDING-FUNDS", sendBack: "RETURNED" }],
  ...levelRows(),
  ["ACT.PRINCIPAL", "Pending principal approval", "principal", "Principal approval", { erp: "PENDING-PRINCIPAL", sendBack: "RETURNED" }],
  ["ACT.PRINCIPAL_RET", "Returned by the principal", "request", "Returned by principal", { erp: "RETURNED-PRINCIPAL" }],
  ["ACT.APPROVED", "Approved: agreement issued", "approved", "Approved", { erp: "APPROVED" }],
  ["ACT.ACCEPT", "Customer acceptance", "approved", "Customer acceptance", { erp: "PENDING-CUSTOMER" }],
  ["ACT.READY", "Readiness", "approved", "Readiness", { erp: "READY" }],
  ["ACT.HOLD", "On hold", "approved", "On hold", { erp: "ON-HOLD" }],
  ["ACT.EXEC", "In execution", "execution", "Execution", { erp: "IN-EXECUTION" }],
  ["ACT.EXEC_LATE", "Proof overdue", "execution", "Execution – proof overdue", { erp: "PROOF-OVERDUE" }],
  ["ACT.FIN", "Finance review", "finance", "Finance review", { erp: "FINANCE-REVIEW" }],
  ["ACT.FIN_PROOF", "Proof rework", "finance", "Proof rework", { erp: "PROOF-REWORK" }],
  ["ACT.FIN_MD", "Master data correction", "finance", "Master data rework", { erp: "DATA-REWORK" }],
  ["ACT.FIN_RET", "Returned by finance", "finance", "Finance return", { erp: "REAPPROVAL" }],
  ["ACT.R1", "Re-approval: level 1 of record", "finance", "Re-approval 1", { erp: "REAPPROVAL" }],
  ["ACT.R2", "Re-approval: level 2 of record", "finance", "Re-approval 2", { erp: "REAPPROVAL" }],
  ["ACT.R3", "Re-approval: level 3 of record", "finance", "Re-approval 3", { erp: "REAPPROVAL" }],
  ["ACT.R4", "Re-approval: level 4 of record", "finance", "Re-approval 4", { erp: "REAPPROVAL" }],
  ["ACT.POST_APPR", "Posting approval", "posting", "Posting approval", { erp: "PARKED", sendBack: "FINANCE-REVIEW" }],
  ["ACT.ERP", "ERP posting", "posting", "ERP posting", { erp: "POSTING" }],
  ["ACT.P_ACCEPT", "Principal acceptance", "principal_acceptance", "Principal acceptance", { erp: "POSTED" }],
  ["ACT.P_DISPUTE", "Principal dispute: finance review", "principal_acceptance", "Dispute review – finance", { erp: "PRINCIPAL-DISPUTE" }],
  ["ACT.P_DISPUTE_INIT", "Principal dispute: initiator review", "principal_acceptance", "Dispute review – initiator", { erp: "PRINCIPAL-DISPUTE" }],
  ["ACT.P_DISPUTE_L3", "Principal dispute: level 3 review", "principal_acceptance", "Dispute review – level 3", { erp: "PRINCIPAL-DISPUTE" }],
  ["ACT.P_DISPUTE_EXTRA", "Principal dispute: extra approval", "principal_acceptance", "Dispute extra approval", { erp: "PRINCIPAL-DISPUTE" }],
  ["ACT.REVIEW", "Review", "review", "Review", { erp: "POSTED" }],
  ["ACT.DONE", "Completed", "completed", "Completed", { erp: "COMPLETED", open: "closed", phase: "none" }],
  ["ACT.CXL_FIN", "Cancellation: finance controller", "cancelled", "Cancellation – finance controller", { erp: "CANCEL-REVIEW" }],
  ["ACT.CXL_L3", "Cancellation: level 3", "cancelled", "Cancellation – level 3", { erp: "CANCEL-REVIEW" }],
  ["ACT.CANCELLED", "Cancelled", "cancelled", "Cancelled", { erp: "CANCELLED", cancel: null, open: "cancelled", phase: "none" }]
];

/** Agreement statuses report the last level approved (policy erp.statusConvention.agreement). */
const AGREEMENT: Row[] = [
  ["AGR.DRAFT", "Draft", "request", "Draft", { erp: "DRAFT" }],
  ["AGR.L1", "Pending Sales Unit Head approval", "approval", "Approval level 1", { level: 1, position: "sales_unit_head", erp: "SUBMITTED", sendBack: "RETURNED" }],
  ["AGR.L2", "Pending Commercial Director approval", "approval", "Approval level 2", { level: 2, position: "commercial_director", erp: "L1-APPROVED", sendBack: "RETURNED" }],
  ["AGR.PRINCIPAL", "Pending principal approval", "principal", "Principal approval", { erp: "L2-APPROVED", sendBack: "RETURNED" }],
  ["AGR.PRINCIPAL_RET", "Returned by the principal", "request", "Returned by principal", { erp: "RETURNED" }],
  ["AGR.ACTIVE", "Active", "approved", "Active", { erp: "ACTIVE" }],
  ["AGR.AMEND", "Amendment in approval", "approval", null, { erp: "AMENDING" }],
  ["AGR.EXPIRED", "Expired", "completed", "Expired", { erp: "EXPIRED" }],
  ["AGR.CLOSED", "Closed", "completed", "Closed", { erp: "CLOSED", open: "closed", phase: "none" }]
];

const REBATE: Row[] = [
  ["REB.FIN", "Finance review", "finance", "Finance review", { erp: "FINANCE-REVIEW" }],
  ["REB.POST_APPR", "Posting approval", "posting", "Posting approval", { erp: "PARKED" }],
  ["REB.ERP", "ERP posting", "posting", "ERP posting", { erp: "POSTING" }],
  ["REB.DONE", "Settled", "completed", "Completed", { erp: "POSTED", open: "closed", phase: "none" }]
];

/** Change requests and deductions are internal: no ERP statuses. */
const CHANGE: Row[] = [
  ["CHG.REQ", "Change request", "request", "Request", { erp: null }],
  ["CHG.DONE", "Change submitted", "completed", "Completed", { erp: null, open: "closed", phase: "none" }]
];

const DEDUCTION: Row[] = [
  ["DED.INTAKE", "Deduction intake", "request", "Intake", { erp: null }],
  ["DED.MATCH", "Matching", "finance", "Matching", { erp: null }],
  ["DED.UNIT_CLAIM", "Sales unit review and claim", "finance", "Sales unit review and claim", { erp: null }],
  ["DED.CLASSIFY", "Classified", "finance", null, { erp: null }],
  ["DED.CLOSE", "Close the remainder", "finance", "Close", { erp: null }],
  ["DED.WRITEOFF", "Write-off approval", "finance", "Write-off approval", { erp: null }],
  ["DED.DONE", "Closed", "completed", "Completed", { erp: null, open: "closed", phase: "none" }]
];

/** Pre-approval cancellation up to ACT.PRINCIPAL_RET, post-approval from ACT.APPROVED (§3.4). */
const PRE_APPROVAL_END = "ACT.PRINCIPAL_RET";

function rows(process: StageProcess, list: Row[], start: number): StageMapRow[] {
  const preEnd = list.findIndex(([code]) => code === PRE_APPROVAL_END);
  return list.map(([stageCode, label, spineStage, nativeStepName, x = {}], i) => {
    const phase = process !== "activity" || x.phase === "none" ? null : i <= preEnd ? "pre_approval" : "post_approval";
    return {
      id: `stg-${stageCode.toLowerCase().replace(/[._]/g, "-")}`,
      process,
      stageCode,
      nativeStepId: null,
      nativeStepName,
      label,
      spineStage,
      approvalLevel: x.level ?? null,
      position: x.position ?? null,
      overdueTwinOf: x.twinOf ?? null,
      erpStatus: x.erp === undefined ? null : x.erp,
      erpSendBackStatus: x.sendBack ?? null,
      erpCancelStatus: x.cancel !== undefined ? x.cancel : phase === "pre_approval" ? "CANCEL-PRE" : phase === "post_approval" ? "CANCEL-POST" : null,
      cancelPhase: phase,
      openClosed: x.open ?? "open",
      sortOrder: start + i * 10,
      status: "active"
    };
  });
}

export const stageMap: StageMapRow[] = [
  ...rows("activity", ACTIVITY, 1000),
  ...rows("agreement", AGREEMENT, 2000),
  ...rows("rebate_settlement", REBATE, 3000),
  ...rows("change_request", CHANGE, 4000),
  ...rows("deduction", DEDUCTION, 5000)
];
