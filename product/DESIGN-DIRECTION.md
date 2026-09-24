# Design direction — Promotion Governance (Phase 1 · design section 4)

Status: **confirmed by Thomas 2026-09-24 (shell B · Console)**. Produced with impeccable `shape` (product register) on top of `PRODUCT.md`. Once confirmed, it becomes the seed for `DESIGN.md` (tokens and components) in Phase 2.

Image generation isn't native in this harness, so impeccable's image probes were replaced by three live HTML shell probes rendered in chat: A Ledger, B Console, C Statement.

## 1. Summary
A light-first, dense-but-calm product UI for a distributor's commercial team, finance-grade and evidence-first.

- The brand carries one **berry** signature, drawn from the palette seed and also Kissflow's magenta petal.
- Meaning lives in a small set of **fixed semantic channels**: proof, attention, critical, AI.
- The product's signature object is the **proof mark**, which shows whether money is backed by evidence.

## 2. Primary user action (per screen)
Each role's landing screen answers one question in under a second, then offers one primary action:
- CFO: "is spend under control and proven?"
- Claims: "what's the highest-value exception?"
- Finance: "which envelope is at risk?"

The first action is the obvious next step, e.g. *Open exception* or *Review draft*.

## 3. Direction
**Mood phrase:** *an assay office at noon.* Cold daylight on steel, figures in black ink, and one berry hallmark that certifies the proof.

**Scene sentence (forces light):** a finance director and a head of revenue management watch on a projector in a lit meeting room while analysts work at desks in office daylight. Merchandisers check phones in bright hypermarket aisles. So the design is **light first**, with a dark mode as secondary.

**Colour strategy:**
- **Restrained chrome** (white canvas, cool neutrals, one berry accent, about 10% of the surface).
- A **full semantic palette for status and data**, each colour always paired with a text label or icon.

**Anchors:**
- **Ramp**: AI inside finance flows, clear money states.
- **Linear**: density, calm, status handling.
- **Stripe Dashboard**: money precision, tables, empty and error states.

**Recommended shell: B · Console.**
- A graphite left rail frames a white canvas. It reads with authority on a projector and separates navigation from work.
- It carries the **white Kissflow lockup** unconditionally (master §7.3: a rail that's dark in both themes uses the dark-ground lockup).
- It stays Ramp-like rather than terminal-dark.
- A is the calmer alternative; C suits document-heavy record pages but weakens role navigation.
- The field phone view uses a light bottom tab bar whichever shell is chosen.

## 4. Palette (OKLCH, contrast verified)
| Token | OKLCH | ≈ hex | Role | Contrast |
|---|---|---|---|---|
| `--bg` | `oklch(1 0 0)` | #ffffff | Canvas (pure white per seed guidance) | — |
| `--surface` | `oklch(0.978 0.003 262)` | #f7f8fa | Panels, table stripes | — |
| `--rail-light` | `oklch(0.962 0.005 262)` | #f1f2f6 | Second neutral layer (toolbars, light rail in dark mode) | — |
| `--rail` | `oklch(0.25 0.015 262)` | #1b2029 | Graphite nav rail (shell B) | — |
| `--border` | `oklch(0.915 0.006 262)` | #e1e3e7 | Hairlines | — |
| `--ink` | `oklch(0.22 0.018 262)` | #161b23 | Body text | 17.3:1 on white |
| `--muted` | `oklch(0.53 0.018 262)` | #666c77 | Secondary text | 5.3:1 white · 4.95:1 surface |
| `--primary` | `oklch(0.47 0.19 348)` | #9f0e6d | **Berry**: primary actions, selection, brand, links | white text 7.6:1 |
| `--primary-soft` | `oklch(0.965 0.022 348)` | #ffeef6 | Selected rows, active nav (light) | berry text 6.8:1 |
| `--proof` | `oklch(0.52 0.125 152)` | #1c7d43 | Verified, evidence met, settled, recovered | white 5.2:1 · on soft 4.8:1 |
| `--attention` | `oklch(0.74 0.15 75)` | #e19b1b | Pending, at risk (fills and bars only; text uses `--attention-ink`) | ink on it 7.3:1 |
| `--attention-ink` | `oklch(0.48 0.10 62)` | #854f15 | Attention text | on soft 6.2:1 |
| `--critical` | `oklch(0.555 0.19 30)` | #ca3324 | Blocked, disputed, breached | white 5.2:1 |
| `--critical-ink` | `oklch(0.50 0.18 30)` | #b32517 | Critical text | on soft 5.9:1 |
| `--ai` | `oklch(0.52 0.095 212)` | #007789 | **AI output only**: cards, chips, the Ask entry | white 5.3:1 · on soft 4.9:1 |
| `--*-soft` | L≈0.97, low chroma per hue | — | Tinted backgrounds for proof, attention, critical, AI | see above |

**Colour rules:**
- **AI teal is reserved for model output and the controls that call the model** (the Travel honesty rule, with a new hue that avoids the AI-purple cliché).
- Rules output uses a neutral "Rules" chip. Agents use neutral graphite chips with a robot glyph; AI text *inside* an agent note still wears teal.
- **Charts** use a categorical ramp separate from the status channels: Kissflow petal blue, berry, orange, green, plus graphite for "other". Status colours never double as chart categories on the same screen.
- **Party identity** (brand owner vs retailer) uses monogram chips and position, not hue.
- **Dark mode:** the same roles re-balanced (bg ≈ `oklch(0.17 0.012 262)`, raised surfaces lighter, soft tints darker, berry lifted to ~L 0.66). The tokens are written in three blocks (`:root`, `prefers-color-scheme` guarded, `[data-theme=dark]`) per master §7.2.

## 5. Typography
- **IBM Plex Sans** for all UI (one family, several weights), with **IBM Plex Sans Arabic** as the matched Arabic companion.
  - Chosen for its engineered, precise voice.
  - It avoids the Inter default.
- **IBM Plex Mono** only for reference ids (PRM-2026-0142), document numbers and code-like values.
- **Tabular figures** (`font-variant-numeric: tabular-nums`) on every number.
- Fixed rem scale, ratio about 1.2: **12 · 13 · 14 (base) · 16 · 19 · 23 · 28**.
- Weights: 400 body, 500 labels, 600 headings and key figures.
- Self-hosted (`@fontsource`), because the Kissflow Custom UI iframe must not depend on external font hosts.

## 6. Shape, depth, motion
- **Radius:** 6 px on controls, 8 px on panels. Precise, not bubbly.
- **Borders and depth:** hairline 1 px borders. Almost no shadows, except popovers and dialogs (Stripe-like). **No nested cards**; dense lists are bordered rows.
- **Density:** comfortable-compact. 36 px rows in tables and 32 px controls on desktop; 44 px touch targets on phone.
- **Motion** (150–220 ms, ease-out-quart), used only to convey state:
  - rows enter the agent timeline
  - a number that changes during the demo **counts to its new value** (state feedback, e.g. "caught before payment" rising)
  - the proof ring fills when evidence lands
  - the lifecycle strip advances
- No page-load choreography. Every animation has a `prefers-reduced-motion` alternative.

## 7. Signature visual components (look)
| Component | Visual rule |
|---|---|
| **Proof mark / coverage ring** | A small ring that fills with proof green by evidence coverage (11/14). When the evidence gate is fully met it becomes a solid **hallmark seal** with a check. Blocked stores show as critical ticks on the ring. It's the brand's signature, used on promotions, claim lines, evidence tiles and the cockpit's evidence metric. |
| **Instrument rows** (cockpit metrics) | **Not** the big-number-small-label card template (an impeccable ban, and a CAFM review note). Each metric is a row: label · value (tabular, 15–16 px, 600) · a bullet bar with a target tick · delta note. They read like a controller's instrument panel (see the probes). |
| **Envelope bar** | One segmented bar (settled, claimed, committed, available) in graphite and berry tints, with the "this plan" segment hatched while building. It turns attention or critical colour past 90% / 100%. |
| **Lifecycle strip** | 10 compact segments. Completed segments are ink, the current one berry, gated ones show a small proof or critical glyph, future ones outline. |
| **AI card** | A full hairline border in AI teal with a teal-soft background, an "AI" chip, the text, and a footer line "Gemini · basis: … · 2 min ago" with expandable sources. **No side stripes** (an impeccable ban). An "AI + rules" card shows the rules verdict chip next to the AI text. |
| **Rules chip / agent chip** | Neutral graphite outline, with a sigma glyph for Rules and a robot glyph for agents. An agent run row: avatar · action · reason · confidence value · undo. |
| **Match row** | Three small check glyphs (plan · evidence · ERP), a confidence value with a thin bar, the amount right-aligned in tabular figures, and an expand chevron for the AI explanation. |
| **Evidence tile** | A photo thumbnail with verdict chips below (display ✓ · SKUs 4/5 · price ✗), a geofence pin badge and a timestamp. An override is available to the role. |

**Icons:** Lucide (outline, 1.5 px stroke), one set everywhere. **Loader:** the Kissflow petal boot spread (master §7.4 dismissal rules), the only loader. **Empty states** teach the next action. **Skeletons, not spinners.**

## 8. Layout strategy
- **Shell B:**
  - a graphite rail (role nav, collapsible to icons)
  - a top bar (search ⌘K, **Ask** in AI teal, agents indicator, tasks)
  - a white canvas on a 12-column grid
  - the **Ask** panel docks on the right, pushing content instead of overlaying it
- **Landing pages** follow their EXPERIENCE.md archetype: command, queue, operations and so on. Two pages look alike only if they share a job.
- **Record pages** (Promotion 360, Claim): header with the lifecycle strip → tabs → a master-detail body, with a right-hand context panel for AI briefs and the activity log.
- **Phone (field):** single column, bottom tab bar, a full-width primary action (Capture), and camera-first flows.

## 9. Key states (every screen)
- Loading (skeleton)
- Empty (teaches the next action)
- Error (says what happened and what to do, scoped to the failing widget)
- First run
- **All clear**, e.g. "No exceptions. The agents cleared 9 lines overnight."
- Simulated: an honest "Simulated ERP" / "Demo clock +5 days" chip
- AI unavailable: the stored result with its age, or computed facts only

## 10. Interaction model
- Clicking any number drills down to its records.
- Row click opens the record in place (master-detail) rather than in a modal.
- The copilot can draft or act only after an inline confirm.
- Approve/reject actions give instant optimistic feedback followed by a read-back confirmation ("Saved to Kissflow · 0.8 s").
- Role switching (presenter only) animates the task landing in the new role's queue, the single most convincing Kissflow moment.

## 11. Content voice
- Plain, direct and specific, like a controller explaining a variance.
- Sentence case. Numbers in AED with thousands separators, formatted in code.
- AI text is short, cites its basis, and never uses the words "successfully", "seamless" or "unlock".
- Bilingual generated documents (EN/AR).

## 12. What this is NOT
- Not near-monochrome: semantic colour is present on every screen, but only where it means something.
- Not white-space-heavy.
- No empty dashboards.
- No pill-toggle nav.
- No floating AI bubble.
- No gradient text, glassmorphism, side-stripe callouts or identical card grids.
- Not the big-number SaaS stat-card template.

## 13. Hand-off notes
- **Phase 2** turns this into `DESIGN.md` (full token set + component specs) and the React build.
- The Kissflow `/author-review` prototype gets this accent, radius and density passed to `kf-design-director`, so the prototype matches the direction instead of bare Beacon.
- Impeccable references for implementation: `product.md`, `layout.md`, `typeset.md`, `colorize.md`, `interaction-design.md`, `harden.md`.
