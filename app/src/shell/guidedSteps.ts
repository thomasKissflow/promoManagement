// The presenter's guided demo (2F), as data: Acts 1–9, the Close and the side trips from product/STORYLINE.md, each
// beat with the role and page it lands on, its talking point (the storyline shortened to 1–2 sentences) and the act's
// "shows" line. guided.logic.test.ts checks that every target is a registered screen, so a renamed page fails a test,
// not the demo.
import type { RoleKey } from "@/domain/types";

/** Where a Go button lands: a role's page or record (the role switches with it), or a presenter-only dev page. */
export type GuidedTarget =
  | { kind: "page"; role: RoleKey; page: string; record?: string; query?: string; detail?: string }
  | { kind: "dev"; path: "/dev/data"; label: string };

/** What Go does before it lands. Act 9's fast-forward reuses E5's presenter mechanism (fieldActivity.logic). */
export type GuidedAction = "act9-fast-forward" | "side-kam-fast-forward";

export interface GuidedBeat {
  id: string;
  /** Short name of the beat, e.g. "Faisal replies". */
  name: string;
  target: GuidedTarget;
  talkingPoint: string;
  /** Something the presenter must do or avoid on stage. */
  note?: string;
  action?: GuidedAction;
}

export interface GuidedScene {
  id: string;
  kind: "act" | "close" | "side";
  /** "Act 1", "Close" or "Side trip". */
  label: string;
  title: string;
  /** Stage time from STORYLINE, e.g. "2 min". */
  time: string | null;
  /** ★ in STORYLINE: an optional act. */
  optional: boolean;
  /** The act's "Shows" line from STORYLINE; null where the storyline has none (Act 8). */
  shows: string | null;
  beats: GuidedBeat[];
}

const RH = "PRM-2027-0007";

const SC = "PRM-2026-0142";

export const GUIDED_SCENES: GuidedScene[] = [
  {
    id: "act-1", kind: "act", label: "Act 1", title: "Where's the money?", time: "2 min", optional: false,
    shows: "Control over the whole trade spend in one screen; agents doing the work while people slept.",
    beats: [
      {
        id: "act-1", name: "Hessa's cockpit", target: { kind: "page", role: "executive", page: "cockpit" },
        talkingPoint: "The four pilot metrics live from records, and the agents' overnight work: 6 deductions read, 9 lines cleared for posting for AED 486K, 2 sent to the exception queue. Ask which retailer over-claimed most: Palmgate, then drill into its Summer Chill deduction and the postings by round on the money trail."
      }
    ]
  },
  {
    id: "act-2", kind: "act", label: "Act 2", title: "Prove this deduction is wrong", time: "4 min", optional: false,
    shows: "Evidence gates money; line-by-line matching; the agent's work is visible, and a person decides what it cannot.",
    beats: [
      {
        id: "act-2", name: "Mariam's deduction", target: { kind: "page", role: "claims", page: "inbox", record: "DN-PG-2291" },
        talkingPoint: "Palmgate deducted AED 468,200 against 420,000 planned; Claim Intake read it and the rules matched it to Summer Chill's lines, the Settler cleared 277,400 for posting, the evidence gate holds 36,000 for 3 stores without photos and the 22,800 duplicate is excluded. Record the match, send the dispute, link the deduction to Summer Chill (applied now because you are also the assignee) and close the remainder."
      },
      {
        id: "act-2-finance", name: "Finance review", target: { kind: "page", role: "claims", page: "finance-review", record: SC },
        talkingPoint: "The link moved Summer Chill to finance review; with 3 stores short of proof it is outside the Settler's limits, so the line decisions suggest Insufficient proof + Send to posting and Mariam records it. The proof rework opens with Rania, and the clean lines post once it closes."
      }
    ]
  },
  {
    id: "act-3", kind: "act", label: "Act 3", title: "Settle it without a fight", time: "3 min", optional: false,
    shows: "The retailer is a user inside the flow; fewer disputes, faster closure, and posting a person approves.",
    beats: [
      {
        id: "act-3-faisal", name: "Faisal replies", target: { kind: "page", role: "retail", page: "desk" },
        talkingPoint: "Faisal sees the dispute with the evidence already attached. He accepts the duplicate and 2 of the 3 stores, and sends a staff photo for Palmgate Motor City."
      },
      {
        id: "act-3-mariam", name: "Mariam resolves", target: { kind: "page", role: "claims", page: "disputes", record: "DSP-2026-031" },
        talkingPoint: "Mariam checks Faisal's photo and accepts it, and resolves both disputes: AED 58,800 disputed, 46,800 recovered, 12,000 accepted, caught before payment."
      },
      {
        id: "act-3-rework", name: "The proof rework closes", target: { kind: "page", role: "trade", page: "execution", record: SC },
        talkingPoint: "The Exception Queue Worker re-checks the proof rework and it passes now that the disputes are resolved. Rania returns Summer Chill to finance review and the round parks for posting.",
        note: "The presenter holds the initiator's slot: the return is recorded for Rania Aziz, and the screen says so."
      },
      {
        id: "act-3-posting", name: "Arjun approves the posting", target: { kind: "page", role: "finance", page: "posting", record: SC },
        talkingPoint: "Round 2 is parked as AED 421,400 in four documents from the posting rules: the credit note with per-line tax, the fund draw, the distributor share and the margin adjustment. Arjun approves it (no agent acts at posting approval) and the Simulated ERP posts it."
      },
      {
        id: "act-3-erp", name: "ERP on the next catch-up", target: { kind: "page", role: "finance", page: "erp" },
        talkingPoint: "The ERP references come back on the next catch-up, simulated and labelled so. The Settler's watch completes ERP posting and Summer Chill goes on to Halden's proof acceptance."
      }
    ]
  },
  {
    id: "act-4", kind: "act", label: "Act 4", title: "Show me what my support bought", time: "2 min", optional: true,
    shows: "One record proves both sides; the brand owner's trust.",
    beats: [
      {
        id: "act-4-accept", name: "Daniel accepts the proof", target: { kind: "page", role: "principal", page: "proof", record: SC },
        talkingPoint: "Halden sees the Principal Reporter's proof pack on the activity: the lines, proof per line, the verified photos and the posted documents it may see. Daniel accepts; a dispute would show the route it takes before he sends it."
      },
      {
        id: "act-4-mariam", name: "The claim pack", target: { kind: "page", role: "claims", page: "claim-packs", record: "CP-2026-014" },
        talkingPoint: "The Principal Reporter built Summer Chill's claim pack from the posted rounds: AED 444,200, spend by mechanic, 100% of spend with evidence, photos per store and the sell-out uplift. Mariam submits it to Halden."
      },
      {
        id: "act-4-daniel", name: "Daniel confirms", target: { kind: "page", role: "principal", page: "overview" },
        talkingPoint: "Daniel reviews the pack in his view and confirms it; the statement of account is generated and he records the payment proof."
      }
    ]
  },
  {
    id: "act-5", kind: "act", label: "Act 5", title: "Was the lift real?", time: "2 min", optional: false,
    shows: "Learning feeds the next decision automatically, but a human decides.",
    beats: [
      {
        id: "act-5", name: "Summer Chill's review", target: { kind: "page", role: "trade", page: "reviews", record: SC },
        talkingPoint: "Uplift over a seasonal baseline, computed in code: +33.94% gross, net 7,610.96 cases after cannibalisation and the post-promo dip. Display returned 21.35 incremental cases per AED 1,000 against 15.97 for price-off; close the review on the activity spine, which completes Summer Chill, and open the next-cycle draft.",
        note: "If Act 4 was skipped, Summer Chill waits on Halden's acceptance: use \"Accept as Halden (fast-forward, recorded)\" first, which records a real acceptance for the principal of record."
      }
    ]
  },
  {
    id: "act-6", kind: "act", label: "Act 6", title: "Build it right the first time", time: "3 min", optional: false,
    shows: "Nothing drafts outside an envelope; the budget is checked before approval.",
    beats: [
      {
        id: "act-6", name: "Rania builds Ramadan", target: { kind: "page", role: "trade", page: "new", record: RH },
        talkingPoint: "The planner's draft as a trade activity: seasonal festival, Palmgate at chain level, Halden co-funding 60%. The envelope goes to 97% and the Guardian proposes moving AED 40,000; the bounce check flags Al Ain and Ras Al Khaimah without targets and a crisps line that is not Halden's, and the live route names every approver and why: fix and submit."
      }
    ]
  },
  {
    id: "act-7", kind: "act", label: "Act 7", title: "The right keys, the right people", time: "3 min", optional: false,
    shows: "A two-step approval by authority, context at the point of decision, and governance you can see.",
    beats: [
      {
        id: "act-7-arjun", name: "Arjun's funds review", target: { kind: "page", role: "finance", page: "approvals", record: RH },
        talkingPoint: "Funds review runs because the envelope is at 97% under Governed, and funds risk is medium: Palmgate requests have run 18% above what was approved. Arjun approves with a note and 610K goes on to Farah Mansour, the Key Account Lead."
      },
      {
        id: "act-7-levels", name: "The levels decide", target: { kind: "page", role: "approver", page: "decisions", record: RH },
        talkingPoint: "Farah edits a line as co-author and approves level 1; levels 2 and 3 play as a labelled fast-forward. Level 4 runs because co-funding is 60% and 610K is above 500K, and Tariq reads the brief and approves.",
        note: "The presenter holds every approver slot: each decision is recorded for the approver of record, and the screen says so."
      },
      {
        id: "act-7-principal", name: "Halden approves", target: { kind: "page", role: "principal", page: "approvals", record: RH },
        talkingPoint: "After the internal chain, Daniel approves for Halden, which co-funds AED 366,000. A dispute would return it to Rania and bring it back through level 1."
      }
    ]
  },
  {
    id: "act-8", kind: "act", label: "Act 8", title: "Agreement and readiness", time: "2 min", optional: true,
    shows: null,
    beats: [
      {
        id: "act-8-terms", name: "Rania issues the agreement", target: { kind: "page", role: "trade", page: "promotions", record: RH, query: "tab=terms", detail: "Terms tab" },
        talkingPoint: "Generate the trade terms in Palmgate's format, in English and Arabic, and send them: the agreement is issued and the activity waits on Palmgate's acceptance on its portal."
      },
      {
        id: "act-8-accept", name: "Faisal accepts", target: { kind: "page", role: "retail", page: "terms", record: "TT-2027-0007" },
        talkingPoint: "Faisal accepts and commits the gondola-end slots: Ramadan Hydration 2027 is Scheduled, the order goes to the simulated ERP, and readiness runs because the seasonal type requires it."
      },
      {
        id: "act-8-readiness", name: "Stock readiness", target: { kind: "page", role: "retail", page: "readiness", record: RH },
        talkingPoint: "The ERP stock check flags 2 stores short. Faisal confirms quantities, then receipt: Palmgate Deira is 24 cases short, which requests a re-dispatch, and the Deadline Shepherd reminds, then locks.",
        note: "The receipt form starts at the confirmed cases: type 1,176 at Palmgate Deira to show the 24-case shortfall."
      }
    ]
  },
  {
    id: "act-9", kind: "act", label: "Act 9", title: "Proof at the shelf", time: "2 min", optional: false,
    shows: "Evidence captured where it happens; the claim is protected before it's ever filed.",
    beats: [
      {
        id: "act-9-joel", name: "Joel at the shelf", target: { kind: "page", role: "field", page: "today" }, action: "act9-fast-forward",
        talkingPoint: "Go moves the demo clock into the Ramadan window, labelled on screen: readiness is confirmed on the start date for the step's holder, the customer (recorded and labelled), so Ramadan is in execution, with simulated field activity. At Palmgate Al Barsha Joel photographs the gondola end (display present, 4 of 5 SKUs, old price tag) and logs the price issue.",
        note: "In a demo room keep the demo location: do not press \"Use this phone's location\"."
      },
      {
        id: "act-9-rania", name: "Rania's live status", target: { kind: "page", role: "trade", page: "execution" },
        talkingPoint: "The live status reads \"12 of 14 stores verified; 1 price issue; 1 store not yet visited\", and the Evidence Chaser has already nudged the missing store."
      },
      {
        id: "act-9-proof", name: "Proof on the activity line", target: { kind: "page", role: "trade", page: "execution", record: RH },
        talkingPoint: "Joel's photo lands on Palmgate Al Barsha's activity line in Execution & proof, with the old price tag that keeps it from counting until the store fixes it. 12 of the 14 display lines already carry verified shelf proof, so the claim is protected before it is ever filed."
      }
    ]
  },
  {
    id: "close", kind: "close", label: "Close", title: "Back to the cockpit", time: "30 s", optional: false,
    shows: "The loop closed: Summer Chill's proof and lessons became Ramadan's plan.",
    beats: [
      {
        id: "close", name: "Hessa's cockpit again", target: { kind: "page", role: "executive", page: "cockpit" },
        talkingPoint: "The numbers moved during the demo: disputed value caught before payment, evidence coverage, and Ramadan Hydration 2027 committed inside its envelope at 97%."
      }
    ]
  },
  {
    id: "side-agents", kind: "side", label: "Side trip", title: "The agent console", time: null, optional: true,
    shows: "Every agent's policy, recent runs and confidence thresholds.",
    beats: [
      {
        id: "side-agents", name: "Agent console", target: { kind: "page", role: "admin", page: "agents" },
        talkingPoint: "Each agent's policy, its runs with the confidence at the time of the run, Run now and Undo. Only the Straight-Through Settler clears money, by rules, and it never approves a posting.",
        note: "Run all agents drafts two more claim packs on the seed: use it only off the story path."
      }
    ]
  },
  {
    id: "side-escalation", kind: "side", label: "Side trip", title: "An approval past its deadline", time: null, optional: true,
    shows: "Kissflow marks a deadline; the Deadline Shepherd moves the item into its overdue step and the escalation can decide.",
    beats: [
      {
        id: "side-escalation", name: "Overdue twin", target: { kind: "page", role: "admin", page: "agents" },
        talkingPoint: "Winter Hair Rituals has waited at level 2 past its 3-day deadline. Run the Deadline Shepherd: it sets the breach flag and submits it into the overdue step, notifies Nadia, and Decisions shows it escalated.",
        note: "Run now on the Deadline Shepherd only; Run all also drafts two claim packs."
      }
    ]
  },
  {
    id: "side-routing", kind: "side", label: "Side trip", title: "No approver found, and segregation of duties", time: null, optional: true,
    shows: "No silent skip: a level nobody fills blocks the submit and alerts Admin; the initiator never approves.",
    beats: [
      {
        id: "side-routing", name: "Routing block", target: { kind: "page", role: "admin", page: "configuration", query: "tab=directory", detail: "Approver directory" },
        talkingPoint: "Retire DIR-01 and open Ramadan's builder: level 1 finds nobody, the submit is blocked and Admin is alerted. Make Rania the key account lead instead, and segregation of duties removes her: blocked again."
      }
    ]
  },
  {
    id: "side-guardian", kind: "side", label: "Side trip", title: "The Budget Guardian off the story path", time: null, optional: true,
    shows: "The Guardian checks every envelope, not only the one on stage.",
    beats: [
      {
        id: "side-guardian", name: "Guardian alerts", target: { kind: "page", role: "finance", page: "funds" },
        talkingPoint: "Winter Festival Crisps would take Orchardline FY26 H2 to 95%. The Guardian proposes moving AED 40,000 from Autumn Crisps Display, which brings it to 91.7%, by rules."
      }
    ]
  },
  {
    id: "side-kam", kind: "side", label: "Side trip", title: "A brand owner's dispute, routed by rule", time: null, optional: true,
    shows: "A dispute reaches its owner by the dispute route, on an SLA clock.",
    beats: [
      {
        id: "side-kam", name: "Routed to the initiator", target: { kind: "page", role: "trade", page: "execution", record: "PRM-2026-0147" }, action: "side-kam-fast-forward",
        talkingPoint: "After posting, Halden disputes Chill Back to School's proof on pricing at proof acceptance. The dispute route sends a Pricing Issue back to the initiator, Omar Haddad, the key account manager: he answers it here on Execution & proof, and it goes back to Halden to accept or dispute again."
      }
    ]
  },
  {
    id: "side-write-off", kind: "side", label: "Side trip", title: "A write-off for a small line", time: null, optional: true,
    shows: "Small, unrecoverable amounts close on a rule, with an approval on record.",
    beats: [
      {
        id: "side-write-off", name: "Write-off", target: { kind: "page", role: "claims", page: "disputes", record: "DSP-2026-028" },
        talkingPoint: "Dunefresh could not support AED 3,400 of a loyalty claim; Arjun approved the write-off because it is below the recovery threshold, on record from before the rebase."
      }
    ]
  },
  {
    id: "side-arabic", kind: "side", label: "Side trip", title: "Arabic trade terms, right to left", time: null, optional: true,
    shows: "The partner's own format, in both languages.",
    beats: [
      {
        id: "side-arabic", name: "Arabic terms", target: { kind: "page", role: "retail", page: "terms", record: "TT-2026-0153" },
        talkingPoint: "Palmgate's terms in English and Arabic side by side, the Arabic set right to left."
      }
    ]
  },
  {
    id: "side-excel", kind: "side", label: "Side trip", title: "A second claim format", time: null, optional: true,
    shows: "One intake reads every retailer's format.",
    beats: [
      {
        id: "side-excel", name: "Dunefresh's Excel claim", target: { kind: "page", role: "claims", page: "inbox", record: "DF-CLM-0612" },
        talkingPoint: "Dunefresh sends claims as Excel. The same Claim Intake read DF-CLM-0612.xlsx into a deduction, and the Settler cleared its line for posting overnight."
      }
    ]
  },
  // ── Phase 4 (rebase T4.2): change requests and the claim loop ──
  {
    id: "side-cancel-during", kind: "side", label: "Side trip", title: "Cancel during the campaign", time: null, optional: true,
    shows: "A cancel in market needs the level-2 person, waits for the step holder, and closes on the cancellation approver's decision.",
    beats: [
      {
        id: "side-cancel-during", name: "Omar applies Khalid's cancel", target: { kind: "page", role: "trade", page: "promotions", record: "PRM-2026-0150", query: "tab=approvals" },
        talkingPoint: "Crisps Bulk Rebate is in market, so only Khalid, the level-2 person from the directory, could cancel; his request waits for Omar, who holds the step (M2). Apply it as Omar: the agreement was issued, so it goes to Salma at level 3 and Souqline is notified."
      },
      {
        id: "side-cancel-during-l3", name: "Salma cancels at level 3", target: { kind: "page", role: "approver", page: "decisions" },
        talkingPoint: "Salma approves under Cancellation approvals: the activity is cancelled and rejected in the same session with the reason. Try raising a cancel as Rania first: the refusal names Khalid."
      }
    ]
  },
  {
    id: "side-cancel-after", kind: "side", label: "Side trip", title: "Cancel after the end", time: null, optional: true,
    shows: "After the end the finance controller decides first, then level 3; a cancellation can be reversed.",
    beats: [
      {
        id: "side-cancel-after", name: "Omar applies Grace's cancel", target: { kind: "page", role: "trade", page: "promotions", record: "PRM-2026-0144", query: "tab=approvals" },
        talkingPoint: "Bars Back to School ended on 10 Sep with no line proof, so any actor of record may cancel; Grace raised it and Omar applies it. It goes to the finance controller first."
      },
      {
        id: "side-cancel-after-approvals", name: "Hessa, then Salma", target: { kind: "page", role: "approver", page: "decisions" },
        talkingPoint: "Approve as Hessa (finance controller), then as Salma at level 3, or reverse with a note to send it back to execution with the flag off."
      }
    ]
  },
  {
    id: "side-revise", kind: "side", label: "Side trip", title: "Revise within the window", time: null, optional: true,
    shows: "A dates-only change inside 15 days re-approves at the first level of record only.",
    beats: [
      {
        id: "side-revise", name: "Rania submits the revise", target: { kind: "page", role: "trade", page: "promotions", record: "PRM-2026-0161", query: "tab=approvals" },
        talkingPoint: "Palmgate moved its spring catalogue a week: Rania's draft moves Spring Water Multipack to 8 Apr – 7 May, dates only. She holds Approved, so it applies at once (M1) and goes back to level 4, the first level of record."
      },
      {
        id: "side-revise-l4", name: "Tariq re-approves", target: { kind: "page", role: "approver", page: "decisions", record: "PRM-2026-0161" },
        talkingPoint: "Only Tariq re-approves; the principal step does not run for a dates-only revise, and the activity is back at Approved on its new dates."
      }
    ]
  },
  {
    id: "side-claim", kind: "side", label: "Side trip", title: "Unclaimed, claimed, retroactive", time: null, optional: true,
    shows: "What nothing matched goes to the sales unit to claim; a claim can create a retroactive activity straight to finance review, and the rest closes on a rule.",
    beats: [
      {
        id: "side-claim", name: "Meera claims DF-CLM-0607", target: { kind: "page", role: "approver", page: "decisions" },
        talkingPoint: "Dunefresh's AED 9,800 tasting line matched nothing, so it waits for the South claimers; claim it as Meera as a retroactive activity for Halden Spring. The over-claim guard refuses anything above AED 9,800, and the new activity lands straight at finance review."
      },
      {
        id: "side-claim-record", name: "The deduction closes matched", target: { kind: "page", role: "claims", page: "inbox", record: "DF-CLM-0607" },
        talkingPoint: "The whole remainder was claimed, so DF-CLM-0607 closes as Matched and points at the retroactive activity."
      },
      {
        id: "side-claim-close", name: "Close SQ-DN-3296 with a write-off", target: { kind: "page", role: "claims", page: "inbox", record: "SQ-DN-3296" },
        talkingPoint: "Khalid claimed AED 12,000 of Souqline's deduction to Soap Bulk Deal; AED 6,600 is left. Mariam picks Dispute, Charge-back or Write-off, and a write-off waits for Commercial Finance."
      },
      {
        id: "side-claim-writeoff", name: "Arjun approves the write-off", target: { kind: "page", role: "finance", page: "approvals" },
        talkingPoint: "Arjun approves the AED 6,600 write-off with a note on record, and the deduction completes."
      }
    ]
  },
  // ── Phase 5 (rebase T5.2): agreements and rebates ──
  {
    id: "side-agreement", kind: "side", label: "Side trip", title: "Agreement, monthly accrual, rebate settlement", time: null, optional: true,
    shows: "An annual agreement is approved at two levels and by the principal; the Rebate Accruer (Rules) accrues each ended month once; the settlement is reviewed, posted by a person and completed on the simulated ERP.",
    beats: [
      {
        id: "side-agreement", name: "Tariq approves level 2", target: { kind: "page", role: "approver", page: "decisions" },
        talkingPoint: "Halden × Dunefresh is at level 2: routing named Salma (Sales Unit Head, South) and Tariq (Commercial Director) from the directory. Salma approved; Tariq approves under Agreement approvals, and it goes to Halden, who has workspace access."
      },
      {
        id: "side-agreement-principal", name: "Daniel approves for Halden", target: { kind: "page", role: "principal", page: "approvals" },
        talkingPoint: "Daniel sees only Halden's agreements. Approving makes it Active: Next_Accrual_Date is set per term, and any Active or Expired agreement with the same principal, entity and customer would be superseded."
      },
      {
        id: "side-agreement-accrue", name: "The Rebate Accruer runs", target: { kind: "page", role: "finance", page: "rebates" },
        talkingPoint: "Run the Accruer now (it also runs on the first catch-up of each month): every month since the agreement started that has ended falls due (the two before this one), so it accrues each term once — the flyer at AED 48,000 ÷ 12, the volume slab on Halden's sell-in to Dunefresh at the band the month falls in, zero rows kept — and opens one settlement per month at finance review."
      },
      {
        id: "side-agreement-review", name: "Mariam reviews the later month", target: { kind: "page", role: "claims", page: "rebates" },
        talkingPoint: "Open the later month's settlement (the volume slab in band 2): each accrual row is split like an activity with its own co-funding and Halden's margin. Send to posting approval parks the documents with simulated ERP numbers."
      },
      {
        id: "side-agreement-post", name: "Arjun posts it", target: { kind: "page", role: "finance", page: "posting" },
        talkingPoint: "Under Rebate settlements Arjun approves and posts: a person, never an agent (D29). Send back would reverse the parked set first."
      },
      {
        id: "side-agreement-erp", name: "The ERP references return", target: { kind: "page", role: "finance", page: "erp" },
        talkingPoint: "Complete ERP posting when the simulated references come back: the settlement completes and its accrual rows close."
      },
      {
        id: "side-agreement-statement", name: "Halden's rebate statement", target: { kind: "page", role: "principal", page: "rebates" },
        talkingPoint: "Daniel reads both agreements: what each month accrued, Halden's share of the base, and where each settlement stands, with the debit note number once posted."
      }
    ]
  },
  {
    id: "side-data", kind: "side", label: "Side trip", title: "Demo data", time: null, optional: true,
    shows: "The demo world is anchored to today and resets to its starting state.",
    beats: [
      {
        id: "side-data", name: "Demo data", target: { kind: "dev", path: "/dev/data", label: "Demo data" },
        talkingPoint: "Record counts per entity, how far the world is shifted and the demo clock. Reset demo is here too."
      }
    ]
  }
];
