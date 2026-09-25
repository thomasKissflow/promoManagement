// Every money and date string on screen comes from here, never from a model (AI-CATALOGUE §0).
const TZ = "Asia/Dubai";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const withFils = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

function trimZero(s: string): string {
  return s.replace(/\.0$/, "");
}

/**
 * `fils: true` shows fils when the amount has them ("AED 2,357.14") and whole dirhams otherwise: for amounts a person
 * acts on or a rule computes per store or line, where rounding to the dirham would misstate what moves (plan 2D).
 */
export function formatAed(value: number, opts: { compact?: boolean; sign?: boolean; fils?: boolean } = {}): string {
  const abs = Math.abs(value);
  const fils = Math.round(abs * 100);
  let body: string;
  if (opts.compact === true && abs >= 999_500) body = `${trimZero((abs / 1_000_000).toFixed(abs >= 99_950_000 ? 0 : 1))}M`;
  else if (opts.compact === true && abs >= 1_000) body = `${trimZero((abs / 1_000).toFixed(abs >= 99_950 ? 0 : 1))}K`;
  else if (opts.fils === true && fils % 100 !== 0) body = withFils.format(fils / 100);
  else body = grouped.format(Math.round(abs));
  const sign = value < 0 ? "−" : opts.sign === true && value > 0 ? "+" : "";
  return `${sign}AED ${body}`;
}

/** A whole number of days, pluralised: formatDays(1) → "1 day", formatDays(3) → "3 days". */
export function formatDays(n: number): string {
  return `${n} ${Math.abs(n) === 1 ? "day" : "days"}`;
}

export function formatPct(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

function dubaiParts(iso: string): { y: number; mo: number; d: number; h: string; mi: string } {
  const parts = Object.fromEntries(partsFmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return { y: Number(parts.year), mo: Number(parts.month), d: Number(parts.day), h: String(parts.hour), mi: String(parts.minute) };
}

export function formatDate(iso: string): string {
  const p = dubaiParts(iso);
  return `${p.d} ${MONTHS[p.mo - 1]} ${p.y}`;
}

const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** The Arabic side of a bilingual document: Dubai date, Arabic month name, Western digits ("8 فبراير 2027"). */
export function formatDateAr(iso: string): string {
  const p = dubaiParts(iso);
  return `${p.d} ${MONTHS_AR[p.mo - 1]} ${p.y}`;
}

/**
 * Date and time in Dubai. A value at exactly 00:00 is read as a calendar day, not a time: a Kissflow Date field keeps no
 * time of day, so it shows as the day alone rather than a made-up midnight.
 */
export function formatDateTime(iso: string): string {
  const p = dubaiParts(iso);
  const day = `${p.d} ${MONTHS[p.mo - 1]} ${p.y}`;
  return p.h === "00" && p.mi === "00" ? day : `${day}, ${p.h}:${p.mi}`;
}

export function relativeTime(iso: string, nowMs: number): string {
  const diffS = Math.round((nowMs - Date.parse(iso)) / 1000);
  const future = diffS < 0;
  const s = Math.abs(diffS);
  const wrap = (t: string) => (future ? `in ${t}` : `${t} ago`);
  if (s < 60) return future ? "in under a minute" : "just now";
  if (s < 3600) return wrap(`${Math.floor(s / 60)} min`);
  if (s < 86400) return wrap(`${Math.floor(s / 3600)} h`);
  const days = Math.floor(s / 86400);
  if (days <= 30) return wrap(formatDays(days));
  return formatDate(iso);
}
