import { Link } from "react-router-dom";
import { Inbox, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/ui/Button";
import { DataTable } from "@/ui/DataTable";
import { EmptyState } from "@/ui/EmptyState";
import { Money } from "@/ui/Money";
import { Panel } from "@/ui/Panel";
import { Skeleton } from "@/ui/Skeleton";
import { StatusChip } from "@/ui/StatusChip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/Tabs";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { BarList } from "@/ui/charts/BarList";
import { ColumnAxis, ColumnChart } from "@/ui/charts/ColumnChart";
import { DivergingBars } from "@/ui/charts/DivergingBars";
import { AiCard } from "@/ui/signature/AiCard";
import { AgentChip, RulesChip } from "@/ui/signature/Chips";
import { EnvelopeBar } from "@/ui/signature/EnvelopeBar";
import { EvidenceTile } from "@/ui/signature/EvidenceTile";
import { InstrumentRow } from "@/ui/signature/InstrumentRow";
import { LifecycleStrip } from "@/ui/signature/LifecycleStrip";
import { MatchRow } from "@/ui/signature/MatchRow";
import { ProofRing } from "@/ui/signature/ProofRing";
import { ShelfIllustration } from "@/ui/signature/ShelfIllustration";

const NOW = Date.parse("2026-09-24T10:00:00Z");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const ROWS = [
  { ref: "PRM-2026-0142", name: "Summer Chill", partner: "Palmgate Hypermarkets", spend: 420000, stage: "Claim" },
  { ref: "PRM-2027-0007", name: "Ramadan Hydration 2027", partner: "Palmgate Hypermarkets", spend: 610000, stage: "Build" },
  { ref: "PRM-2026-0131", name: "Back to School Lunchbox", partner: "Dunefresh Supermarkets", spend: 186200, stage: "Review" }
];

export default function Gallery() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-3 border-b border-border bg-bg px-6">
        <h1 className="text-md font-semibold">Component gallery</h1>
        <span className="text-sm text-muted">Promotion Governance design system</span>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Link to="/" className="text-sm text-primary underline">
            Back to the app
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-10 p-6">
        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" icon={<Plus />}>New promotion</Button>
            <Button>Send back</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Write off</Button>
            <Button variant="primary" loading>Saving</Button>
            <Button disabled>Unavailable</Button>
            <Button size="sm">Small</Button>
          </div>
        </Section>

        <Section title="Status chips">
          <div className="flex flex-wrap gap-2">
            <StatusChip>Draft</StatusChip>
            <StatusChip tone="proof">Settled</StatusChip>
            <StatusChip tone="attention">Pending funds</StatusChip>
            <StatusChip tone="critical">Blocked by evidence gate</StatusChip>
            <StatusChip tone="ai">AI photo check</StatusChip>
            <StatusChip tone="primary">Current stage</StatusChip>
          </div>
        </Section>

        <Section title="Panel and table">
          <Panel title="Promotions" actions={<Button size="sm" variant="primary" icon={<Plus />}>New</Button>} bodyClassName="p-0">
            <DataTable
              caption="Promotions"
              rows={ROWS}
              rowKey={(r) => r.ref}
              onRowClick={() => undefined}
              rowLabel={(r) => `Open ${r.ref}`}
              selectedKey="PRM-2026-0142"
              columns={[
                { key: "ref", header: "Reference", cell: (r) => <span className="font-mono text-xs">{r.ref}</span>, width: "9rem" },
                { key: "name", header: "Promotion", cell: (r) => r.name },
                { key: "partner", header: "Retail partner", cell: (r) => r.partner },
                { key: "stage", header: "Stage", cell: (r) => <StatusChip tone="primary">{r.stage}</StatusChip> },
                { key: "spend", header: "Planned spend", align: "end", cell: (r) => <Money value={r.spend} /> }
              ]}
            />
          </Panel>
        </Section>

        <Section title="Tabs">
          <Tabs defaultValue="plan">
            <TabsList label="Promotion sections">
              <TabsTrigger value="plan">Plan</TabsTrigger>
              <TabsTrigger value="execution">Execution</TabsTrigger>
              <TabsTrigger value="claims">Claims</TabsTrigger>
            </TabsList>
            <TabsContent value="plan">Plan lines appear here.</TabsContent>
            <TabsContent value="execution">Store evidence appears here.</TabsContent>
            <TabsContent value="claims">The two-sided ledger appears here.</TabsContent>
          </Tabs>
        </Section>

        <Section title="Loading and empty states">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-panel border border-border p-4">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
            <EmptyState icon={<Inbox />} title="No exceptions right now" body="The agents cleared 9 lines overnight. New deductions land here as they arrive." />
          </div>
        </Section>

        <Section title="Proof ring">
          <div className="flex items-center gap-6 text-sm">
            <span className="flex items-center gap-2"><ProofRing verified={0} total={14} /> None yet</span>
            <span className="flex items-center gap-2"><ProofRing verified={11} total={14} blocked={3} /> 11 of 14, 3 blocked</span>
            <span className="flex items-center gap-2"><ProofRing verified={14} total={14} /> Complete</span>
            <span className="flex items-center gap-2"><ProofRing verified={9} total={14} size={40} /> Large</span>
          </div>
        </Section>

        <Section title="Envelope bar">
          <div className="grid gap-6 md:grid-cols-3">
            <EnvelopeBar label="Halden FY26 H2" figures={{ cap: 1_800_000, settled: 900_000, claimed: 1_100_000, committed: 1_350_000 }} />
            <EnvelopeBar label="Halden FY27 H1 with this plan" figures={{ cap: 2_400_000, settled: 0, claimed: 0, committed: 1_720_000, preview: 610_000 }} />
            <EnvelopeBar label="Orchardline FY27 H1 overrun" figures={{ cap: 900_000, settled: 0, claimed: 0, committed: 820_000, preview: 150_000 }} />
          </div>
        </Section>

        <Section title="Lifecycle strip">
          <LifecycleStrip current="claim" flags={{ budget: { flag: "ok", note: "Within envelope" }, publish: { flag: "ok", note: "Terms accepted" }, execute: { flag: "warn", note: "Evidence 11 of 14" } }} />
          <div className="w-60">
            <LifecycleStrip current="build" compact />
          </div>
        </Section>

        <Section title="Instrument rows">
          <div className="rounded-panel border border-border px-4">
            <InstrumentRow label="Claim cycle" value="6.2 d" progress={0.62} target={0.5} tone="attention" note="target 5 d" />
            <InstrumentRow label="Spend with evidence" value="94%" progress={0.94} target={1} note="target 100%" />
            <InstrumentRow label="Caught before payment" value="AED 186K" progress={0.7} target={0.6} note="+AED 58.8K today" onClick={() => undefined} />
            <InstrumentRow label="Reviewed before next" value="81%" progress={0.81} target={0.8} note="target 80%" />
          </div>
        </Section>

        <Section title="Match rows">
          <div className="rounded-panel border border-border px-4">
            <MatchRow reference="DN-PG-2291/1" description="Price-off 15%, 1.5L juice range" amount={112400} checks={{ plan: "pass", evidence: "pass", erp: "pass" }} confidence={0.97} decision={<StatusChip tone="proof">Settled by agent</StatusChip>} />
            <MatchRow
              reference="DN-PG-2291/4"
              description="Display support, gondola ends (14 stores)"
              amount={168000}
              checks={{ plan: "pass", evidence: "fail", erp: "pass" }}
              confidence={0.62}
              defaultOpen
              decision={<StatusChip tone="critical">Evidence gate: 3 stores blocked</StatusChip>}
              explanation={
                <AiCard title="Why this line didn't match" tag="AI + rules" state="ready" basis="plan, 14 visits, ERP invoice" generatedAt="2026-09-24T09:58:00Z" now={NOW} rulesVerdict={<RulesChip label="Gate: blocked" />}>
                  Verified photos exist for 11 of the 14 stores. Silicon Oasis, Motor City and Al Qusais have no photo and their planned visits were missed, so AED 36,000 of this line is held.
                </AiCard>
              }
            />
          </div>
        </Section>

        <Section title="Evidence tiles">
          <div className="grid gap-4 sm:grid-cols-3">
            <EvidenceTile storeName="Palmgate Al Barsha" capturedAt="2026-08-12T08:40:00Z" geofence="inside" source="ai" illustrative verdicts={[{ label: "Display", state: "pass" }, { label: "SKUs 4/5", state: "warn" }, { label: "Price tag", state: "fail" }]} photo={<ShelfIllustration seed="barsha" display priceTag="old" brandHue={30} />} />
            <EvidenceTile storeName="Palmgate Mirdif" capturedAt="2026-08-13T11:05:00Z" geofence="inside" source="ai" illustrative verdicts={[{ label: "Display", state: "pass" }, { label: "SKUs 5/5", state: "pass" }, { label: "Price tag", state: "pass" }]} photo={<ShelfIllustration seed="mirdif" display priceTag="promo" brandHue={30} />} />
            <EvidenceTile storeName="Palmgate Deira" capturedAt="2026-08-14T15:20:00Z" geofence="outside" source="rules" illustrative overriddenBy="Mariam Saleh" verdicts={[{ label: "Display", state: "fail" }]} photo={<ShelfIllustration seed="oasis" display={false} priceTag="none" brandHue={30} />} />
          </div>
        </Section>

        <Section title="AI cards">
          <div className="grid gap-4 md:grid-cols-2">
            <AiCard title="Why claim cycle slipped" state="ready" basis="2 claims, 3 visits" generatedAt="2026-09-24T09:58:00Z" now={NOW} sources={<ul className="list-disc pl-4"><li>DN-PG-2291</li><li>Visits V-8812, V-8813</li></ul>}>
              Two Palmgate deductions waited on missing store photos. Both stores are now with the Evidence Chaser.
            </AiCard>
            <AiCard title="Approval brief" tag="AI + rules" state="ready" basis="plan, envelope, forecast" generatedAt="2026-09-24T09:40:00Z" now={NOW} rulesVerdict={<RulesChip label="Rules: approve with note" />}>
              Within the Halden FY27 H1 envelope (97% after this plan). Forecast uplift 18–26%. Palmgate requests have run 18% above approved.
            </AiCard>
            <AiCard title="Scorecard narrative" state="stale" generatedAt="2026-09-21T10:00:00Z" now={NOW}>
              Display support outperformed price-off at hypermarkets.
            </AiCard>
            <AiCard title="Forecast drivers" state="preview" />
            <AiCard title="Dispute letter" state="unavailable" />
          </div>
        </Section>

        <Section title="Charts">
          <div className="grid gap-6 md:grid-cols-3">
            <BarList
              label="Over-claimed by retailer, sample"
              emphasisKey="pg"
              data={[
                { key: "pg", label: "Palmgate Hypermarkets", value: 69_000, display: "AED 69,000" },
                { key: "sq", label: "Souqline Cash & Carry", value: 6_000, display: "AED 6,000" },
                { key: "df", label: "Dunefresh Supermarkets", value: 3_400, display: "AED 3,400" }
              ]}
            />
            <DivergingBars
              label="Return on trade spend by mechanic, sample"
              axis={(v) => `${Math.round(v * 100)}%`}
              positiveLabel="Returns more than it costs"
              negativeLabel="Returns less than it costs"
              data={[
                { key: "display", label: "Display", value: -0.55, display: "−55%" },
                { key: "price", label: "Price-off", value: -0.72, display: "−72%" },
                { key: "bundle", label: "Bundle", value: 0.08, display: "+8%" }
              ]}
            />
            <div>
              <ColumnChart
                label="Leakage caught per month, sample"
                data={["Apr", "May", "Jun", "Jul", "Aug", "Sep"].map((m, i) => ({ key: m, label: m, value: [0, 0, 0, 0, 11_400, 8_200][i], display: ["0", "0", "0", "0", "11.4K", "8.2K"][i] }))}
              />
              <ColumnAxis labels={["Apr", "May", "Jun", "Jul", "Aug", "Sep"]} />
            </div>
          </div>
        </Section>

        <Section title="Actor chips">
          <div className="flex flex-wrap gap-2">
            <RulesChip />
            <AgentChip name="Straight-Through Settler" kind="rules" />
            <AgentChip name="Claim Intake" kind="ai+rules" />
          </div>
        </Section>
      </main>
    </div>
  );
}
