# Kissflow target app — read-only inventory (2026-09-24)

Source: `tooling/kf/inventory.mjs`. Raw outputs are in `12-kissflow-app-inventory.json` and `12-connector-metadata.json`. Nothing was written to Kissflow.

## App
- `Promotion_Management_POC_A00`, "Promotion Management - POC", status **Draft** (an empty shell).
- Flows: **none** (0 forms, 0 processes, 0 boards, 0 lists).
- Roles: only the defaults **Admin** and **User**.
- Custom UI components: none yet. The first zip upload will create one; later redeploys update it in place (the CAFM `redeploy-ui` pattern).

## Connectors subscribed on the account (62), and what matters for Promotion Governance
| Connector | Version | Actions (triggers) | Use in the POC |
|---|---|---|---|
| **IDP connector (Intelligent Document Processing)** | 1.0.0 | Autofill a process form · Autofill a board form · Autofill a dataform · Create dataset records · Map data to a custom JSON schema | **Native "Kissflow IDP"** for the deck's claim: read retailer deduction notes into claim records. A Phase 3 probe decides whether the Claim Intake agent uses it (via an integration) or Gemini in the page |
| **Gemini** | 1.0.2 | Generate content · Summarize document · Analyze image · Validate data · Translate content · Categorize content · Compare two documents · Custom prompt · Generate email draft | Native AI actions inside Kissflow integrations: shelf-photo check, dispute draft or translation as "built into Kissflow" stitches |
| **SAP S/4HANA** | 1.0.0 | Create a purchase requisition · Make an API request · Fetch vendor list · Fetch material master data | A real ERP connector for the "ERP stays system of record" story. The POC still simulates the ERP (no SAP tenant), but the connector shows the production path |
| **XE.com** | 1.0.0 | Convert currency | Multi-country envelopes (AED / SAR / QAR …) |
| **Twilio** | 1.1.0 | Send an SMS · Send a WhatsApp message | Evidence Chaser nudges and retailer alerts (sandbox or integration-ready) |
| **Microsoft Teams**, Slack, Google Chat | — | Send a channel or chat message | Approval notifications |
| **Kissflow Process / Dataform / Board / Dataset** | 3.7.6 / 1.5.4 / 2.1.0 / 2.0.14 | Dataform triggers: item added / updated / deleted; create, update, fetch items | Flow stitches (a **Dataform connector exists** here, unlike the CAFM tenant's gap) |
| **Scheduler by Kissflow** | 1.0.7 | Daily / weekly / monthly / yearly triggers | Clock-driven agents (Evidence Chaser, Deadline Shepherd) server-side in production |
| Webhooks · HTTP 2.0 · Email · Run script · Control · Delay | — | — | External calls, notifications, scripted logic |
| Open AI, Google Calendar, Google Sheets, Microsoft Excel, DocuSign, Adobe Sign | — | — | Optional extras (e.g. an e-signature on the balance confirmation) |

## Implications
1. The deck's **"Kissflow IDP"** is real on this account as an **integration connector**. It works in integrations, not as an in-form widget. The honest story: "Kissflow IDP reads the document inside a Kissflow integration; our agent adds matching and confidence."
2. Integrations still need a human to **turn them on** (CAFM lesson). Native IDP and Gemini stitches are showcases that Thomas activates; the demo's primary path stays in the custom UI and agent layer.
3. The empty app means the blueprint phase can design cleanly, with no migration.
