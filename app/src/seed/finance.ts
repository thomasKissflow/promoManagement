// Configuration seed: finance mapping (design v2 §3.5). Rules follow the reference's shape (recovery 2 origins × 2
// posting classes × 3 fund states; principal tax per entity country; customer document per country × class), but every
// code is a neutral placeholder: no customer document types, posting keys or tax codes (D36, check-v2 #43).
import type { FundCheck, GlAccount, PostingClass, PostingRule, PrincipalMargin, PrincipalOrigin } from "@/domain/types";

export const glAccounts: GlAccount[] = [
  { id: "gl-distributor-share", component: "distributor_share", name: "Distributor share of trade spend", account: "GL-6101", documentType: "JRN", postingKey: "DR", taxCode: "TX-NONE", status: "active" },
  { id: "gl-margin-adjustment", component: "margin_adjustment", name: "Principal margin adjustment", account: "GL-6102", documentType: "JRN", postingKey: "DR", taxCode: "TX-NONE", status: "active" },
  { id: "gl-fund-draw", component: "fund_draw", name: "Principal fund clearing", account: "GL-2401", documentType: "FDR", postingKey: "CR", taxCode: "TX-NONE", status: "active" }
];

const ORIGINS: PrincipalOrigin[] = ["local", "foreign"];
const CLASSES: PostingClass[] = ["discount", "service"];
const FUNDS: FundCheck[] = ["na", "yes", "no"];

const base = (id: string, kind: PostingRule["kind"]): PostingRule => ({
  id, kind, principalOrigin: null, postingClass: null, fundCheck: null, entityCountry: null, customerCountry: null,
  method: null, documentType: null, postingKey: null, debitNoteRequired: null, taxCode: null, taxCalculated: null, status: "active", notes: ""
});

/** Recovery: a fund draw only for a Foreign principal whose fund check is YES; everything else is a debit note. */
const recovery: PostingRule[] = ORIGINS.flatMap((o) =>
  CLASSES.flatMap((c) =>
    FUNDS.map((f): PostingRule => {
      const draw = o === "foreign" && f === "yes";
      return {
        ...base(`prl-rec-${o}-${c}-${f}`, "recovery"), principalOrigin: o, postingClass: c, fundCheck: f,
        method: draw ? "fund_draw" : "debit_note", documentType: draw ? "FDR" : "PDN", postingKey: draw ? "CR" : "DR", debitNoteRequired: !draw
      };
    })
  )
);

/** Principal tax: untaxed for Foreign × Discount with NA or YES and Foreign × Service with YES; taxed otherwise. */
const untaxed = (o: PrincipalOrigin, c: PostingClass, f: FundCheck) => o === "foreign" && ((c === "discount" && f !== "no") || (c === "service" && f === "yes"));
const principalTax: PostingRule[] = ORIGINS.flatMap((o) =>
  CLASSES.flatMap((c) =>
    FUNDS.map((f): PostingRule => ({
      ...base(`prl-tax-ae-${o}-${c}-${f}`, "principal_tax"), entityCountry: "AE", principalOrigin: o, postingClass: c, fundCheck: f,
      taxCode: untaxed(o, c, f) ? "TX-NONE" : "TX-STD", taxCalculated: !untaxed(o, c, f)
    }))
  )
);

/** Customer document: one country only by default; a customer from another country blocks posting with a configuration alert. */
const customerDocument: PostingRule[] = CLASSES.map((c) => ({
  ...base(`prl-cust-ae-${c}`, "customer_document"), customerCountry: "AE", postingClass: c, documentType: "CCN", postingKey: "CR", taxCode: "TX-STD"
}));

export const postingRules: PostingRule[] = [...recovery, ...principalTax, ...customerDocument];

/** Margin by principal × class or type; no row means 0%. A type row beats a class row. */
export const principalMargins: PrincipalMargin[] = [
  { id: "pm-halden-promotion", principalId: "pr-halden", activityClass: "promotion", activityTypeId: null, marginPct: 5, status: "active" },
  { id: "pm-halden-off-shelf", principalId: "pr-halden", activityClass: null, activityTypeId: "at-off-shelf", marginPct: 10, status: "active" }
];
