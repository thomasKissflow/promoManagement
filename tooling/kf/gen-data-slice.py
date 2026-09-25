#!/usr/bin/env python3
"""Generate runs/current/slices/data.json — the kf-data-architect slice for Promotion Governance.

Source of truth for fields, references, formulas and lists. Re-run to regenerate; merge with
tooling/kf/merge-data-slice.py. Rules applied (research/13, CAFM engine gaps, decisions.md):
money = Number (AED); every Select binds a "PG ..." list; no `Name` field; every Reference carries
an explicit lookup whose first column is the target's title field; AutoFill never set; formulas
only on dataforms, Number-typed, +/-/* only, depth <= 2.
"""
import json, re, sys, os

def slug(s):
    s = re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_")
    return re.sub(r"_+", "_", s) or "Field"

# ---------------------------------------------------------------- lists
LISTS = {
    "PG Language": ["English", "Arabic", "English and Arabic"],
    "PG Persona": ["Executive", "Claims Analyst", "Trade Marketing", "Commercial Finance", "Approver",
                   "Field Merchandiser", "Principal", "Retail Partner", "Admin"],
    "PG Org Type": ["Distributor", "Principal", "Retail Partner"],
    "PG Account Tier": ["Tier 1 Key Account", "Tier 2", "Tier 3"],
    "PG Store Tier": ["A", "B", "C"],
    "PG Store Channel": ["Hypermarket", "Supermarket", "Convenience", "Wholesale", "Online"],
    "PG Claim Format": ["PDF Deduction Note", "Excel Claim", "Image", "Email Body"],
    "PG UOM": ["Unit", "Case", "Pack"],
    "PG Pack Cadence": ["Per Promotion", "Monthly"],
    # GATE-12 (controller, 2026-09-25): one item per ClaimFormula in app/src/domain/types/master.ts, in its order:
    # units_x_unit_rate, free_units_x_unit_cost, units_above_threshold_x_rate, fee_x_store_weeks,
    # fee_x_sku_stores, fixed_fee, sessions_x_cost, spend_x_coop_rate (seed code -> item: mapping.mjs V.calcRule)
    "PG Claim Calc Rule": ["Units x Discount per Unit", "Free Units x Unit Cost", "Units above Threshold x Rate",
                           "Fee x Stores x Weeks", "Fixed Fee per SKU per Store", "Fixed Fee", "Sessions x Cost",
                           "Spend x Co-op Rate"],
    "PG Authority Level": ["None", "Head of Sales", "General Manager", "Finance Director"],
    "PG Date Source": ["Calendar API", "Manual"],
    "PG Policy Scope": ["Claims", "Evidence", "Budget", "Disputes", "Readiness", "Agents", "Authority"],
    "PG Agent": ["Claim Intake", "Exception Queue Worker", "Straight-Through Settler", "Principal Reporter",
                 "Next-Cycle Planner", "Budget Guardian", "Evidence Chaser", "Deadline Shepherd"],
    "PG AI Tag": ["AI", "AI + rules", "Rules"],
    "PG Envelope Status": ["Requested", "Approved", "Active", "Exhausted", "Expired", "Closed"],
    "PG Budget Guard": ["OK", "Warning", "Hold"],
    "PG Request Type": ["New Envelope", "Top-up", "Reallocation"],
    "PG Allocation Status": ["Proposed", "Approved", "Superseded", "Closed"],
    "PG Promotion Origin": ["Manual", "Next-Cycle Planner", "Copy of Previous"],
    "PG Change Type": ["Revision", "Top-up", "Reallocation"],
    "PG Line Status": ["Draft", "Active", "Proposed", "Superseded", "Cancelled"],
    "PG Readiness Status": ["Checked", "Shortfall Flagged", "Confirmed", "Re-dispatched", "Adjusted", "Ready", "Locked"],
    "PG Variance Resolution": ["None", "Re-dispatch", "Adjustment"],
    "PG Visit Status": ["Scheduled", "In Progress", "Evidence Captured", "AI Verified", "Complete", "Exception",
                        "Missed", "Escalated", "Locked"],
    # GATE-19 (Phase 5 gap check): "Missing SKUs" is the UI's third exception check (EvidenceCheck "skus");
    # appended, the six original items are unchanged
    "PG Issue Type": ["None", "Price Tag", "Missing Display", "Out of Stock", "Planogram", "Other", "Missing SKUs"],
    "PG Issue Status": ["Open", "Fix Promised", "Fixed", "Escalated", "Closed"],
    "PG Evidence Verdict": ["Pending", "Verified", "Rejected", "Needs Review"],
    "PG Check Result": ["Pass", "Fail", "Partial", "Not Checked"],
    "PG Evidence Source": ["Merchandiser", "Retail Partner", "Distributor Staff"],
    "PG Intake Channel": ["Partner Upload", "Email (simulated)", "WhatsApp (simulated)", "Manual"],
    "PG Document Status": ["Received", "Reading", "Read", "Needs Review", "Linked", "Rejected", "Void"],
    "PG Extraction Source": ["Kissflow Document Extraction", "Gemini", "Manual"],
    "PG Claim Line Status": ["Submitted", "Matched", "Exception", "Accepted", "Disputed", "Resolved", "Settled",
                             "Recovered", "Written Off"],
    "PG Match Outcome": ["Matched", "Within Tolerance", "Mismatch", "Duplicate", "Needs Review"],
    "PG Dispute Reason": ["Missing Evidence", "Duplicate Deduction", "Over-claim vs Plan", "Rate Mismatch",
                          "Quantity Mismatch", "Pricing Issue", "Outside Window", "Other"],
    "PG Counterparty": ["Retail Partner", "Principal"],
    "PG Dispute Party": ["Distributor", "Retail Partner", "Principal"],
    "PG Resolution Outcome": ["Recovered", "Partially Recovered", "Accepted Counter-Evidence", "Written Off", "Withdrawn"],
    "PG Settlement Route": ["Straight-Through", "Analyst Approved", "Dispute Resolution"],
    "PG ERP Posting Status": ["Not Requested", "Requested", "Posted", "Rejected", "Reversed"],
    "PG Pack Line Status": ["Included", "Confirmed", "Disputed", "Excluded"],
    "PG Run Outcome": ["Done", "Escalated", "Skipped", "Failed", "Undone"],
    "PG Trigger Type": ["Event", "Clock", "Run Now", "Fast-Forward"],
    "PG Nudge Status": ["Pinned", "Acknowledged", "Resolved", "Expired"],
    "PG Actor Type": ["Human", "Agent", "System"],
    "PG Record Type": ["Promotion", "Promotion Line", "Plan Change", "Support Envelope", "Envelope Allocation",
                       "Envelope Request", "Trade Budget", "Store Readiness", "Store Visit", "Evidence",
                       "Claim Document", "Claim", "Claim Line", "Match Result", "Settlement", "Claim Pack",
                       "Claim Pack Line", "Dispute", "Scorecard", "Store", "Policy"],
    "PG AI Feature": ["F1 Forecast", "F2 Funds Risk", "F3 Bounce Predictor", "F4 Approval Brief", "F5 Trade Terms",
                      "F6 Shelf Photo Check", "F7 Claim Document Reader", "F8 Match Explanation", "F9 Dispute Letter",
                      "F10 Review Verdict", "F11 Copilot", "F12 Voice", "Agent Narrative"],
    "PG Brief Verdict": ["Approve", "Approve with Note", "Hold"],
    "PG Mechanic Verdict": ["Stop", "Start", "Continue"],
    "PG Scorecard Scope": ["Overall", "Mechanic"],
    "PG Invoice Type": ["Sell-in Invoice", "Credit Note", "Sales Order"],
    "PG Data Source": ["Retailer EPOS (simulated)", "Distributor ERP (simulated)", "Syndicated (simulated)", "Manual"],
    "PG Conversation Mode": ["Text", "Voice"],
    "PG Self-Test Result": ["Pass", "Fail", "Not Run"],
    # GATE-22 (Phase 5 gap check): the AiCard state (AiOutput.state) so a preview or stale text never reads as live
    "PG AI State": ["Ready", "Preview", "Stale", "Unavailable"],
}

# ---------------------------------------------------------------- field helpers
def T(n, **k):  return dict(name=n, type="Text", **k)
def TA(n, **k): return dict(name=n, type="Textarea", **k)
def N(n, **k):  return dict(name=n, type="Number", **k)
def D(n, **k):  return dict(name=n, type="Date", **k)
def DT(n, **k): return dict(name=n, type="DateTime", **k)
def B(n, **k):  return dict(name=n, type="Boolean", **k)
def E(n, **k):  return dict(name=n, type="Email", **k)
def A(n, **k):  return dict(name=n, type="Attachment", **k)
def IMG(n, **k): return dict(name=n, type="Image", **k)
def S(n, lst, **k):
    assert lst in LISTS, lst
    return dict(name=n, type="Select", referredList=lst, **k)
def R(n, target, extra=(), **k):
    return dict(name=n, type="Reference", ref=target, _extra_lookup=list(extra), **k)
def SEQ(n, prefix, **k): return dict(name=n, type="SequenceNumber", prefix=prefix, padding="0001", **k)
def F(n, formula, **k): return dict(name=n, type="Number", formula=formula, **k)
def sec(section, fields):
    for f in fields: f["section"] = section
    return fields

def soft_keys():
    return [S("Record Type", "PG Record Type"), T("Record Id"), T("Record Number")]
def ai_meta():
    return [T("AI Model"), DT("AI Generated At")]

FORMS = {}
def form(name, fields): FORMS[name] = fields

# ---------------------------------------------------------------- masters
form("PG Principal", [
    T("Principal Name", required=True), T("Principal Code"), T("Market"),
    T("Trade Contact Name"), E("Trade Contact Email"), E("Finance Contact Email"),
    S("Claim Pack Cadence", "PG Pack Cadence"), S("Preferred Language", "PG Language"),
    TA("Reporting Expectations"), B("Is Active"),
])
form("PG Category", [
    T("Category Name", required=True), T("Category Code"), T("Parent Category"),
    N("Sort Order"), TA("Category Notes"), B("Is Active"),
])
form("PG Brand", [
    T("Brand Name", required=True), T("Brand Code"),
    R("Principal", "PG Principal", required=True), R("Category", "PG Category"),
    B("Is Active"),
])
form("PG SKU", [
    T("SKU Name", required=True), T("SKU Code", required=True), T("Barcode"),
    R("Brand", "PG Brand", required=True), R("Category", "PG Category", required=True),
    T("Product Range"), T("Pack Size"), S("UOM", "PG UOM"), N("Units Per Case"),
    N("Unit Cost"), N("List Price"), B("Is Active"),
])
form("PG Retail Partner", [
    T("Retail Partner Name", required=True), T("Partner Code"),
    S("Banner Format", "PG Store Channel"), S("Account Tier", "PG Account Tier", required=True),
    S("Claim Format", "PG Claim Format"), S("Preferred Language", "PG Language"),
    T("Claims Contact Name"), E("Claims Contact Email"), N("Store Count"),
    N("Request Over-Approval Pct"), N("Dispute Rate Pct"),
    TA("Terms Template"), B("Is Active"),
    T("Retail Group"),  # GATE-23: RetailPartner.group (appended: fields added to a live flow go last)
])
form("PG Person", [
    T("Person Name", required=True), E("Person Email"), S("Persona", "PG Persona", required=True),
    T("Job Title"), S("Org Type", "PG Org Type"), T("Organisation Name"),
    R("Principal", "PG Principal"), R("Retail Partner", "PG Retail Partner"),
    S("Authority Level", "PG Authority Level"), N("Authority Level Code"),
    T("Kissflow User Id"), T("Phone"), S("Preferred Language", "PG Language"), B("Is Active"),
])
form("PG Store", [
    T("Store Name", required=True), T("Store Code"),
    R("Retail Partner", "PG Retail Partner", required=True),
    T("City"), T("Region"), S("Channel", "PG Store Channel"), S("Store Tier", "PG Store Tier"),
    N("Latitude"), N("Longitude"), T("Address"), N("Geofence Radius M"),
    R("Assigned Merchandiser", "PG Person"), B("Is Active"),
])
form("PG Mechanic", [
    T("Mechanic Name", required=True), T("Mechanic Code"),
    S("Claim Calc Rule", "PG Claim Calc Rule", required=True), TA("Claim Calc Description"),
    N("Tolerance Pct"), N("Tolerance Amount"), N("Authority Strictness Rank"),
    B("Requires Photo Evidence"), B("Is Active"),
    T("Short Name"),  # GATE-23: Mechanic.shortName, the UI's chip label
])
form("PG Seasonal Window", [
    T("Window Name", required=True), T("Window Code"),
    D("Window Start", required=True), D("Window End", required=True), N("Window Year"),
    N("Typical Uplift Pct"), S("Date Source", "PG Date Source"), B("Dates Estimated"), DT("Last Synced At"),
])
form("PG Authority Matrix", [
    T("Rule Name", required=True), N("Min Amount", required=True), N("Max Amount"),
    R("Mechanic", "PG Mechanic"), S("Account Tier", "PG Account Tier"),
    S("Required Authority Level", "PG Authority Level", required=True), N("Required Authority Level Code"),
    N("Authority Step Required"), N("Rule Order"), TA("Rule Notes"), B("Is Active"),
])
form("PG Policy", [
    T("Policy Name", required=True), T("Policy Key", required=True), S("Policy Scope", "PG Policy Scope"),
    S("Agent", "PG Agent"), N("Numeric Value"), T("Text Value"), T("Value Unit"),
    B("Is Enabled"), S("Honesty Tag", "PG AI Tag"), TA("Policy Description"), DT("Last Changed At"),
])
form("PG AI Settings", [
    # I7 (controller, 2026-09-25): readable by every internal role, so NO secret lives here -- the
    # "Secret Value" field was removed; prompts / model ids / policies only until O2 is answered.
    T("Setting Name", required=True), T("Setting Key", required=True), T("Setting Value"), N("Numeric Value"),
    B("Is Enabled"), N("Calls Today"),
    DT("Last Self-Test At"), S("Self-Test Result", "PG Self-Test Result"), TA("Setting Notes"),
])

# ---------------------------------------------------------------- money
form("PG Trade Budget", [
    T("Budget Title", required=True), R("Principal", "PG Principal", required=True),
    R("Brand", "PG Brand"), R("Category", "PG Category"), T("Fiscal Year"),
    D("Period Start"), D("Period End"), N("Budget Amount", required=True),
    N("Enveloped Amount"), F("Unallocated Amount", "Budget_Amount - Enveloped_Amount"),
    N("Rolling Forecast Amount"), TA("Budget Notes"),
])
form("PG Support Envelope", [
    T("Envelope Title", required=True), SEQ("Envelope Number", "ENV-"), T("Envelope Reference"),
    R("Principal", "PG Principal", required=True), R("Trade Budget", "PG Trade Budget"),
    D("Period Start", required=True), D("Period End", required=True),
    S("Envelope Status", "PG Envelope Status", required=True),
    N("Support Rate Pct"), N("Envelope Cap", required=True),
    N("Approved Commitments"), N("Pending Commitments"),
    F("Committed Amount", "Approved_Commitments + Pending_Commitments"),
    F("Available Amount", "Envelope_Cap - Approved_Commitments - Pending_Commitments"),
    N("Claimed Amount"), N("Settled Amount"), N("Paid Amount"),
    S("Budget Guard State", "PG Budget Guard"), T("Categories Covered"),
    TA("Expected Reporting"), D("Principal Approved On"), T("Approval Request Number"),
    DT("Positions Updated At"),
    T("Brand Codes"),  # GATE-18: SupportEnvelope.brandIds as comma-separated Brand Codes (checkEnvelope reads them)
])
form("PG Envelope Allocation", [
    T("Allocation Title", required=True),
    R("Support Envelope", "PG Support Envelope", extra=["Envelope Reference"], required=True),
    R("Category", "PG Category", required=True), R("Brand", "PG Brand"),
    S("Allocation Status", "PG Allocation Status", required=True),
    N("Allocated Amount", required=True), N("Approved Commitments"), N("Pending Commitments"),
    F("Committed Amount", "Approved_Commitments + Pending_Commitments"),
    F("Available Amount", "Allocated_Amount - Approved_Commitments - Pending_Commitments"),
    N("Claimed Amount"), N("Settled Amount"), TA("Allocation Notes"),
])
form("PG Envelope Request",
    sec("Request", [
        T("Request Title", required=True), SEQ("Request Number", "ENR-"),
        S("Request Type", "PG Request Type", required=True),
        # GATE-13 (controller ruling 5): stays required. The IR already has a "new envelope" concept (ARCH-08,
        # ent-support-envelope lifecycle): CF creates the PG Support Envelope row at status Requested first, then
        # raises this request against it; Activation flips it. The seed creates that Requested row for ER-2026-017.
        R("Support Envelope", "PG Support Envelope", extra=["Envelope Reference"], required=True),
        # coherence J-CF2/J-CF4, open question 8 (controller): the allocation row this request targets or
        # produced; lookup = the allocation's title; AutoFill off (never set anywhere in this slice)
        R("Envelope Allocation", "PG Envelope Allocation"),
        T("Principal Name"), N("Requested Amount", required=True), N("Current Cap"), N("Proposed Cap"),
        N("Requested Support Rate Pct"), D("Requested Period Start"), D("Requested Period End"),
        TA("Justification"), TA("Three-Party Objective"),
    ]) + sec("Principal Decision", [
        TA("Principal Decision Note"), D("Principal Decided On"), N("Approved Amount"),
    ]) + sec("Activation", [
        TA("Activation Note"), D("Activated On"),
    ]) + sec("Request", [
        # GATE-18 (Phase 5 gap check): appended to the live Request section (Editable at the Request StartEvent).
        # The display number convention (SequenceNumber + writable "<X> Reference") was missing here; brands feed
        # decideRequest's new envelope.
        T("Request Reference"), T("Brand Codes"),
    ]))

# ---------------------------------------------------------------- promotion
form("PG Promotion",
    sec("Proposal", [
        T("Promotion Title", required=True), SEQ("Promotion Number", "PRM-"), T("Promotion Reference"),
        R("Principal", "PG Principal", required=True),
        R("Retail Partner", "PG Retail Partner", required=True),
        R("Support Envelope", "PG Support Envelope", extra=["Envelope Reference"], required=True),
        R("Primary Category", "PG Category", required=True), R("Primary Brand", "PG Brand"),
        R("Seasonal Window", "PG Seasonal Window"), R("Promotion Owner", "PG Person"),
        TA("Objective", required=True), T("Success Metric"), N("Success Target"),
        D("Start Date", required=True), D("End Date", required=True),
        T("Requested Slots"), S("Origin", "PG Promotion Origin"),
        T("Source Promotion Number"), T("Source Promotion Id"),
    ]) + sec("Principal Agreement", [
        TA("Principal Agreement Note"), D("Principal Agreed On"), N("Agreed Support Rate Pct"),
    ]) + sec("Retail Partner Agreement", [
        TA("Retail Partner Agreement Note"), D("Retail Partner Agreed On"), T("Agreed Slots"),
    ]) + sec("Plan", [
        N("Planned Spend"), N("Planned Volume"), N("Store Count"), N("Line Count"),
        N("Forecast Volume Low"), N("Forecast Volume High"), N("Forecast Uplift Low Pct"),
        N("Forecast Uplift High Pct"), N("Forecast ROI"), N("Envelope Utilisation After Plan Pct"),
    ]) + sec("Routing", [
        N("Authority Required"), N("Required Authority Level"),
        S("Required Authority Label", "PG Authority Level"), N("Strictest Mechanic Rank"),
    ]) + sec("Funds Decision", [
        N("Funds Risk Score"), TA("Funds Decision Note"), D("Funds Approved On"),
    ]) + sec("Authority Decision", [
        TA("Authority Decision Note"), D("Authority Approved On"),
    ]) + sec("Terms", [
        S("Terms Language", "PG Language"), TA("Terms Text English"), TA("Terms Text Arabic"),
        A("Terms Document"), D("Terms Published On"),
    ]) + sec("Acceptance", [
        # GATE-14 (controller): the partner's commitment is free text ("End-cap in 6 stores"), like Requested /
        # Agreed Slots -- Text, not Number
        D("Terms Accepted On"), T("Accepted By Name"), T("Committed Slots"), TA("Acceptance Note"),
        T("ERP Order Reference"),
    ]) + sec("Execution", [
        DT("Readiness Window Closes At"), N("Stores Confirmed"), N("Stores Short"),
        N("Stores Verified"), N("Evidence Coverage Pct"), N("Open Issues"), D("Claim Window Closes On"),
    ]) + sec("Settlement", [
        N("Claimed Amount"), N("Settled Amount"), N("Recovered Amount"), N("Written Off Amount"),
        N("Principal Claimed Amount"), N("Principal Paid Amount"),
    ]) + sec("Review", [
        N("Actual Spend"), N("Actual Volume"), N("Baselined Uplift Pct"), N("Trade ROI"),
        D("Reviewed On"), T("Next-Cycle Draft Id"),
    ]) + sec("Plan", [
        # GATE-16/17 (Phase 5 gap check): appended to the live Plan section, Editable at Proposal and Build -- exactly
        # where the UI scopes stores and where the Budget Guardian may hold a plan in progress (Promotion.hold)
        TA("Store Codes"), B("On Hold"), T("Held By"), DT("Held At"), TA("Hold Reason"),
    ]) + sec("Routing", [
        N("Requested Spend"),  # GATE-17: the amount first submitted to funds (written at the Build submit)
    ]) + sec("Terms", [
        DT("Terms Generated At"),  # GATE-20: generateTerms at Publish Terms; sent = Terms Published On
    ]))
form("PG Plan Change",
    sec("Change", [
        T("Change Title", required=True), SEQ("Change Number", "CHG-"),
        R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
        S("Change Type", "PG Change Type", required=True), TA("Change Reason", required=True),
        N("Current Planned Spend"), N("Proposed Planned Spend"), N("Spend Delta"),
        T("Donor Promotion Reference"),
    ]) + sec("Routing", [
        N("Authority Required"), N("Required Authority Level"),
    ]) + sec("Funds Decision", [
        TA("Funds Decision Note"),
    ]) + sec("Authority Decision", [
        TA("Authority Decision Note"),
    ]) + sec("Apply", [
        TA("Apply Note"), D("Applied On"),
    ]))
form("PG Promotion Line", [
    T("Line Title", required=True), N("Line Order"),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    # GATE-11 (controller): SKU optional -- store-level lines (display, listing, flyer, sampling, loyalty) have
    # no SKU; Mechanic stays the required discriminator
    R("SKU", "PG SKU", extra=["SKU Code"]),
    R("Store", "PG Store", extra=["Store Code"]),
    R("Mechanic", "PG Mechanic", required=True),
    R("Plan Change", "PG Plan Change"),
    S("Line Status", "PG Line Status", required=True),
    N("Discount Pct"), N("Discount Per Unit"), N("Promo Price"), N("Free Units"), N("Unit Cost"),
    N("Display Fee"), N("Store Count"), N("Weeks"), N("Listing Fee"),
    N("Baseline Weekly Units"), N("Planned Quantity"), N("Forecast Quantity"), N("Planned Spend"),
    N("Actual Quantity"), N("Actual Spend"),
    F("Quantity Variance", "Actual_Quantity - Planned_Quantity"),
    F("Spend Variance", "Actual_Spend - Planned_Spend"),
    TA("Line Reason"),
    N("Unit Rate"), N("Target Quantity"),  # GATE-21: PromotionLine.unitRate (every mechanic) and targetQty
])
form("PG Store Readiness", [
    T("Readiness Title", required=True),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    R("Promotion Line", "PG Promotion Line", required=True),
    R("Store", "PG Store", extra=["Store Code"], required=True),
    S("Readiness Status", "PG Readiness Status", required=True),
    N("Planned Quantity", required=True), N("ERP Stock Quantity"), N("Shortfall Quantity"),
    N("Confirmed Quantity"), N("Received Quantity"),
    F("Receipt Variance", "Received_Quantity - Confirmed_Quantity"),
    S("Variance Resolution", "PG Variance Resolution"),
    DT("Confirmation Deadline"), DT("Confirmed At"), DT("Reminder Sent At"), B("Window Locked"),
    TA("Readiness Notes"),
    DT("Stock Checked At"), DT("Received At"),  # GATE-20: ERP stock check time (openReadiness), receipt time
])
form("PG Store Visit", [
    T("Visit Title", required=True),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    R("Store", "PG Store", extra=["Store Code"], required=True),
    R("Merchandiser", "PG Person"),
    S("Visit Status", "PG Visit Status", required=True),
    D("Planned Date"), DT("Visited At"), N("Route Order"),
    N("Checklist Total"), N("Checklist Done"), N("Completion Pct"),
    S("Issue Type", "PG Issue Type"), TA("Issue Note"), S("Issue Status", "PG Issue Status"), DT("Fix By"),
    TA("Voice Transcript"), N("Nudge Count"), DT("Last Nudged At"),
    # GATE-19 (Phase 5 gap check): planned time of day (scheduleVisit), the checklist items, and the field
    # updates / agent nudges as ordered JSON lists (the scalar Issue_* / Nudge_* fields keep the latest one)
    DT("Scheduled For"), TA("Checklist JSON"), T("Issue Owner"), TA("Updates JSON"), TA("Nudges JSON"),
])
form("PG Evidence", [
    T("Evidence Title", required=True),
    R("Store Visit", "PG Store Visit"),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    R("Store", "PG Store", extra=["Store Code"], required=True),
    S("Evidence Source", "PG Evidence Source", required=True), T("Captured By Name"),
    IMG("Photo"), T("Photo Url"), DT("Captured At"),
    N("Latitude"), N("Longitude"), N("Geofence Distance M"),
    S("Geofence Check", "PG Check Result"), S("Window Check", "PG Check Result"),
    S("Display Check", "PG Check Result"), S("Price Check", "PG Check Result"),
    N("SKUs Visible"), N("SKUs Expected"), N("AI Confidence"), TA("AI Note"),
    S("Evidence Verdict", "PG Evidence Verdict", required=True),
    S("Override Verdict", "PG Evidence Verdict"), TA("Override Reason"), T("Override By Name"),
] + ai_meta() + [
    # GATE-22: who checked the photo (AI or rules; blank while pending) and the illustrative shelf spec
    S("Check Source", "PG AI Tag"), TA("Illustration JSON"),
])

# ---------------------------------------------------------------- claims (downstream)
form("PG Claim",
    sec("Intake", [
        T("Claim Title", required=True), SEQ("Claim Number", "CLM-"), T("Claim Reference"),
        R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
        R("Retail Partner", "PG Retail Partner", required=True),
        T("Retailer Document Number"), T("Source Document Id"),
        S("Claim Format", "PG Claim Format"), S("Claim Language", "PG Language"),
        D("Claim Date"), D("Claim Period From"), D("Claim Period To"),
        N("Claimed Total"), N("Planned Spend"), N("Line Count"), N("Intake Confidence"),
        S("Intake By", "PG Actor Type"),
    ]) + sec("Validation", [
        N("Accepted Amount"), N("Disputed Amount"), N("Evidence Blocked Amount"), N("Duplicate Amount"),
        N("Write-off Amount"), TA("Validation Note"),
    ]) + sec("Write-off Decision", [
        TA("Write-off Decision Note"), D("Write-off Approved On"),
    ]) + sec("Settlement", [
        N("Settled Amount"), N("Recovered Amount"), N("Written Off Amount"),
        D("Settlement Completed On"), TA("Settlement Note"),
    ]))
form("PG Claim Document", [
    T("Document Title", required=True), T("Retailer Document Number"),
    R("Retail Partner", "PG Retail Partner"),
    R("Claim", "PG Claim", extra=["Claim Reference"]),
    A("Document File"), S("Document Format", "PG Claim Format"), S("Document Language", "PG Language"),
    S("Intake Channel", "PG Intake Channel"), DT("Received At"),
    S("Document Status", "PG Document Status", required=True),
    S("Extraction Source", "PG Extraction Source"), N("Extraction Confidence"),
    N("Extracted Total"), N("Extracted Line Count"), T("Extracted Promotion Reference"),
    D("Extracted Period From"), D("Extracted Period To"), TA("Extraction JSON"),
])
form("PG Settlement", [
    T("Settlement Title", required=True), SEQ("Settlement Number", "CN-"), T("Credit Note Reference"),
    R("Claim", "PG Claim", extra=["Claim Reference"], required=True),
    N("Settlement Amount", required=True), N("Settled Line Count"),
    S("Settlement Route", "PG Settlement Route", required=True),
    S("Settled By", "PG Actor Type"), T("Settled By Name"), DT("Approved At"),
    TA("Credit Note Text English"), TA("Credit Note Text Arabic"), A("Credit Note Document"),
    TA("E-Invoice JSON"), S("ERP Posting Status", "PG ERP Posting Status"),
    T("ERP Posting Reference"), DT("Posted At"), T("Idempotency Key"),
    B("Reversed"), TA("Reversal Reason"),
    TA("Allocations JSON"),  # GATE-21: per-line settled amounts [{lineId, amount}]
])
form("PG Claim Line", [
    T("Claim Line Title", required=True), N("Line Order"),
    R("Claim", "PG Claim", extra=["Claim Reference"], required=True),
    R("Promotion Line", "PG Promotion Line"),
    R("SKU", "PG SKU", extra=["SKU Code"]), R("Store", "PG Store", extra=["Store Code"]),
    T("Claimed Description"), T("Claimed Mechanic"),
    N("Claimed Quantity"), N("Claimed Rate"), N("Claimed Amount", required=True),
    N("Expected Amount"), F("Amount Variance", "Claimed_Amount - Expected_Amount"),
    N("Match Confidence"),
    S("Plan Check", "PG Check Result"), S("Evidence Check", "PG Check Result"), S("ERP Check", "PG Check Result"),
    N("Evidence Stores Verified"), N("Evidence Stores Required"), N("Evidence Blocked Amount"),
    B("Duplicate Flag"), T("Duplicate Of Reference"),
    S("Claim Line Status", "PG Claim Line Status", required=True),
    N("Accepted Amount"), N("Disputed Amount"), N("Recovered Amount"), N("Written Off Amount"),
    TA("Decision Reason"), S("Decided By", "PG Actor Type"), T("Decided By Name"), DT("Decided At"),
    R("Settlement", "PG Settlement", extra=["Credit Note Reference"]),
    # GATE-21: the retailer's own line reference (duplicate rule), the plan lines and stores a line claims
    # (comma-separated soft keys; the single references stay for one-to-one lines), and the line period
    T("Retailer Line Reference"), TA("Promotion Line Refs"), TA("Store Codes"), D("Period From"), D("Period To"),
])
form("PG Match Result", [
    T("Match Title", required=True),
    R("Claim Line", "PG Claim Line", required=True),
    N("Match Attempt"), DT("Matched At"), S("Matched By", "PG Actor Type"), S("Matching Agent", "PG Agent"),
    S("Plan Check", "PG Check Result"), S("Evidence Check", "PG Check Result"), S("ERP Check", "PG Check Result"),
    N("Claimed Amount"), N("Expected Amount"), F("Variance Amount", "Claimed_Amount - Expected_Amount"),
    N("Tolerance Pct Applied"), N("Confidence Score"),
    S("Match Outcome", "PG Match Outcome", required=True),
    TA("Rules Trace"), TA("Explanation"), B("Is Current"),
] + ai_meta())

# ---------------------------------------------------------------- claims (upstream)
form("PG Claim Pack",
    sec("Pack", [
        T("Pack Title", required=True), SEQ("Pack Number", "CPK-"), T("Pack Reference"),
        R("Principal", "PG Principal", required=True),
        R("Promotion", "PG Promotion", extra=["Promotion Reference"]),
        S("Pack Cadence", "PG Pack Cadence"), D("Pack Period From"), D("Pack Period To"),
        N("Pack Amount"), N("Promotion Count"), N("Evidence Coverage Pct"), N("Uplift Pct"),
        TA("Pack Summary"),
    ]) + sec("Principal Confirmation", [
        TA("Principal Decision Note"), D("Principal Confirmed On"), N("Confirmed Amount"),
    ]) + sec("Statement of Account", [
        T("Statement Number"), D("Statement Date"), N("Statement Amount"), A("Statement Document"),
    ]) + sec("Payment", [
        N("Payment Amount"), D("Payment Date"), T("Payment Reference"), A("Payment Proof"),
    ]))
form("PG Claim Pack Line", [
    T("Pack Line Title", required=True),
    R("Claim Pack", "PG Claim Pack", extra=["Pack Reference"], required=True),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    N("Planned Spend"), N("Actual Spend"), N("Claimed Amount"), N("Confirmed Amount"),
    N("Stores Verified"), N("Stores Total"), N("Evidence Coverage Pct"), N("Uplift Pct"),
    S("Pack Line Status", "PG Pack Line Status"),
])
form("PG Dispute", [
    # C1 (controller): applyIR REPLACES the case Model::Field, so the starter "Summary" is orphaned --
    # the card title must be an authored field, first, and never named "Summary".
    T("Dispute Title", required=True),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    R("Claim", "PG Claim", extra=["Claim Reference"]),
    R("Claim Line", "PG Claim Line"),
    R("Claim Pack", "PG Claim Pack", extra=["Pack Reference"]),
    S("Counterparty", "PG Counterparty", required=True), S("Raised By", "PG Dispute Party"),
    S("Dispute Reason", "PG Dispute Reason", required=True),
    N("Disputed Amount"), N("Recovered Amount"), N("Accepted Amount"), N("Written Off Amount"),
    DT("Raised At"), N("SLA Days"), D("SLA Due Date"), N("Escalated"), T("Escalated To Name"),
    T("Dispute Owner Name"),
    TA("Letter Text English"), TA("Letter Text Arabic"), DT("Letter Sent At"),
    TA("Counterparty Response"), DT("Responded At"),
    S("Resolution Outcome", "PG Resolution Outcome"), DT("Resolved At"), TA("Resolution Note"),
] + ai_meta() + [
    TA("Store Codes"), TA("Thread JSON"),  # GATE-21: disputed stores and the full message thread
])

# ---------------------------------------------------------------- facts + review
form("PG ERP Invoice", [
    T("Invoice Number", required=True), D("Invoice Date", required=True),
    S("Invoice Type", "PG Invoice Type"),
    # GATE-10 (controller): invoices are per retail partner and principal -- Store optional, Retail Partner required
    R("Retail Partner", "PG Retail Partner", required=True),
    R("Store", "PG Store", extra=["Store Code"]),
    R("SKU", "PG SKU", extra=["SKU Code"], required=True),
    T("Promo Code"), N("Quantity"), N("Unit Price"), N("Discount Per Unit"),
    F("Gross Amount", "Quantity * Unit_Price"), F("Discount Amount", "Quantity * Discount_Per_Unit"),
    F("Net Amount", "Quantity * Unit_Price - Quantity * Discount_Per_Unit"),
    T("ERP Order Reference"), S("Data Source", "PG Data Source"), B("Is Simulated"),
])
form("PG Sell-Out", [
    T("Sell-Out Title", required=True),
    # GATE-09 (controller): sell-out is reported per retail partner (required; AutoFill off like every
    # Reference here); store-level sell-out stays possible, so Store is optional
    R("Retail Partner", "PG Retail Partner", required=True),
    R("Store", "PG Store", extra=["Store Code"]),
    R("SKU", "PG SKU", extra=["SKU Code"], required=True),
    D("Week Start", required=True), N("Units Sold"), N("Sales Value"), N("Average Price"),
    B("Is Promo Week"), T("Promo Code"), S("Data Source", "PG Data Source"), B("Is Simulated"),
])
form("PG Scorecard", [
    T("Scorecard Title", required=True),
    R("Promotion", "PG Promotion", extra=["Promotion Reference"], required=True),
    R("Mechanic", "PG Mechanic"), S("Scorecard Scope", "PG Scorecard Scope", required=True),
    N("Planned Spend"), N("Actual Spend"), F("Spend Variance", "Actual_Spend - Planned_Spend"),
    N("Planned Volume"), N("Actual Volume"), N("Baseline Volume"), N("Incremental Volume"),
    N("Cannibalisation Volume"), N("Post-Promo Dip Volume"),
    F("Net Incremental Volume", "Incremental_Volume - Cannibalisation_Volume - Post_Promo_Dip_Volume"),
    N("Baselined Uplift Pct"), N("Trade ROI"), N("Effectiveness Score"), N("Evidence Coverage Pct"),
    S("Mechanic Verdict", "PG Mechanic Verdict"), D("Reviewed On"), B("Reviewed Before Next Cycle"),
    TA("AI Verdict Narrative"), TA("AI Caveats"),
] + ai_meta())

# ---------------------------------------------------------------- agents, AI, logs
form("PG Agent Run", [
    T("Run Title", required=True), S("Agent", "PG Agent", required=True),
    S("Trigger Type", "PG Trigger Type"), T("Trigger Detail"),
    DT("Started At"), DT("Finished At"), S("Run Outcome", "PG Run Outcome", required=True),
    TA("Actions Summary"), TA("Inputs JSON"), TA("Actions JSON"), N("Records Touched"), N("Value Handled"),
] + soft_keys() + [
    TA("Policy Values Applied"), N("Confidence"), T("Escalated To Role"), TA("Escalation Note"),
    T("Undo Reference"), B("Undone"), DT("Undone At"), T("Idempotency Key"),
    S("AI Tag", "PG AI Tag"), T("AI Model"), N("Tokens In"), N("Tokens Out"),
    B("Is Nudge"), T("Nudge Target Email"), TA("Nudge Message"), S("Nudge Language", "PG Language"),
    S("Nudge Status", "PG Nudge Status"),
    N("Tokens Total"), TA("Records Touched JSON"),  # GATE-22: the UI's single token total; every record touched
])
form("PG AI Output", [
    T("Output Title", required=True), S("AI Feature", "PG AI Feature", required=True),
] + soft_keys() + [
    S("AI Tag", "PG AI Tag"), TA("Output Text"), TA("Output Text Arabic"), TA("Output JSON"),
    S("Rules Verdict", "PG Brief Verdict"), S("AI Recommendation", "PG Brief Verdict"),
    N("Confidence"), TA("Sources"), T("AI Model"), DT("Generated At"), N("Tokens In"), N("Tokens Out"),
    B("Is Current"), T("Supersedes Id"), T("Generated By Name"),
    S("AI State", "PG AI State"),  # GATE-22
])
form("PG Activity Log", [
    T("Log Title", required=True), DT("Occurred At", required=True),
    S("Actor Type", "PG Actor Type", required=True), T("Actor Name"), T("Actor Role"),
    S("Agent", "PG Agent"), R("Agent Run", "PG Agent Run"), T("Action"),
] + soft_keys() + [
    TA("Detail"), TA("Reason"), N("Confidence"), N("Amount"), T("Before Value"), T("After Value"),
])
form("PG AI Conversation", [
    T("Conversation Title", required=True), S("Persona", "PG Persona"), T("User Email"), T("Session Id"),
    T("Page Context"),
] + soft_keys() + [
    TA("Question"), TA("Answer"), TA("Chart Spec JSON"), T("Tools Called"), T("Action Taken"),
    B("Action Confirmed"), S("Mode", "PG Conversation Mode"), S("Language", "PG Language"),
    T("AI Model"), DT("Asked At"), N("Tokens In"), N("Tokens Out"),
])

# ---------------------------------------------------------------- finalise
def title_of(fname):
    fields = FORMS[fname]
    for f in fields:
        if f["type"] == "Text":
            return f["name"]
    return None

errors = []
out_forms = []
for fields in FORMS.values():
    for f in fields: f["id"] = slug(f["name"])
for fname, fields in FORMS.items():
    names = set()
    ids = set()
    for f in fields:
        if f["name"] in ("Name", "Status", "Type") or f["name"].lower() in ("name",):
            errors.append(f"{fname}: reserved name {f['name']}")
        if f["id"] in ids: errors.append(f"{fname}: duplicate id {f['id']}")
        ids.add(f["id"]); names.add(f["name"])
        if f["type"] == "Reference":
            tgt = f["ref"]
            if tgt not in FORMS: errors.append(f"{fname}.{f['name']}: unknown ref {tgt}")
            else:
                tnames = {x["name"]: x for x in FORMS[tgt]}
                cols = [title_of(tgt)] + f.pop("_extra_lookup")
                lk = []
                for c in cols:
                    if c is None or c not in tnames: errors.append(f"{fname}.{f['name']}: lookup {c} not on {tgt}")
                    elif tnames[c]["type"] not in ("Text",): errors.append(f"{fname}.{f['name']}: lookup {c} is {tnames[c]['type']}")
                    else: lk.append({"name": c, "id": slug(c), "type": "Text"})
                f["lookup"] = lk
        if f.get("formula"):
            toks = set(re.findall(r"[A-Za-z_][A-Za-z0-9_]*", f["formula"]))
            missing = toks - ids - {x["id"] for x in fields}
            if missing: errors.append(f"{fname}.{f['name']}: formula tokens not fields {missing}")
    # sections must not collide with field names
    secs = {f.get("section") for f in fields if f.get("section")}
    clash = secs & names
    if clash: errors.append(f"{fname}: section/field name clash {clash}")
    ordered = []
    for f in fields:
        o = {k: f[k] for k in ("id", "name", "type") }
        for k in ("required", "section", "ref", "lookup", "referredList", "formula", "prefix", "padding"):
            if k in f: o[k] = f[k]
        ordered.append(o)
    out_forms.append({"name": fname, "fields": ordered})

used_lists = {f["referredList"] for fm in out_forms for f in fm["fields"] if f.get("referredList")}
unused = set(LISTS) - used_lists
if unused: errors.append(f"unused lists {sorted(unused)}")
if errors:
    print("\n".join(errors)); sys.exit(1)

slice_ = {
    "by": "kf-data-architect", "stage": "author-plan wave 2", "date": "2026-09-25",
    "conventions": {
        "ref": "Reference.ref is the target form NAME (forms in this spec carry no id; the engine keys forms by id||name and resolves names to PG_<Name>_A00 ids at apply).",
        "lookup": "first lookup column = the target's title field (first Text field); extra Text columns only where id-verified; AutoFill never set (API-create trap, CAFM).",
        "money": "Number (AED); never Currency. Percent fields end in 'Pct'.",
        "formulas": "dataform-only, Number target, + - * over same-form Number fields, depth <= 2 (Available written flat, not chained on Committed).",
        "record_numbers": "SequenceNumber (server-assigned) + a writable Text '<X> Reference' that carries the display number (story numbers like PRM-2026-0142 are seeded there).",
    },
    "lists": [{"name": n, "items": items} for n, items in LISTS.items()],
    "forms": out_forms,
}
dst = sys.argv[1] if len(sys.argv) > 1 else "runs/current/slices/data.json"
os.makedirs(os.path.dirname(dst), exist_ok=True)
json.dump(slice_, open(dst, "w"), indent=1, ensure_ascii=False)
nf = sum(len(f["fields"]) for f in out_forms)
print(f"wrote {dst}: {len(out_forms)} forms, {nf} fields, {len(LISTS)} lists")
