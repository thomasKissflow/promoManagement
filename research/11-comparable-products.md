# Comparable products — what the market shows (for experience design)

Researched 2026-09-24 by web search. These are vendor claims, used to decide what "expected" and "differentiating" look like. **Never quote a vendor's outcome numbers as ours.**

## 1. Enterprise TPM (the principal-side incumbents)
| Product | What it offers (vendor claims) | UX patterns worth borrowing |
|---|---|---|
| **Salesforce, now "Agentforce Consumer Goods"** TPM | KAM-led planning, funds and budgets, claims (manual vs "interfaced" deductions). Spring '26: agents surface promotion insights, exceptions and next actions *alongside* TPM workflows | Insights **in the flow**, not a separate AI page; exception-first work queues |
| **Aforza** (on Salesforce + Google Cloud) | Planning calendars, promotion builder, full P&L visibility, disaggregation, automated accruals, claims in the same platform. Tailored UX per Finance / RGM / Sales / KAM. Vertical AI "Ava" surfaces risks and opportunities | **Role-tailored workspaces**; guided workflows that surface the right action at the right time |
| **SAP Trade Promotion Planning & Mgmt**, Joule agents | Planning calendars, budget allocation, scenario simulation, workflow. Joule: 40+ agents by Q1 2026, but no TPM-specific agent found | Calendar + scenario simulation |
| **Anaplan TPM** | Calendars, mechanics, funding, approvals, pre-event ROI / P&L at all levels | **Pre-event P&L** on the builder |
| **o9 Solutions** | Simulates every event before execution with a full P&L forecast from historical response models | Simulation before commit |
| **Infor TPM** | Scenario planning, what-if, variance analysis | What-if sliders |

**Takeaway:** the incumbents all sell **plan and simulate**. The deck's point stands: they're analytics-heavy, principal-side, long to deploy, and weak on evidence and two-sided settlement. Our builder should still feel as good as theirs (calendar plus pre-event P&L), but our **hero is control and evidence**.

## 2. Deductions / claims automation (the finance-side specialists)
| Product | Claims | Pattern |
|---|---|---|
| **HighRadius** Deductions | AI extraction and ingestion of claim data, matching to documents by reference numbers, validity prediction with confidence scores, auto-resolve high confidence | **Confidence score + auto-resolve threshold** |
| **Transformance ClaimIQ** | Vision-language models read retailer deduction memos from any format (they claim ~97%) with no OCR templates. Every recommendation has a confidence score and supporting evidence inline | **Evidence inline beside the recommendation** |
| **Confido, TrewUp, Glimpse** | Agents harvest backup documents from 100+ retailer portals; validate deductions against TPM to catch over-claiming | **Portal harvesting agent**, validation against the promotion plan |

**Takeaway:** "read any format, match with confidence, auto-resolve above a threshold, show evidence inline" is the current bar for claims. Our Claim Intake Agent, match confidence and Straight-Through Settler meet it. **Our differentiator is two-sided**: the same record proves the retailer deduction and the principal claim.

## 3. Retail execution / image recognition
| Product | Claims |
|---|---|
| ParallelDots ShelfWatch, Infilect, FORM, CT Vision, Pazo, FieldPie | A photo of a shelf or display is analysed for facings, prices, promotions and planogram compliance; flags gaps instantly; SKU-level recognition |

**Takeaway:** a photo check with an instant verdict is now expected. Our version: Gemini vision checks that the **agreed display is present**, the **promo price tag is visible and correct**, and the **promoted SKUs are seen**. Add a **geofence check** (photo taken at the store) and a timestamp. It is labelled AI with a confidence score, and a human can override. We don't claim SKU-level planogram science.

## 4. Post-event analysis (method for "was the lift real?")
- **Baseline** = expected sales without the promotion (trend + seasonality). **Incremental** = actual − baseline. **Lift %** = incremental ÷ baseline.
- Adjust for **cannibalisation** (a promoted SKU pulls from sister SKUs) and the **post-promo dip** (demand pulled forward). **Halo** means spillover to other products or periods.
- **Trade ROI** = (incremental gross profit − promo cost) ÷ promo cost.
- For our POC: a deterministic baseline (moving average with seasonality from the synthetic sell-out history), then cannibalisation and dip computed in code (**Rules**). AI writes the verdict and caveats (**AI+Rules**). This keeps "code computes, AI explains" intact.

## 5. Kissflow's own AI (public claims, kissflow.com/platform/ai, fetched 2026-09-24)
**Runtime, for app users:**
- "Get answers from your data" / **Kissflow Assist**: natural-language questions over boards and processes.
- **Document extraction**: upload a document; AI extracts the data and maps it to fields.
- Field suggestions.
- "Agents can research and apply policy decisions".

**Build time:** build with prompts, iterate with chat, AI formula generation, app analysis.

The page names the models Gemini, GPT and Llama. All features are optional and can be switched off.

**Status for us: DOCUMENTED publicly, VERIFY on our tenant and plan** (the CAFM plugin found no runtime AI; the deck says "Kissflow IDP"). If the probe confirms, we show native **document extraction** and **Assist** as "built into Kissflow" moments next to our Gemini-powered agents. That's a stronger Kissflow story than our own AI alone.

## 6. What this means for our experience
1. **Role workspaces, not one app with hidden buttons** (Aforza, Salesforce). Eight genuinely different first screens.
2. **Insight in the flow**: AI briefs sit on the approval card, the claim line and the builder, not on an "AI page".
3. **Exception-first queues** for Claims and Commercial Finance: the work is the exceptions, ranked by value at risk.
4. **Pre-event P&L on the builder**, with a forecast range, so it feels as capable as enterprise TPM.
5. **Confidence + evidence inline** for every match and every photo verdict.
6. **Two-sided proof** as the signature interaction: one promotion record, with a retailer view and a principal view of the same evidence.
7. **An agents' activity timeline**, visible and auditable. Nobody in the TPM market shows agent work transparently; that's a differentiator we can own.

Sources:
- [Salesforce Consumer Goods TPM](https://www.salesforce.com/consumer-goods/trade-promotion-management-software/)
- [Trailhead: claims management](https://trailhead.salesforce.com/content/learn/modules/claims-management-basics-in-consumer-goods-cloud/get-started-with-claims)
- [Corrao Group: Spring '26 CG Cloud notes](https://corraogroup.com/blog/2026/02/salesforce-spring-26-spring-release-notes-consumer-goods-cloud-edition/)
- [Aforza TPM](https://aforza.com/trade-promotion-management/)
- [Anaplan TPM](https://www.anaplan.com/applications/trade-promotion-management-app/)
- [o9 promotion simulation](https://o9solutions.com/solutions/revenue-growth-management/promotion-management-simulation-optimization)
- [Infor TPM](https://www.infor.com/products/trade-promotion-management)
- [HighRadius deductions](https://www.highradius.com/product/deductions-management-automation-software/)
- [Transformance ClaimIQ](https://www.transformance.ai/solutions/deductions)
- [ParallelDots display compliance](https://www.paralleldots.com/resources/blog/retail-display-compliance-image-recognition)
- [FORM image recognition](https://www.form.com/ir-off-premise/)
- [Tredence: uplift & halo](https://www.tredence.com/blog/decoding-the-metrics-a-deep-dive-into-calculating-promotion-effectiveness)
- [TrewUp: TPE metrics](https://www.trewup.com/blog/trade-promotion-effectiveness-metrics-formulas-roi)
- [Kissflow AI platform](https://kissflow.com/platform/ai/)
- [SAP Joule agents 2026](https://www.savictech.com/insights/sap-joule-agentic-platform-40-agents-2026/)
