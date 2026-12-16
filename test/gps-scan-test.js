// בדיקת gps-scan.js על נתונים סינתטיים (GTFS קטן + נסיעות GPS מדומות, בלי רשת).
// ארבעה קווים עם אותו סוג "לולאה" מתוכננת שהאוטובוסים לא נוסעים בה:
//   10 — אף פעם לא נוסעים בה, 35 יום        → חשד לקידוד מיותר
//   20+30 — נסעו בה עד לפני 20 יום, ושניהם הפסיקו יחד → עבודות (כלל 2/3)
//   40 — לא נוסעים בה, אבל רק 20 יום נצפו       → עבודות (כלל 1)
//   50 — לא נוסעים 35 יום, אבל בהיסטוריה שינוי זמני שהתבטל → עבודות (כלל 4)
// שימוש: node test/gps-scan-test.js [out-dir]
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const root = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "gpsscan-"));
// שתי צפיפויות GPS: 70 מ' בין נקודות, ו-230 מ' — מה שיש באמת ב-Stride (חציון 220 מ' בין נקודות,
// נמדד ב-14.10 על 4,142 זוגות במטמון). הבדיקה הקודמת דגמה כל 47 מ', ולכן לא תפסה שבנתונים
// האמיתיים 97% מהנסיעות נזרקו והלשונית הציגה 0.
let ok = true;
for (const STEP of [70, 230]) {
console.log("— נקודת GPS כל", STEP, "מ'");
const dir = path.join(root, "step" + STEP);
const g = path.join(dir, "gtfs"), fx = path.join(dir, "fx"), cache = path.join(dir, "cache"), hist = path.join(dir, "hist");
for (const d of [g, fx, cache, hist]) fs.mkdirSync(d, { recursive: true });
const TODAY = "2026-09-29";
const R = 6371000, T = (x) => x * Math.PI / 180;
const hav = (a, b) => 2 * R * Math.asin(Math.sqrt(Math.sin(T(b[0] - a[0]) / 2) ** 2 + Math.cos(T(a[0])) * Math.cos(T(b[0])) * Math.sin(T(b[1] - a[1]) / 2) ** 2));
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const lines = [
  { rid: "1", num: "10", lat: 32.00, mode: "never", days: 35 },
  { rid: "2", num: "20", lat: 32.02, mode: "stopped", days: 35 },
  { rid: "3", num: "30", lat: 32.02, mode: "stopped", days: 35 },
  { rid: "4", num: "40", lat: 32.04, mode: "never", days: 20 },
  { rid: "6", num: "60", lat: 32.08, mode: "gap", days: 35 },
  { rid: "8", num: "80", lat: 32.12, mode: "never", days: 35 },
  { rid: "7", num: "70", lat: 32.10, mode: "jump", days: 35 },
  { rid: "5", num: "50", lat: 32.06, mode: "never", days: 35 },
  { rid: "9", num: "90", lat: 32.14, mode: "never", days: 35, loopStop: true },   // תחנה בלולאה → דילוג על תחנות
];
const stopsTxt = ["stop_id,stop_name,stop_lat,stop_lon,stop_desc"], routes = ["route_id,agency_id,route_short_name,route_long_name,route_desc,route_type"];
const trips = ["route_id,service_id,trip_id,shape_id"], st = ["trip_id,arrival_time,departure_time,stop_id,stop_sequence"], shapes = ["shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence"];
// תחנה כל ~235 מ', על המדרכה (22 מ' מקו ה-shape) — כמו ברחוב אמיתי
const LNG = [34.800, 34.8025, 34.805, 34.810, 34.8125, 34.815, 34.8175, 34.820];
for (const L of lines) {
  const SP = LNG.map((x, k) => ({ id: `${L.rid}${k}`, lat: L.lat + 0.0002, lng: x }));
  if (L.loopStop) SP.splice(3, 0, { id: `${L.rid}L`, lat: L.lat + 0.0042, lng: 34.8075 });
  SP.forEach((p, k) => stopsTxt.push(`${p.id},תחנה ${L.num}-${k + 1},${p.lat.toFixed(6)},${p.lng},רחוב: א עיר: בדיקה רציף:`));
  routes.push(`${L.rid},1,${L.num},א<->ב-1#,${L.rid}000-1-0,3`);
  trips.push(`${L.rid},s1,t${L.rid},sh${L.rid}`);
  SP.forEach((p, k) => st.push(`t${L.rid},${String(6 + k).padStart(2, "0")}:00:00,${String(6 + k).padStart(2, "0")}:00:00,${p.id},${k + 1}`));
  const pts = [];
  for (let x = 34.800; x <= 34.8051; x += 0.001) pts.push([L.lat, x]);
  pts.push([L.lat + 0.001, 34.8055], [L.lat + 0.004, 34.806], [L.lat + 0.004, 34.8075], [L.lat + 0.004, 34.809], [L.lat + 0.001, 34.8095]);
  for (let x = 34.810; x <= 34.8201; x += 0.001) pts.push([L.lat, x]);
  pts.forEach((p, k) => shapes.push(`sh${L.rid},${p[0].toFixed(6)},${p[1].toFixed(6)},${k + 1}`));
  L.shape = pts;
  if (L.rid === "8") trips.push(`${L.rid},s1,t8b,other-shape`);
  const rides = [];
  for (let d = L.days; d >= 1; d--) {
    const date = addDays(TODAY, -d);
    const driveLoop = L.mode === "stopped" && d > 20;
    const src = driveLoop ? pts : [];
    if (!driveLoop) src.push([L.lat, 34.800], [L.lat, 34.820]);
    // נקודת GPS כל STEP מ' לאורך הדרך שנסעה, בפאזה שמשתנה מיום ליום (הנקודות לא נופלות על התחנות),
    // עם רעש של עד 13 מ' ו-6 מ'/ש'. "gap": אין נקודות לאורך הלולאה וחור של 5 דקות — אולי נסעו בה.
    // "jump": זמנים צפופים מדי.
    const gps = [], phase = (d * 53) % STEP;
    let acc = -phase;
    for (let i = 1; i < src.length; i++) {
      const a = src[i - 1], b = src[i], len = hav(a, b);
      for (; acc <= len; acc += STEP) if (acc >= 0) { const t = acc / len; gps.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      acc -= len;
    }
    gps.forEach((p, i) => { p[0] += Math.sin(i * 7.3 + d) * 0.00012; p[1] += Math.cos(i * 5.1 + d) * 0.00012; });
    if (L.mode === "gap") for (let i = gps.length - 1; i >= 0; i--) if (gps[i][1] > 34.8052 && gps[i][1] < 34.8098) gps.splice(i, 1);
    const base = Date.parse(date + "T06:00:00Z");
    let t = base;
    const timed = gps.map((p, i) => { if (i) t += hav(gps[i - 1], p) / 6 * 1000 + (L.mode === "gap" && gps[i - 1][1] < 34.8052 && p[1] >= 34.8098 ? 300000 : 0); return [...p, t]; });
    if (L.mode === "jump") timed.forEach((p, i) => { p[2] = base + i; });
    rides.push({ id: L.rid + d, date, points: timed });
    rides.push({ id: L.rid + d + "b", date, points: timed }); // שתי נסיעות ביום — 20 נסיעות ב-20 יום
  }
  fs.writeFileSync(path.join(fx, L.rid + ".json"), JSON.stringify(rides));
}
fs.writeFileSync(path.join(g, "stops.txt"), stopsTxt.join("\n"));
fs.writeFileSync(path.join(g, "routes.txt"), routes.join("\n"));
fs.writeFileSync(path.join(g, "agency.txt"), "agency_id,agency_name\n1,מפעיל בדיקה");
fs.writeFileSync(path.join(g, "trips.txt"), trips.join("\n"));
fs.writeFileSync(path.join(g, "stop_times.txt"), st.join("\n"));
fs.writeFileSync(path.join(g, "shapes.txt"), shapes.join("\n"));
fs.writeFileSync(path.join(hist, "5000-1-0.json"), JSON.stringify({ rd: "5000-1-0", versions: [
  { d: "2026-08-10", k: "reroute", note: "שינוי מסלול", rv: 9 }, { d: "2026-08-19", k: "reroute", rvb: 1 }] }));
const out = path.join(dir, "gps-scan.json");
cp.execFileSync("node", [path.join(__dirname, "..", "gps-scan.js"), g, cache, out, "--history", hist],
  { env: { ...process.env, GPS_FIXTURE: fx, GPS_TODAY: TODAY, GPS_RIDES_PER_DAY: "2", GPS_OSRM_MAX: "0" }, stdio: "inherit" });
const r = JSON.parse(fs.readFileSync(out, "utf8"));
const v = (n) => (r.issues.find((i) => i.line === n) || {}).verdict;
const expect = { 10: "חשד לקידוד מיותר", 20: "כנראה עבודות תשתית", 30: "כנראה עבודות תשתית", 40: "סיבה לא ידועה", 50: "כנראה עבודות תשתית", 90: "דילוג על תחנות" };
for (const [n, want] of Object.entries(expect)) { const got = v(n); console.log((got === want ? "✓" : "✗"), "קו", n, got, "|", (r.issues.find((i) => i.line === n) || {}).reason); if (got !== want) ok = false; }
if (r.issues.length !== 6) { console.log("✗ מספר ממצאים", r.issues.length); ok = false; }
for (const n of ["60", "70", "80"]) if (r.issues.some((i) => i.line === n)) { console.log("✗ חור GPS זוהה כקיצור", n); ok = false; }
if (r.ambiguousLines !== 1) { console.log("✗ חלופות לא הופרדו"); ok = false; }
if (!r.issues.every((i) => i.evidenceDays >= 3)) { console.log("✗ חסרות ראיות חוזרות"); ok = false; }
// ריצה שנייה: המטמון מלא — לא אמורה להוסיף נסיעות
cp.execFileSync("node", [path.join(__dirname, "..", "gps-scan.js"), g, cache, out, "--history", hist],
  { env: { ...process.env, GPS_FIXTURE: fx, GPS_TODAY: TODAY, GPS_RIDES_PER_DAY: "2", GPS_OSRM_MAX: "0" }, stdio: "inherit" });
const r2 = JSON.parse(fs.readFileSync(out, "utf8"));
if (r2.ridesChecked !== r.ridesChecked) { console.log("✗ ריצה חוזרת שינתה את מספר הנסיעות"); ok = false; }
// ריצה עם תקציב קטן (כמו בלילה, כשיש אלפי קווים): המשיכה הולכת לעומק — קו אחד מקבל את כל
// השבועיים לפני שעוברים לבא. בגרסה הקודמת כל קו קיבל יום אחד, אף קו לא הגיע לסף והלשונית הייתה 0.
const cache2 = path.join(dir, "cache-budget");
fs.rmSync(cache2, { recursive: true, force: true });
cp.execFileSync("node", [path.join(__dirname, "..", "gps-scan.js"), g, cache2, path.join(dir, "gps-budget.json"), "--history", hist],
  { env: { ...process.env, GPS_FIXTURE: fx, GPS_TODAY: TODAY, GPS_RIDES_PER_DAY: "2", GPS_MAX_FETCH: "20", GPS_OSRM_MAX: "0" }, stdio: "inherit" });
const deep = fs.readdirSync(cache2).filter((f) => !f.startsWith("_")).map((f) => Object.keys(JSON.parse(fs.readFileSync(path.join(cache2, f), "utf8")).days).length);
if (!deep.some((n) => n >= 14)) { console.log("✗ תקציב קטן: אף קו לא קיבל שבועיים ברצף", deep); ok = false; }
else console.log("✓ תקציב קטן: קו קיבל", Math.max(...deep), "ימים ברצף");
// סריקה רחבה (GPS_SIRI): כל הקווים מכל הימים בריצה אחת. אותם ממצאים, ובמטמון רק הקווים החשודים
const cache3 = path.join(dir, "cache-siri"), out3 = path.join(dir, "gps-siri.json");
fs.rmSync(cache3, { recursive: true, force: true });
const dates = []; for (let k = 40; k >= 1; k--) dates.push(addDays(TODAY, -k));
cp.execFileSync("node", [path.join(__dirname, "..", "gps-scan.js"), g, cache3, out3, "--history", hist],
  { env: { ...process.env, GPS_SIRI: fx, GPS_SIRI_DATES: dates.join(","), GPS_TODAY: TODAY, GPS_OSRM_MAX: "0" }, stdio: "inherit" });
const r3 = JSON.parse(fs.readFileSync(out3, "utf8"));
for (const [n, want] of Object.entries(expect)) { const got = (r3.issues.find((i) => i.line === n) || {}).verdict; if (got !== want) { console.log("✗ סריקה רחבה: קו", n, got); ok = false; } }
const kept = fs.readdirSync(cache3).filter((f) => !f.startsWith("_")).map((f) => JSON.parse(fs.readFileSync(path.join(cache3, f), "utf8")).rid).sort();
if (kept.includes("6") || kept.length !== 6) { console.log("✗ סריקה רחבה: המטמון שמר קווים לא חשודים", kept); ok = false; }
else if (!(r3.linesChecked > 0 && r3.source === "siri")) { console.log("✗ סריקה רחבה: אין סיכום כיסוי"); ok = false; }
else console.log("✓ סריקה רחבה: אותם ממצאים, במטמון רק", kept.length, "קווים חשודים");
}
console.log(ok ? "gps-scan OK (" + root + ")" : "gps-scan FAILED");
process.exit(ok ? 0 : 1);
