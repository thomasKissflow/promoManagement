# Open questions (planning phase)

Asked one at a time in chat. The answers move into `../DECISIONS.md`.

| # | Question | Why it matters | Default if unanswered |
|---|---|---|---|
| Q1 | **Whose system is it?** Distributor in the middle (the deck), a brand owner, or a retailer | Decides the primary roles, which parties are external, and whether NESTO's store allocation is a core module or a partner view | Distributor in the middle (deck thesis); principal and retailer as external parties |
| Q2 | Include the **stock readiness** stage (NESTO allocation → dispatch → receipt variance)? | Adds 3–4 roles and a whole branch | Include as a lighter step inside Execute |
| Q3 | External parties as a **real Kissflow Portal** or as **app roles** first? | Portal is unverified for us; affects security and row scoping | App roles first; Portal as a later optional phase (CAFM precedent) |
| Q4 | **Agents**: truly autonomous (small service + scheduler) or in-page with a demo "fast-forward"? | Architecture, cost, hosting | Hybrid: agent core that runs in-page for the POC and can move to a service; every run logged in Kissflow |
| Q5 | **Tenant and app id**: the dev tenant development-r1100 again? New app id? | Backend phases | Same dev tenant, new app (ask for the id when we get there) |
| Q6 | **Region flavour**: GCC (AED, Ramadan, AR/EN) as in the sources, or neutral global? | Seed data, calendar, bilingual UI | GCC flavour, fictional brands; EN first with Arabic/RTL ready |
| Q7 | **Stack**: React + TS (CAFM) or vanilla modules (Travel)? | UI build | React + TS + Tailwind, CAFM-style service seam (demo ↔ Kissflow) |
| Q8 | **Audience and demo length**: management pitch, hackathon judges, prospects? | Guided-demo design, depth | Mixed exec + ops, 15–20 min guided storyline plus free exploration |
| Q9 | Branding: Kissflow lockup + a fictional product name, or a fictional distributor brand? | Identity | Kissflow lockup + product name (e.g. "Promotion Governance"), fictional distributor "Demo Distribution Co." |
| Q10 | "just cause we have time we should have multiple useless phases": read as **"should NOT have useless phases"**? | Phase plan shape | Assumed: small, meaningful phases, none as filler |
