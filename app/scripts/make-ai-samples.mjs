// Renders the two illustrative inputs for the live AI features (Phase 7), once, into public/samples:
//   DN-PG-2291-illustrative.pdf: Palmgate's bilingual (EN + AR) deduction note for Summer Chill (Act 2, claim reader)
//   shelf-al-barsha-illustrative.png: the Palmgate Al Barsha gondola end (Act 9, photo check)
// Both are fictional and say so on their face. Run: node scripts/make-ai-samples.mjs
import { chromium } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public/samples");
const font = (pkg, file) => `file://${path.join(root, "node_modules/@fontsource", pkg, "files", file)}`;
const FONTS = `
@font-face { font-family: Plex; font-weight: 400; src: url(${font("ibm-plex-sans", "ibm-plex-sans-latin-400-normal.woff2")}); }
@font-face { font-family: Plex; font-weight: 600; src: url(${font("ibm-plex-sans", "ibm-plex-sans-latin-600-normal.woff2")}); }
@font-face { font-family: PlexAr; font-weight: 400; src: url(${font("ibm-plex-sans-arabic", "ibm-plex-sans-arabic-arabic-400-normal.woff2")}); }
@font-face { font-family: PlexAr; font-weight: 600; src: url(${font("ibm-plex-sans-arabic", "ibm-plex-sans-arabic-arabic-600-normal.woff2")}); }
body { font-family: Plex, PlexAr, sans-serif; margin: 0; color: #1d2230; }
.ar { font-family: PlexAr, Plex, sans-serif; direction: rtl; }
`;

const LINES = [
  ["1", "PG-PO-7810", "Price-off Chill Orange 1.5L", "خصم سعر هالدن تشيل برتقال ١٫٥ لتر", "14,200 cases", "99,400.00"],
  ["2", "PG-PO-7811", "Price-off Chill Lemon Mint 1.5L, 15 Jul–31 Aug", "خصم سعر هالدن تشيل ليمون بالنعناع ١٫٥ لتر", "13,000 cases", "78,000.00"],
  ["3", "PG-PO-7812", "Price-off Chill Apple 1.5L", "خصم سعر هالدن تشيل تفاح ١٫٥ لتر", "12,500 cases", "100,000.00"],
  ["4", "PG-DS-7813", "Display support, gondola ends, 14 stores", "دعم العرض، رؤوس الجندولات، ١٤ فرعاً", "112 store-weeks", "168,000.00"],
  ["5", "PG-PO-7731", "Price-off Chill Lemon Mint 1.5L, 1–14 Jul", "خصم سعر هالدن تشيل ليمون بالنعناع ١٫٥ لتر", "3,800 cases", "22,800.00"]
];

const note = `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
@page { size: A4; margin: 16mm 14mm; }
.banner { border: 1.5px dashed #b0485f; color: #8a2f45; padding: 6px 10px; font-size: 11px; font-weight: 600; text-align: center; margin-bottom: 14px; }
header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2f5d50; padding-bottom: 10px; }
h1 { font-size: 20px; margin: 0; color: #2f5d50; } h2 { font-size: 13px; margin: 2px 0 0; font-weight: 400; }
.meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; font-size: 11.5px; margin: 14px 0; }
.meta b { font-weight: 600; }
table { width: 100%; border-collapse: collapse; font-size: 11px; }
th, td { border-bottom: 1px solid #d8dbe2; padding: 6px 5px; vertical-align: top; text-align: start; }
th { background: #eef2f0; font-weight: 600; }
td.ref { white-space: nowrap; }
td.n { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
.total td { font-weight: 600; font-size: 12.5px; border-top: 2px solid #2f5d50; border-bottom: none; }
footer { margin-top: 22px; font-size: 10.5px; color: #555; display: flex; justify-content: space-between; gap: 24px; }
</style></head><body>
<div class="banner">ILLUSTRATIVE SAMPLE · fictional data for the Promotion Governance demo · not a real document · نموذج توضيحي ببيانات وهمية</div>
<header>
  <div><h1>Palmgate Hypermarkets</h1><h2>Deduction note · Promotion support</h2></div>
  <div class="ar" style="text-align:right"><h1>بالم جيت هايبرماركت</h1><h2>إشعار خصم · دعم العروض الترويجية</h2></div>
</header>
<div class="meta">
  <div><b>Deduction note no.</b> DN-PG-2291</div><div class="ar"><b>رقم الإشعار:</b> DN-PG-2291</div>
  <div><b>To</b> Crescent Bay Distribution</div><div class="ar"><b>إلى:</b> كريسنت باي للتوزيع</div>
  <div><b>Promotion</b> Summer Chill (Halden Beverages)</div><div class="ar"><b>العرض:</b> Summer Chill (هالدن للمشروبات)</div>
  <div><b>Claim period</b> 1 Jul – 31 Aug 2026</div><div class="ar"><b>فترة المطالبة:</b> ١ يوليو – ٣١ أغسطس ٢٠٢٦</div>
  <div><b>Currency</b> AED</div><div class="ar"><b>العملة:</b> درهم إماراتي</div>
</div>
<table>
  <thead><tr><th>#</th><th>Our ref.</th><th>Description</th><th class="ar">الوصف</th><th style="text-align:end">Quantity</th><th style="text-align:end">Amount (AED)</th></tr></thead>
  <tbody>
    ${LINES.map((l) => `<tr><td>${l[0]}</td><td class="ref">${l[1]}</td><td>${l[2]}</td><td class="ar">${l[3]}</td><td class="n">${l[4]}</td><td class="n">${l[5]}</td></tr>`).join("")}
    <tr class="total"><td colspan="3">Total deducted</td><td class="ar">إجمالي الخصم</td><td></td><td class="n">468,200.00</td></tr>
  </tbody>
</table>
<footer>
  <div>Deducted from invoice payments due to Crescent Bay Distribution. Queries to the Palmgate claims desk within 10 days.</div>
  <div class="ar">تم الخصم من المدفوعات المستحقة لشركة كريسنت باي للتوزيع. تُرسل الاستفسارات إلى مكتب المطالبات خلال ١٠ أيام.</div>
</footer>
</body></html>`;

// The Palmgate Al Barsha gondola end: 4 of the 5 Halden Chill SKUs faced (Mango 1L missing), the Ramadan header, and the
// Orange 1.5L shelf tag still at the regular price (AED 7.80 a bottle; the promo price is AED 6.97).
function bottles(x, y, n, w, h, fill, flavour, size) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const bx = x + i * (w + 5);
    s += `<rect x="${bx}" y="${y - h}" width="${w}" height="${h}" rx="7" fill="${fill}" stroke="#00000033"/>`;
    s += `<rect x="${bx + w * 0.3}" y="${y - h - 12}" width="${w * 0.4}" height="14" rx="3" fill="#e8e8e8" stroke="#00000033"/>`;
    s += `<rect x="${bx + 3}" y="${y - h * 0.7}" width="${w - 6}" height="${h * 0.46}" fill="#ffffffee"/>`;
    s += `<text x="${bx + w / 2}" y="${y - h * 0.58}" font-size="9" font-weight="700" text-anchor="middle">HALDEN</text>`;
    s += `<text x="${bx + w / 2}" y="${y - h * 0.49}" font-size="9" font-weight="700" text-anchor="middle">CHILL</text>`;
    s += `<text x="${bx + w / 2}" y="${y - h * 0.39}" font-size="8.5" text-anchor="middle">${flavour}</text>`;
    s += `<text x="${bx + w / 2}" y="${y - h * 0.3}" font-size="9" font-weight="700" text-anchor="middle">${size}</text>`;
  }
  return s;
}
const shelf = (y) => `<rect x="40" y="${y}" width="880" height="8" fill="#c9ccd3"/><rect x="40" y="${y + 8}" width="880" height="26" fill="#e9ebef"/>`;
const strip = (x, y, text) => `<text x="${x}" y="${y + 26}" font-size="12" fill="#1d2230">${text}</text>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="760" viewBox="0 0 960 760" font-family="Helvetica, Arial, sans-serif" fill="#1d2230">
<rect width="960" height="760" fill="#f3efe7"/>
<rect x="30" y="20" width="900" height="110" rx="10" fill="#2f5d50"/>
<circle cx="100" cy="75" r="32" fill="#f2d27a"/><circle cx="114" cy="67" r="28" fill="#2f5d50"/>
<text x="160" y="70" font-size="36" font-weight="700" fill="#ffffff">Halden Chill</text>
<text x="160" y="108" font-size="22" fill="#f2d27a">Ramadan Hydration · stay refreshed after iftar</text>
<rect x="30" y="130" width="900" height="610" fill="#fbfaf7" stroke="#d7d2c7"/>
${bottles(55, 300, 6, 60, 135, "#f59a2b", "ORANGE", "1.5L")}
${bottles(445, 300, 6, 60, 135, "#9bd36a", "LEMON MINT", "1.5L")}
${shelf(300)}
${strip(60, 300, "Halden Chill Orange 1.5L")}${strip(450, 300, "Halden Chill Lemon Mint 1.5L")}
${bottles(55, 510, 6, 60, 130, "#e5484d", "APPLE", "1.5L")}
${bottles(445, 510, 7, 52, 110, "#f7a64a", "ORANGE", "1L")}
${shelf(510)}
${strip(60, 510, "Halden Chill Apple 1.5L")}${strip(450, 510, "Halden Chill Orange 1L")}
<rect x="55" y="590" width="820" height="100" fill="#ecebe6"/>
<text x="465" y="645" font-size="14" fill="#8a8a8a" text-anchor="middle">(empty facing)</text>
${shelf(690)}
${strip(60, 690, "Halden Chill Mango 1L")}
<g><rect x="250" y="310" width="160" height="42" fill="#ffffff" stroke="#1d2230" stroke-width="1.5"/><text x="258" y="326" font-size="11">Halden Chill Orange 1.5L</text><text x="258" y="346" font-size="17" font-weight="700">AED 7.80</text></g>
<text x="930" y="754" font-size="12" text-anchor="end" fill="#8a2f45">Illustrative image, not a photograph · fictional brand</text>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(note, { waitUntil: "networkidle" });
await page.pdf({ path: path.join(out, "DN-PG-2291-illustrative.pdf"), format: "A4", printBackground: true });
const shot = await browser.newPage({ viewport: { width: 960, height: 760 } });
await shot.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body>${svg}</body></html>`, { waitUntil: "networkidle" });
await shot.screenshot({ path: path.join(out, "shelf-al-barsha-illustrative.png") });
await browser.close();
console.log("Wrote public/samples/DN-PG-2291-illustrative.pdf and shelf-al-barsha-illustrative.png");
