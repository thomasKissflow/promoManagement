# Moving the POC's AI features from Gemini to Kissflow Custom Agents

Status (2 Dec 2026): the six agents are LIVE on `Promotion_Management_POC_A00` (R1100), created by the AI builder with
agent-only provisioning (`kf provision-agents` once, nothing else touched, nothing placed on a page). All six contracts
read back Ready. The app's screens still call Gemini; rewiring them is the next step.

| Agent | agentId |
|---|---|
| Claim Document Reader | `AgEdgg48MNOP` |
| Shelf Photo Inspector | `AgEdgg4_E7Oa` |
| Approval Brief Writer | `AgEdgg4v1VPg` |
| Dispute Letter Drafter | `AgEdgg5kJtul` |
| Trade Terms Translator | `AgEdgg6IKOMh` |
| Governance Explainer | `AgEdgg6q7zjE` |

First live run on the POC: Claim Document Reader on a fictional PDF debit note returned the header and all three lines
as valid `lines_json`, amounts exact, in 19 s.

How to call one (server side, the project's access keys): upload `POST /upload/2/{acct}/?_application_id={app}` with
{name, size, key, mimeType} → PUT the bytes to the returned Url; then `POST /application/2/{acct}/{app}/sdk/agent/{id}/execute`
with `{"InputData":{...}}` (a file is `{Key, FileName, Size}`) and read `GET .../execution/{ExecutionId}`. In the custom
UI use `kf.client.uploadFile`, `kf.app.getAgent(id).execute` and `onExecutionComplete`.

## Why
- The Gemini key leaves the app bundle (today it ships only with `BUNDLE_AI_KEY=1`, and keys expire).
- Runs happen server-side in Kissflow, as the signed-in user, against a published agent definition.
- Tested first on a throwaway app (Leave Desk, R1100, 1 Dec 2026): a text agent answers in 5–7 s; a file agent read a
  clean PDF debit note and a noisy scanned JPG credit note exactly (all fields), caught a VAT mismatch, and refused to
  invent values on a non-claim photo (about 11 s per run, upload about 1 s).

## What stays the same
"Code computes, AI explains" (D12, D18) is unchanged. Agents that write text still write `{tokens}` for every figure;
our code fills them in and the grounding check refuses any number the facts do not hold. Agents that read documents or
photos only report what they see; our code checks totals and decides verdicts.

## Agent limits that shaped the design (from the builder and the Leave Desk test)
- Inputs: Text, Number, Boolean, or ONE Attachment (PDF/PNG/JPG, 5 MB), up to 15.
- Outputs: 1–10 typed fields (string, number, boolean), no arrays; `MaxOutputItems` gives several rows (used for claim
  lines and term clauses).
- No audio input. No workflow-step trigger: an agent runs from a page section or from our UI through the SDK.
- A number output cannot be empty (a missing amount comes back 0), so every read number has a `*_found` boolean or a
  rule that 0 means "not printed".
- About 5 minutes per run; up to 5 tools (not used here).

## The agents

| # | Agent | Replaces (catalogue) | What it does | How we migrate it | Triggered by |
|---|---|---|---|---|---|
| 1 | Claim Document Reader | Claim document reader (F7) | Reads a retailer deduction note (PDF or scan, English and/or Arabic): header, then every claim line with amount and confidence | Same fields as `claimReaderPrompt`; the lines come back as one JSON text output (`lines_json`). `checkReading` stays in code | Claim record → "Read the document": file uploaded with `kf.client.uploadFile`, then `execute`; result saved to the claim |
| 2 | Shelf Photo Inspector | Shelf photo check and partner photo check (F6) | Says whether a promo display is present, which listed SKUs are faced, and the shelf-tag price | One agent for both; `check_price` off for partner photos. `priceReading` and verdicts stay in code | Field capture after the photo is taken; partner reply and dispute screens when a partner photo is attached |
| 3 | Approval Brief Writer | Approval brief (F4) | Six-section brief for the General Manager; recommendation starts with the rules verdict | Facts, findings and verdict passed in; our parser still refuses a recommendation that disagrees with the verdict | Decisions page, opening an activity at the GM step |
| 4 | Dispute Letter Drafter | Bilingual dispute letter (F9) | English and Arabic dispute letter, line by line, from the evidence | Same task text and tokens; both languages grounding-checked | "Draft dispute" in the claim and the dispute composer |
| 5 | Trade Terms Translator | Trade terms in Arabic (F5) | Translates the agreement clauses to formal Arabic, keeping every number and name | Clauses in and out as JSON text (`clauses_json` → `clauses_ar_json`) | Terms panel → "Translate to Arabic" |
| 6 | Governance Explainer | Why a line did not match (F8), claim pack narrative (G4), review verdict (F10), next-cycle rationale (G5), why this forecast range (F1), Budget Guardian's explanation (G6), funds risk explanation (F2) | Short grounded explanations for the role reading the screen | One agent; our code passes the kind, the task sentence, facts and findings (the task texts stay in `aiFacts.logic.ts`) | The "Why" or explanation card on each screen when it opens, cached on the record as today |
| — | stays on Gemini for now | Copilot "Ask" (F11) | Multi-turn questions over the records with tool calls | Not migrated: agents keep no chat state and their tools are integration actions, not our in-app data tools | Ask panel |
| — | stays on Gemini for now | Voice update (F12) | Turns a spoken field update into fields | Not migrated: agents accept no audio. Option later: browser speech-to-text, then a text agent | Field capture microphone |
| — | retired | AI self-test | Checks the AI connection | Replaced by each agent's contract `Readiness` | Admin · AI settings |

## The prompt sent to the AI builder

> Change to the existing app Promotion_Management_POC_A00 (Promotion Management - POC) on R1100. AGENT-ONLY
> PROVISIONING: run only `kf provision-agents --app Promotion_Management_POC_A00`. Do NOT run apply, generate or
> deploy. Do NOT change, add or remove flows, fields, roles, records, pages, navigation, the custom UI or automations;
> this app has its own custom UI and data, and they must stay exactly as they are. Do not place the agents on any page.
> Never delete anything.
>
> Add these 6 Custom Agents. Shared rules for every agent's instructions: companies, brands and people are fictional;
> the distributor is Crescent Bay Distribution in the UAE; code has already computed every figure and made every
> decision, the agent reads or explains and never decides; in any text output, write every amount, count, percentage,
> reference or date ONLY as its {token} from the facts input, never type a digit yourself; no calendar dates or years in
> text; plain business English in sentence case; never use the words successfully, seamless, unlock or please. Arabic
> text is Modern Standard Arabic for a Gulf business reader, keeps the same {tokens}, and keeps brand, store and product
> names in Latin script. No tools on any agent.
>
> (The six agent definitions follow, exactly as listed in the next section.)
>
> After provisioning, list each agent's name and agentId and its Readiness. If anything would touch more than the
> Agents, stop and ask me first.

**Builder reply and change (2 Dec 2026):** the builder accepts `MaxOutputItems` only from 1 to 10 and held all six
agents (nothing created). Ruling: agents 1 and 5 return their rows as one JSON text output with `MaxOutputItems` 1, so
there is no row cap and our parser validates the JSON as it validates Gemini's today:
- Claim Document Reader outputs: `doc_number`, `retailer`, `languages`, `document_total`, `total_found` (boolean),
  `note`, `lines_json` (array of {line_no, retailer_ref, description, quantity|null, amount, confidence}).
- Trade Terms Translator output: `clauses_ar_json` (array of {key, title, text|null, items[]}, same order and counts).
The definitions below are as first sent; these two replace agents 1 and 5's outputs.

### Agent definitions (as first sent)

**1. Claim Document Reader**: reads a retailer deduction note and returns its claim lines.
- Inputs: `document` (Attachment, required: PDF, PNG or JPG).
- Outputs, MaxOutputItems 40, one item per claim line, the header repeated on every item: `doc_number` (string, as
  printed), `retailer` (string, English name), `languages` (string: "en", "ar" or "en,ar"), `document_total` (number,
  printed total in AED), `note` (string, one or two sentences on what the document is and anything hard to read, no
  dates), `retailer_ref` (string), `description` (string, English, translated if only Arabic), `quantity` (number, 0
  when not printed), `amount` (number, AED), `confidence` (number 0–1 for that line).
- Instructions: copy numbers exactly as printed; never add up or correct anything (code checks totals); never invent a
  line; if the document is not a deduction note, return one item with empty strings, zeros and say so in `note`.

**2. Shelf Photo Inspector**: reports what a shelf photo shows.
- Inputs: `photo` (Attachment, required: PNG or JPG), `store_name` (Text, required), `sku_names` (Text, required: the
  promoted SKU names, one per line), `tag_sku_name` (Text, optional), `check_price` (Boolean, optional).
- Outputs, MaxOutputItems 1: `display_present` (boolean: a gondola end with a branded header or banner),
  `skus_seen` (string: the visibly faced SKU names, one per line, copied exactly from `sku_names`, only ones you can
  see), `price_tag_found` (boolean), `price_tag_read` (number: the shelf-tag price in AED for `tag_sku_name`, 0 when
  not found or `check_price` is false), `confidence` (number 0–1 for the whole reading), `note` (string: one sentence of
  what you see, no numbers, describe, do not judge).
- Instructions: report only what is visible; you do not decide whether the store passes; code and a person do.

**3. Approval Brief Writer**: the one-screen brief for the General Manager.
- Inputs: `facts` (Text, required: one fact per line as `{key} = value (label)`), `findings` (Text, required: one per
  line, computed by code), `verdict` (Text, required: "Approve", "Approve with note" or "Hold"), `has_forecast`
  (Boolean).
- Outputs, MaxOutputItems 1: `what`, `why`, `cost`, `forecast`, `risks` (strings, one or two sentences each),
  `recommendation` (string: starts with exactly the verdict, then what the approver should ask for, from the findings).
- Instructions: what is asked, why, what it costs against the envelope, the forecast (say there is none when
  `has_forecast` is false), the risks, and a recommendation that never suggests a different verdict.

**4. Dispute Letter Drafter**: a firm, polite bilingual dispute letter.
- Inputs: `facts` (Text, required), `findings` (Text, required: the line-by-line evidence), `max_words` (Number).
- Outputs, MaxOutputItems 1: `letter_en` (string), `letter_ar` (string).
- Instructions: from Crescent Bay Distribution to the retailer's claims desk: what we accept, what we dispute line by
  line with the evidence, and the reply window. Greeting to {contact}; sign off with {analyst} and {analystTitle}. Short
  paragraphs separated by blank lines. The Arabic letter is a faithful letter in Arabic, not a word-for-word copy. At
  most `max_words` words each (default 220).

**5. Trade Terms Translator**: agreement clauses into formal Arabic.
- Inputs: `partner_name` (Text, required), `clauses_json` (Text, required: a JSON array of {key, title, text, items}).
- Outputs, MaxOutputItems 20, one item per clause in the same order: `key` (string, unchanged), `title_ar` (string),
  `text_ar` (string, empty when the English text is empty), `items_ar` (string, the translated items, one per line, same
  count and order).
- Instructions: formal, contractual Modern Standard Arabic for the partner's claims desk in the UAE; keep every number,
  amount, date, reference, store, SKU and company name exactly as in the English (Latin script, Western digits).

**6. Governance Explainer**: short grounded explanations on the app's screens.
- Inputs: `kind` (Text, required: one of match_explainer, pack_narrative, review_verdict, next_cycle_rationale,
  forecast_explainer, guardian_note, funds_risk_note), `task` (Text, required: what to write, given by the app),
  `facts` (Text, required), `findings` (Text, optional), `max_words` (Number).
- Outputs, MaxOutputItems 1: `text` (string).
- Instructions: do exactly the `task`, for the role it names, within `max_words` (default 80); use only the facts and
  findings; never judge or suggest a decision unless the task asks; keep line breaks the task asks for.

## How the app uses them (switched 2 Dec 2026)
- Every prompt builder in `app/src/ai/features.ts` attaches its agent (`AgentSpec` in `app/src/ai/agents.ts`): the
  inputs, the file if any, and how the agent's answer maps back to the JSON the feature already parses. Every parser,
  token grounding check, verdict check and totals check is unchanged, so a wrong agent answer is refused the same way a
  wrong Gemini answer was.
- `runAi` (`app/src/ai/runtime.ts`) sends a prompt to its agent when the agents are reachable, otherwise to Gemini.
  Reachable means: inside Kissflow (the SDK: `kf.api` for the agent endpoints, `kf.client.uploadFile` for files), or in
  local development with `VITE_PG_AI_AGENTS=1` (launch config `pg-web-agents`, through the dev proxy, which uploads files
  server-side). Plain `npm run dev`, Vitest and Playwright never reach the agents.
- A feature with an agent needs no AI key once the agents are reachable; AI settings marks those features "Kissflow
  agent" and the meter records each run at $0 with its latency.
- Files: names are given the extension of their type (Kissflow rejects a PDF named without ".pdf",
  KISSFLOW_ERROR_20417); phone photos in HEIC or WebP are redrawn as JPEG first.
- Copilot and voice still need Gemini; with no key in the build they fall back to rules as before.

## Verified live (dev proxy against the live agents, 2 Dec 2026)
| Feature | Screen | Result |
|---|---|---|
| Self-test | Admin · AI settings | Governance Explainer, 7.7 s, $0 |
| Why a line did not match (×2) | Claim DN-PG-2291 | grounded explanations with tokens, 9–14 s |
| Claim document reader | Claim DN-PG-2291, illustrative PDF | 5 lines, total AED 468,200, code check shown; one of three runs misread PG-DS-7813 as PG-PO-7813 and the code check flagged it ("1 read line matches no stored line"); the other two read all five exactly; 18–21 s |
| Approval brief | Decisions, PRM-2026-0166 | six sections, recommendation starts with the rules verdict, grounded |
| Shelf photo check | (API) illustrative gondola-end PNG | display present, all three SKUs, tag AED 7.80 read exactly, 14 s |

`npm run agents:check` (2 Dec 2026): all 13 agent features ok on the seed's own facts, through the same parsers and
grounding checks, 10–25 s each, 218 s in total, no Gemini key used. Run it again after any agent change.

## Gemini-only features retired for now (2 Dec 2026)
The Gemini key expired. Ask (F11) and the voice update (F12) have no agent, so with no key they now show **Work in
progress: needs a Gemini or other LLM API key** (Ask's panel is closed; voice falls back to typing, read by rules).
An admin can paste a Gemini key in **Admin · AI settings → Gemini or other LLM API key**: it is kept in that browser's
storage only, never shown again, never written to Kissflow, sent only to Google, and removable. In this one-account
demo the presenter's Admin role gates it (opening an Admin page switches to Admin); gating by the real Kissflow role is
a follow-up. Only Gemini is wired; another provider needs its own transport.

## Can Ask (and custom reports) run on Kissflow agents? Probe, 2 Dec 2026
**Why it does not today.** Ask is a multi-turn tool loop: Gemini function calling over 8 typed tools that run in the
browser on the loaded records (over-claims, envelope position, exception queue, promotion summary, claim status,
disputes due, agent runs, returns by mechanic). A Kissflow agent keeps no conversation and its tools are integration
actions on the server, so it cannot call our in-browser tools.

**How it can.** Split the loop: an agent PLANS (which of our tools, with which arguments), code runs the tools exactly
as today, and a second short agent run PHRASES the answer from the tool results (the existing numeric guard still
strips any figure the tools did not return). Conversation memory is passed in as text (the last two turns).

**Probe** (`npm run ask:probe -- <plannerId> <reportId> Leave_Desk_A00`; throwaway agents "Ask Planner Probe"
`AgEdhwcMavDW` and "Report Spec Probe" `AgEdhwclyJ1P` on the Leave Desk test app):
- Ask planning: **10/10** questions chose exactly the expected tools and arguments (one-tool questions, a two-tool
  question, a follow-up that needed the earlier turn's claim id, and "the weather in Dubai" correctly answered with no
  tool and a reason). 5–9 s per plan; every call was then run by our real tools on the seed.
- Custom reports: the agent returns a report spec (dataset, filters, group-by, measures, sort, limit, chart) and code
  computes it. **4/4** real requests produced specs code computed (disputed by retailer, top 5 promotions by planned
  spend, Palmgate claimed vs accepted by month, claim lines and average claim by mechanic); "staff salaries" was refused
  with a reason. 7–9 s per spec. The agent never produces a number; code does.

**Cost of the switch.** An Ask answer becomes two agent runs (plan about 6 s, phrase about 10 s: about 15–20 s against
about 3–5 s on Gemini). Needs two agents on the POC (Ask Planner, Ask Answerer; reports reuse the planner pattern with a
Report Spec agent), the loop rewired to plan → run tools → phrase, and a Reports panel that renders the computed spec as
a chart and a table. The voice update still needs audio, which agents cannot take (option: browser speech-to-text,
then a text agent).
