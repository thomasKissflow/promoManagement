# Third-party integrations — candidates (verify each before promising)

Principle (from the deck): **the ERP stays the system of record.** Kissflow reads masters and balances and sends requests the ERP validates. For a generic POC with no real ERP, we build a **mock ERP** with a realistic API surface, so "record order to ERP" and "post credit note" are real calls to *something*, labelled as simulated.

| # | Integration | Purpose in the story | Real or mock | Evidence / status |
|---|---|---|---|---|
| I1 | **ERP (SAP S/4-style) mock** | Masters (article, customer, site, price), stock, sell-in invoices, sales orders, credit-note posting | **Mock service** with SAP-like OData shapes | Our build; label "Simulated ERP". Could be a Kissflow dataform set acting as the ERP, or a tiny Node service |
| I2 | **E-invoicing (UAE PINT-AE / KSA ZATCA-style credit note)** | Settlement produces a structured credit-note document (UBL XML) | Mock submission, real-looking document | Regulatory hook from deck slide 22; the format needs verifying before it's claimed |
| I3 | **Gemini API** | All AI features, vision (shelf photos, claim docs), Live voice | Real | Proven in CAFM and Travel |
| I4 | **Google Maps / Places** | Store map, geofence check that the photo was taken at the store | Real (Thomas has a key; use sparingly) | Used in Travel |
| I5 | **Islamic calendar API (e.g. Aladhan)** | Ramadan / Eid windows for the promo calendar and season-aware forecasting | Real, free | VERIFY availability and CORS |
| I6 | **Public holidays API (e.g. Nager.Date)** | National days, school holidays per country | Real, free | VERIFY GCC coverage |
| I7 | **FX rates (e.g. Frankfurter / ECB)** | Multi-country (AED / SAR / QAR / KWD / OMR / BHD) budgets in one currency | Real, free | VERIFY GCC currencies (some are pegged; they may be missing from the ECB set) |
| I8 | **Weather (Open-Meteo)** | Demand drivers (beverages or ice cream in heat) in the forecast | Real, free | Proven in CAFM |
| I9 | **Product data (Open Food Facts)** | Enrich the SKU master with images and nutrition for a realistic catalogue | Real, free | VERIFY; generic brands only |
| I10 | **Sell-out / POS data feed (retailer)** | Uplift baseline input; the deck's missing "sell-out visibility" | Mock feed (CSV/API) | Synthetic |
| I11 | **Email** | Notifications, claim intake by email (the agent reads attachments) | Kissflow Email connector (send); intake mocked | Integrations ship off; a human turns them on |
| I12 | **WhatsApp / SMS (e.g. Twilio)** | Evidence-chaser nudges to field reps, retailer alerts | Mock or sandbox | Needs an account; "integration-ready" tile otherwise (CAFM D17) |
| I13 | **Microsoft Teams / Slack webhook** | Approval notifications with approve/reject deep links | Real webhook if a workspace is available | VERIFY |
| I14 | **Kissflow native integrations** | Flow stitches (budget approved → envelope ledger; claim settled → posting record) | Real, but turn-on is human-only and failed in CAFM | Showcase; primary logic lives in the agent / UI layer |
| I15 | **Document e-signature (mock)** | Principal signs the balance confirmation / SOA | Mock | |

**To decide in design:** which of these are *real* in the POC (recommended: Gemini, Maps, one calendar API, FX, weather, the mock ERP, e-invoice document generation) vs "integration-ready" tiles.
