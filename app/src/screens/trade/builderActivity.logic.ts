// The builder's trade-activity forms (rebase T2.4): the activity fields as typed, what changed, and a lump-sum line.
// Plain functions so the rules are tested without a browser; the services check them again before anything is stored.
import type { AccountLevel, Id } from "@/domain/types";
import type { ActivityOptions, LineInput } from "@/services/contracts";
import type { ActivityPanelView } from "./builder.logic";
import { parseAmount } from "./builderForms.logic";

export interface ActivityForm {
  typeId: Id;
  salesUnitId: Id;
  accountLevel: AccountLevel;
  /** As typed; blank = not entered yet. */
  cofunding: string;
  principalReference: string;
  supportingDocumentRef: string;
  isSellOut: boolean;
}

export function activityForm(a: ActivityPanelView): ActivityForm {
  return {
    typeId: a.typeId,
    salesUnitId: a.salesUnitId,
    accountLevel: a.accountLevel,
    cofunding: a.cofundingPct === null ? "" : String(a.cofundingPct),
    principalReference: a.principalReference ?? "",
    supportingDocumentRef: a.supportingDocumentRef ?? "",
    isSellOut: a.isSellOut
  };
}

/** Only what changed, or null with nothing to save; co-funding is a share from 0 to 100, or blank. */
export function activityOptionsFrom(a: ActivityPanelView, f: ActivityForm): { options: ActivityOptions | null; error: string | null } {
  const o: ActivityOptions = {};
  if (f.typeId !== a.typeId) o.activityTypeId = f.typeId;
  if (f.salesUnitId !== a.salesUnitId) o.salesUnitId = f.salesUnitId;
  if (f.accountLevel !== a.accountLevel) o.accountLevel = f.accountLevel;
  const text = f.cofunding.trim();
  const pct = text === "" ? null : parseAmount(text.replace(/%$/, ""));
  if (text !== "" && (pct === null || pct < 0 || pct > 100)) return { options: null, error: "Co-funding is a share from 0 to 100%." };
  if (pct !== a.cofundingPct) o.cofundingPct = pct;
  const ref = f.principalReference.trim();
  if (ref !== (a.principalReference ?? "")) o.principalReference = ref === "" ? null : ref;
  const doc = f.supportingDocumentRef.trim();
  if (doc !== (a.supportingDocumentRef ?? "")) o.supportingDocumentRef = doc === "" ? null : doc;
  if (f.isSellOut !== a.isSellOut) o.isSellOut = f.isSellOut;
  return { options: Object.keys(o).length === 0 ? null : o, error: null };
}

/** A lump-sum line: one unit at the amount, no SKU, no store, and the line type stated (design §2.3, D32). */
export function lumpSumInput(mechanicId: Id, description: string, amount: string): { input: LineInput | null; error: string | null } {
  const value = parseAmount(amount);
  if (mechanicId === "") return { input: null, error: "Choose the mechanic." };
  if (description.trim() === "") return { input: null, error: "Describe what the amount pays for." };
  if (value === null || value <= 0) return { input: null, error: "The amount is in AED and above zero." };
  return { input: { mechanicId, skuId: null, storeId: null, plannedQty: 1, unitRate: Math.round(value * 100) / 100, targetQty: null, note: description.trim(), lineType: "lump_sum" }, error: null };
}
