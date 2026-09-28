import { useMemo } from "react";
import { CircleUser, Palette } from "lucide-react";
import { ROLE_PERSON } from "@/app/identity";
import { useSession } from "@/app/session";
import { formatPct } from "@/lib/format";
import { useAsOf } from "@/services/clock-context";
import { useWorldSlice } from "@/services/hooks";
import { Skeleton } from "@/ui/Skeleton";
import { ThemeToggle } from "@/ui/ThemeToggle";
import { Loaded } from "../shared/Loaded";
import { StatStrip } from "../shared/StatStrip";
import { ME_KEYS, meView, WEEK_DAYS, type MeView } from "./me.logic";

function Body({ v }: { v: MeView }) {
  return (
    <div className="space-y-4 p-4">
      <section aria-label="Profile" className="flex items-center gap-3 rounded-panel border border-border p-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft text-primary" aria-hidden>
          <CircleUser className="size-6" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">{v.profile.name}</p>
          <p className="text-sm text-muted">{v.profile.title}</p>
          <p className="text-xs text-muted">{v.profile.area}</p>
        </div>
      </section>

      <section aria-label="This week">
        <h2 className="mb-2 text-sm font-semibold">This week</h2>
        <StatStrip
          label="This week's figures"
          stats={[
            { label: "Visits", value: `${v.week.visitsDone} of ${v.week.visitsPlanned}`, note: "Done of planned" },
            { label: "Photos captured", value: String(v.week.photosCaptured), note: v.week.photosCaptured === 0 ? "None this week" : "Shelf photos" },
            { label: "Usable photos", value: v.week.usablePhotoShare === null ? "—" : formatPct(v.week.usablePhotoShare), note: v.week.usablePhotoShare === null ? "No photos yet" : "Count as proof" },
            { label: "Issues raised", value: String(v.week.issuesRaised), note: `${v.week.issuesFixed} fixed since` }
          ]}
        />
        <p className="mt-2 text-xs text-muted">The last {WEEK_DAYS} days, today included. Only a checked, in-geofence photo with every check passing counts as usable proof.</p>
      </section>

      <section aria-label="Appearance" className="flex items-center justify-between gap-3 rounded-panel border border-border p-3">
        <span className="flex items-center gap-2 text-sm font-medium">
          <Palette className="size-4 text-muted" aria-hidden /> Appearance
        </span>
        <ThemeToggle />
      </section>
    </div>
  );
}

/** Joel's Me (EXPERIENCE §4.6): his profile from the seed, this week's figures computed from the data, and the theme toggle. */
export default function Me() {
  const slice = useWorldSlice(ME_KEYS);
  const asOf = useAsOf();
  const { role } = useSession();
  const view = useMemo(() => (slice.data === undefined ? undefined : meView(slice.data, ROLE_PERSON[role], asOf)), [slice.data, role, asOf]);
  return (
    <Loaded
      slice={{ ...slice, data: view }}
      label="Your profile"
      skeleton={
        <div className="space-y-3 p-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      }
    >
      {(v) => <Body v={v} />}
    </Loaded>
  );
}
