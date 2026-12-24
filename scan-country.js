#!/usr/bin/env node
/* ===========================================================================
   קו באג — סריקת כל הארץ (Node.js)
   ---------------------------------------------------------------------------
   קורא את קובץ ה-GTFS הארצי המלא (israel-public-transportation.zip) בריצה אחת,
   מריץ את אותו מנוע-זיהוי כמו האתר (data.js) ואת אותה הכרעה דטרמיניסטית
   (components.jsx), ומפיק דוח של *כל* העיקופים/לולאות בארץ — בלי מגבלות הדפדפן.

   שימוש:
     npm install fflate
     node --max-old-space-size=4096 scan-country.js <path-to.zip> [out-prefix]

   פלט:
     <out-prefix>.json  — דוח מלא
     <out-prefix>.csv   — טבלה לגיליון אלקטרוני
   (ברירת-מחדל ל-out-prefix: "kavbug-country")
   =========================================================================== */
"use strict";
const fs = require("fs");
const path = require("path");

// ---- fflate (לפענוח ה-ZIP בזרימה) ----
let fflate;
for (const p of ["fflate", path.join(__dirname, "node_modules", "fflate"), "/tmp/node_modules/fflate"]) {
  try { fflate = require(p); break; } catch (_e) { /* keep trying */ }
}
if (!fflate) {
  console.error('חסר המודול fflate. התקן עם:  npm install fflate');
  process.exit(1);
}

// ---- ארגומנטים ----
const zipPath = process.argv[2];
const outPrefix = process.argv[3] || "kavbug-country";
if (!zipPath) {
  console.error("שימוש: node scan-country.js <israel-public-transportation.zip> [out-prefix]");
  process.exit(1);
}

const MIN_STOPS = 3;       // כמו באתר (minStops)
const MIN_EXCESS = 0.05;   // כמו באתר (minExcess)
const DEFAULT_COLOR = "#5b6470"; // הצבע אינו משפיע על הזיהוי

// מרחק (מ') בין שתי נקודות [lat,lng]
// מטמון ה-GPS של gps-scan.js (רשות): קובץ לכל קו, ובו לכל נסיעה תו לכל מקטע בין תחנות עוקבות
// — "1" נסעה כמו בתכנון, "0" לא, "?" לא ידוע. gps-scan מוחק מטמון של קו שהשתנה ב-GTFS.
const GPS_CACHE_DIR = process.env.KAVBUG_GPS_CACHE || "";
let gpsByRd = null;
function gpsCaches() {
  if (gpsByRd) return gpsByRd;
  gpsByRd = new Map();
  if (!GPS_CACHE_DIR) return gpsByRd;
  let files = [];
  try { files = fs.readdirSync(GPS_CACHE_DIR); } catch (_e) { /* אין מטמון */ }
  for (const f of files) {
    if (f.startsWith("_") || !f.endsWith(".json")) continue;
    try { const c = JSON.parse(fs.readFileSync(path.join(GPS_CACHE_DIR, f), "utf8")); if (c && c.rd && Array.isArray(c.rides)) gpsByRd.set(c.rd, c); } catch (_e) { /* קובץ שבור */ }
  }
  console.error("  מטמון GPS:", gpsByRd.size, "קווים");
  return gpsByRd;
}
// מקטעים s..e (בין התחנה s לתחנה e+1): בכמה נסיעות ידוע, ובכמה מהן האוטובוס עבר בכולם
function gpsSectionCheck(L, s, e) {
  const c = L._desc && gpsCaches().get(L._desc);
  if (!c || !c.rides.length || !L.stops) return null;
  const n = L.stops.length - 1;
  if (e < s || e >= n || !c.rides.every((r) => r.b && r.b.length === n)) return null;
  const rec = c.rides.filter((r) => r.b.slice(s, e + 1).indexOf("?") < 0);
  const drove = rec.filter((r) => { for (let k = s; k <= e; k++) if (r.b[k] !== "1") return false; return true; }).length;
  return { known: rec.length, drove, days: new Set(rec.map((r) => r.d)).size };
}
function havM(a, b) { const R = 6371000, T = x => x * Math.PI / 180; const dLat = T(b[0] - a[0]), dLng = T(b[1] - a[1]), la1 = T(a[0]), la2 = T(b[0]); return 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2)); }
// מרחק (מ') מנקודה לפוליגון (לכל הקטעים) — קירוב מישורי מקומי
function distToPath(p, path) {
  if (!path || path.length < 2) return Infinity;
  const kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 110570;
  const PX = p[1] * kx, PY = p[0] * ky; let min = Infinity;
  for (let i = 1; i < path.length; i++) {
    const ax = path[i - 1][1] * kx, ay = path[i - 1][0] * ky, bx = path[i][1] * kx, by = path[i][0] * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    let t = ((PX - ax) * dx + (PY - ay) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(PX - (ax + t * dx), PY - (ay + t * dy));
    if (d < min) min = d;
  }
  return min;
}

// ניווט אובייקטיבי: הדרך הקצרה-בכביש בין שתי נקודות, דרך OSRM (OpenStreetMap).
// מחזיר { km, route:[[lat,lng]...] } או null. שרת-ההדגמה הציבורי חינמי אך משותף —
// לשימוש כבד כדאי לארח OSRM עצמאי. (זהו "חסם-תחתון": מסלול רכב פרטי; אוטובוס עשוי
// להיות ארוך יותר לגיטימית, לכן משתמשים בזה עם סף נדיב + בדיקת-תחנות.)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// שרת-ההדגמה הציבורי לפעמים מחזיר 503 חולף (עומס-רגע/backend מתחלף בין כמה
// שרתים) — לא חסימה קבועה. עם retries+backoff סביר זה חולף תוך שניות בודדות.
async function osrmFetch(url, retries) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "kavbug" }, signal: AbortSignal.timeout(15000) });
      if (r.ok) return await r.json();
      if (r.status === 400) {
        const j = await r.json();
        if (["NoRoute", "NoSegment"].includes(j.code)) return j;
      }
    } catch (e) { /* ניסיון הבא */ }
    if (attempt + 1 < retries) await sleep(1500 * (attempt + 1));   // בלי המתנה אחרי הניסיון האחרון
  }
  return null;
}
// מחזיר { km, route:[[lat,lng]...]|null } או null. route עלול לחסור גם כשה-km
// תקין (הבקשה עם geometries נכשלת בנפרד מזו של המרחק) — עדיין שימושי לפתרון
// "ספק" גם בלי לצייר קו. לשימוש כבד כדאי לארח OSRM עצמאי, לא את שרת-ההדגמה.
// OSRM_URL — שרת מקומי שהצינור מרים ממפת ישראל (OSM): בלי הגבלת קצב, וכך אפשר לבדוק
// את כל המקטעים בכל הקווים. בלעדיו — שרת-ההדגמה הציבורי בקצב איטי (מדיניות השימוש שלו).
const OSRM_BASE = (process.env.OSRM_URL || "https://router.project-osrm.org").replace(/\/$/, "");
const OSRM_LOCAL = !!process.env.OSRM_URL;
// approaches=curb: מגיעים לכל נקודה מהצד של המדרכה — הצד שבו נפתחת הדלת (תנועה בימין).
// בלי זה OSRM מחבר לתחנה מהכיוון ההפוך ומדווח דרך קצרה שאוטובוס לא יכול לעצור בה (שלמה 28.09)
// היפוך כיוון חד לאורך מסלול: כיוון 25 מ' לפני נקודה מול 25 מ' אחריה, בחלון של עד 50 מ'
function hasReversal(route) {
  if (!route || route.length < 3) return false;
  const cum = [0];
  for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + havM(route[i - 1], route[i]));
  const at = (d) => { let i = 1; while (i < route.length - 1 && cum[i] < d) i++; const a = route[i - 1], b = route[i], L = cum[i] - cum[i - 1] || 1, t = Math.max(0, Math.min(1, (d - cum[i - 1]) / L)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const brg = (p, q) => Math.atan2((q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), q[0] - p[0]) * 180 / Math.PI;
  const tot = cum[cum.length - 1];
  for (let d = 25; d <= tot - 25; d += 5) {
    const p0 = at(d - 25), p = at(d), p1 = at(d + 25);
    if (havM(p0, p) < 10 || havM(p, p1) < 10) continue;
    const t = Math.abs(((brg(p, p1) - brg(p0, p)) + 540) % 360 - 180);
    if (t > 120) return true;
  }
  return false;
}
async function osrmRoute(A, B, curb = true) {
  const base = `${OSRM_BASE}/route/v1/driving/${A[1]},${A[0]};${B[1]},${B[0]}`;
  const q = curb ? "approaches=curb;curb&" : "";
  const distJ = await osrmFetch(`${base}?${q}overview=false`, 4);
  if (!distJ || distJ.code !== "Ok" || !distJ.routes || !distJ.routes[0]) return null;
  const km = distJ.routes[0].distance / 1000, sec = distJ.routes[0].duration;
  const geoJ = await osrmFetch(`${base}?${q}overview=full&geometries=geojson`, 3);
  const rt = geoJ && geoJ.code === "Ok" && geoJ.routes && geoJ.routes[0];
  const route = rt && rt.geometry ? rt.geometry.coordinates.map((c) => [c[1], c[0]]) : null;
  return { km, sec, route };
}
// זמן הנסיעה בדרך של הקו עצמו (שניות) — OSRM דרך נקודות לאורך ה-shape, עם כיוון הנסיעה בכל נקודה.
// null כשאין תשובה, או כשהדרך שנמצאה לא באורך ה-shape או קרובה לאורך הקיצור (optM)
const timeStats = { requests: 0, ok: 0, untrusted: 0 };
const lineJsonCache = new Map();
async function lineTime(seg, optM) {
  const T = D.navTime.lineTimeUrl(OSRM_BASE, seg);
  if (!T) return null;
  let j = lineJsonCache.get(T.url);
  if (j === undefined) { j = await osrmFetch(T.url, 2); timeStats.requests++; lineJsonCache.set(T.url, j); }
  const sec = D.navTime.lineSecFrom(j, T.lengthM, optM);
  if (sec) timeStats.ok++; else if (j && j.code === "Ok") timeStats.untrusted++;
  return sec;
}
// זמן הקיצור באותה צורה כמו בסריקת הניווט ובזמן של הקו: מנקודות הקצה של המקטע, עם כיוון הנסיעה שם
async function shortcutTime(seg) {
  const brg = (p, q) => Math.round((Math.atan2((q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), q[0] - p[0]) * 180 / Math.PI + 360) % 360);
  const p0 = seg[0], p0n = seg[1], p1 = seg[seg.length - 1], p1p = seg[seg.length - 2];
  if (!p0n || havM(p0, p0n) < 1 || havM(p1p, p1) < 1) return null;
  const j = await osrmFetch(`${OSRM_BASE}/route/v1/driving/${p0[1]},${p0[0]};${p1[1]},${p1[0]}?bearings=${brg(p0, p0n)},30;${brg(p1p, p1)},30&radiuses=50;50&overview=false`, 2);
  timeStats.requests++;
  const r = j && j.code === "Ok" && j.routes && j.routes[0];
  return r && r.duration > 0 ? { sec: r.duration, m: r.distance } : null;
}

// ---- מסנני סריקת הניווט ----
const NAV_TERMINAL = /מסוף|מרכזית|רכבת|רציף|חניון|התרעננות/;  // כמו TERMINAL_NAME ב-data.js
const NAV_MIN_DEVIATION_KM = 0.05; // הקו יוצא מהקיצור לפחות 50 מ' — אחרת זו אותה דרך והפרש מדידה
const NAV_MIN_COVERAGE = 0.5;      // לפחות חצי מהסטייה על דרכים שאוטובוס כלשהו נוסע בהן באותו כיוון
const TRACE_M = 25;                // דגימה כל 25 מ'
// נקודות כל המסלולים (כל ה-shapes) בגריד, עם כיוון הנסיעה — "האם אוטובוס נוסע כאן בכיוון הזה"
function busTraceIndex(lines) {
  const CELL = 0.0004; // ~40 מ'
  const grid = new Map();
  const add = (lat, lng, brg) => { const k = Math.floor(lat / CELL) * 1e6 + Math.floor(lng / CELL); let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(lat, lng, brg); };
  const seenShape = new Set();
  for (const L of lines) {
    const sh = L.shape; if (!sh || sh.length < 2) continue;
    const key = sh.length + ":" + sh[0].join(",") + ":" + sh[sh.length - 1].join(",");
    if (seenShape.has(key)) continue; seenShape.add(key);
    for (let i = 1; i < sh.length; i++) {
      const a = sh[i - 1], b = sh[i], len = havM(a, b); if (!(len > 0)) continue;
      const brg = Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]);
      for (let m = 0; m < len; m += TRACE_M) { const t = m / len; add(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), brg); }
    }
  }
  return (p, brg, maxM) => {
    const y = Math.floor(p[0] / CELL), x = Math.floor(p[1] / CELL);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = grid.get((y + dy) * 1e6 + x + dx); if (!a) continue;
      for (let k = 0; k < a.length; k += 3) {
        let d = Math.abs(a[k + 2] - brg) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d;
        if (d < Math.PI / 4 && havM(p, [a[k], a[k + 1]]) <= maxM) return true;
      }
    }
    return false;
  };
}
// כמה מהמסלול A יוצא יותר מ-30 מ' מהמסלול B (ק"מ)
function offPathKm(A, B) {
  let km = 0;
  for (let i = 1; i < A.length; i++) {
    const a = A[i - 1], b = A[i], len = havM(a, b); if (!(len > 0)) continue;
    for (let m = 0; m < len; m += TRACE_M) {
      const t = (m + Math.min(TRACE_M, len - m) / 2) / len;
      if (distToPath([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], B) > 30) km += Math.min(TRACE_M, len - m) / 1000;
    }
  }
  return km;
}
// כמה מהקיצור (מסלול OSRM) סוטה מהמקטע של הקו, וכמה מהסטייה על דרכים שאוטובוסים נוסעים בהן
function shortcutCoverage(route, seg, busNear) {
  let devKm = 0, coveredKm = 0;
  if (!route || route.length < 2) return { devKm, coveredKm };
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], len = havM(a, b); if (!(len > 0)) continue;
    const brg = Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]);
    for (let m = 0; m < len; m += TRACE_M) {
      const t = (m + Math.min(TRACE_M, len - m) / 2) / len, p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      const w = Math.min(TRACE_M, len - m) / 1000;
      if (distToPath(p, seg) <= 30) continue;
      devKm += w;
      if (busNear(p, brg, 30)) coveredKm += w;
    }
  }
  return { devKm, coveredKm };
}
// לכל זוג תחנות עוקבות: טווח המרחקים ביניהן בכל הקווים שעוברים בו — לפי shape_dist_traveled
// (gtfs) ולפי האורך שנמדד על ה-shape (shape)
function pairDistances(lines) {
  const m = new Map();
  const base = (n) => String(n).replace(/[^0-9].*$/, "");
  const put = (e, key, km) => { const r = e[key]; if (!r) e[key] = { min: km, max: km }; else { r.min = Math.min(r.min, km); r.max = Math.max(r.max, km); } };
  for (const L of lines) {
    for (let i = 0; i + 1 < L.stops.length; i++) {
      const a = L.stops[i], b = L.stops[i + 1], k = a.id + "|" + b.id;
      let e = m.get(k); if (!e) { e = { bases: new Set(), gtfs: null, shape: null }; m.set(k, e); }
      e.bases.add(base(L.number) + "|" + L.operator);
      if (a.distM != null && b.distM != null && b.distM >= a.distM) put(e, "gtfs", (b.distM - a.distM) / 1000);
      const A = L._snap && L._snap[i], B = L._snap && L._snap[i + 1];
      if (A && B && B.along > A.along) put(e, "shape", B.along - A.along);
    }
  }
  return m;
}
// כל הקווים בזוג התחנות (3 מספרי קו לפחות) נוסעים אותו מרחק לפי המסלול שנמדד
function sameDistanceForAll(pd) {
  if (!pd || pd.bases.size < 3) return false;
  const tight = (r) => r && r.max - r.min <= Math.max(0.05, 0.03 * r.max);
  return tight(pd.shape);
}

// =====================  פענוח CSV/ZIP (מותאם מ-gtfs-worker.js)  =============
// מרכאות פותחות שדה רק בתחילתו; מרכאות באמצע (מתנ"ס, חב"ד ביעד הנסיעה) הן חלק מהטקסט
function parseCSV(line) {
  if (line.indexOf('"') < 0) return line.split(",");
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else { if (c === '"' && (i === 0 || line[i - 1] === ",")) q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c; }
  }
  out.push(cur); return out;
}
function lineSplitter(onLine) {
  let buf = ""; const dec = new TextDecoder("utf-8");
  return function (chunk, final) {
    buf += dec.decode(chunk, { stream: !final });
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      let line = buf.slice(0, idx); buf = buf.slice(idx + 1);
      if (line.charCodeAt(line.length - 1) === 13) line = line.slice(0, -1);
      if (line) onLine(line);
    }
    if (final && buf.length) { onLine(buf); buf = ""; }
  };
}
function rowHandler(rowFn) {
  let idx = null;
  return function (line) {
    const f = parseCSV(line);
    if (idx === null) { idx = {}; f.forEach((name, i) => (idx[name.trim().replace(/^﻿/, "")] = i)); return; }
    rowFn(f, idx);
  };
}
// מעבר זרימה סינכרוני על ה-ZIP (ב-Node אין UI לחסום, אז בלי setTimeout).
function runUnzip(u8, handlers) {
  const unzip = new fflate.Unzip();
  unzip.register(fflate.UnzipInflate);
  unzip.onfile = (file) => {
    const key = Object.keys(handlers).find((k) => file.name.endsWith(k));
    if (!key) return; // קובץ לא-נדרש — לא מפענחים (חיסכון)
    const spec = handlers[key];
    const split = lineSplitter(spec.onLine);
    file.ondata = (err, chunk, final) => {
      if (err) throw err;
      if (chunk && chunk.length) split(chunk, false);
      if (final) { split(new Uint8Array(0), true); if (spec.onEnd) spec.onEnd(); }
    };
    file.start();
  };
  const CHUNK = 1 << 22; // 4MB
  for (let off = 0; off < u8.length; off += CHUNK) {
    const end = Math.min(off + CHUNK, u8.length);
    unzip.push(u8.subarray(off, end), end >= u8.length);
  }
}

// =====================  טעינת מנוע-הזיהוי (data.js) עם shim ל-window  =======
global.window = {};
require("./data.js");
const D = global.window.KavBugData;
if (!D || !D.analyzeCity) { console.error("טעינת data.js נכשלה"); process.exit(1); }

// =====================  טעינת ההכרעה הדטרמיניסטית (components.jsx)  =========
// פונקציות-ההכרעה הן JavaScript טהור (ללא JSX), אז חותכים את הבלוק לפי שמות
// ומריצים אותו — בלי צורך ב-Babel.
function loadVerdict() {
  const c = fs.readFileSync(path.join(__dirname, "components.jsx"), "utf8");
  const start = c.indexOf("function entryAxisDisqualified");
  const end = c.indexOf("async function runAIVerdict");
  if (start < 0 || end < 0) throw new Error("לא נמצא בלוק-ההכרעה ב-components.jsx");
  const src = c.slice(start, end);
  return new Function(src + "; return { fallbackVerdict, entryAxisDisqualified, selfBacktrackLoop, gpsVerdict };")();
}
const V = loadVerdict();

// משקף את מסלול-ההכרעה של runAIVerdict *ללא* AI (כפי שרץ באתר כשאין שרת-AI).
// הפסילות (ציר כניסה, כיוון הפוך, קו-ייחוס במסוף) קודמות לזיהוי הלולאה, ולולאה במקטע
// הראשון/האחרון אינה נחשבת (fallbackVerdict).
function verdictOf(d) {
  try {
    const gv = V.gpsVerdict(d);
    if (gv) return gv;
    if (d.kind === "selfloop" || d.kind === "spur" || d.kind === "repeat" || d.kind === "sibling") return V.fallbackVerdict(d);
    const eax = V.entryAxisDisqualified(d);
    if (eax.bad) return { verdict: eax.verdict || "לא ניתן להשוואה", reason: eax.reason };
    return V.fallbackVerdict(d);
  } catch (e) { return { verdict: "(שגיאת-הכרעה)", reason: String(e && e.message) }; }
}

// =====================  הריצה  =============================================
function tnow() { return Date.now(); }
function secs(ms) { return (ms / 1000).toFixed(1) + "ש'"; }

(async function main() {
  if (!OSRM_LOCAL) throw new Error("סריקת ניווט מלאה דורשת OSRM_URL; התוצאות הקודמות נשמרות");
  const t0 = tnow();
  console.error("קורא את הקובץ:", zipPath);
  const u8 = new Uint8Array(fs.readFileSync(zipPath));
  console.error("גודל:", (u8.length / 1048576).toFixed(0), "MB");

  // ---- מעבר 1: תחנות / מפעילים / קווים ----
  const stops = new Map(), agencies = new Map(), routes = new Map();
  console.error("מעבר 1/4: תחנות, מפעילים, קווים…");
  runUnzip(u8, {
    "stops.txt": { onLine: rowHandler((f, ix) => {
      const lat = +f[ix["stop_lat"]], lng = +f[ix["stop_lon"]];
      if (!isFinite(lat) || !isFinite(lng)) return;
      // העיר יושבת בתוך stop_desc: "רחוב: X עיר: Y רציף: ..." — נשלפת לתצוגה
      const desc = ix["stop_desc"] != null ? (f[ix["stop_desc"]] || "") : "";
      const cm = desc.match(/עיר:\s*([^:]*?)\s*רציף/);
      stops.set(f[ix["stop_id"]], { name: (f[ix["stop_name"]] || "").trim(), lat, lng, city: cm ? cm[1].trim() : "" });
    }) },
    "agency.txt": { onLine: rowHandler((f, ix) => {
      agencies.set(f[ix["agency_id"]], (f[ix["agency_name"]] || "").trim());
    }) },
    "routes.txt": { onLine: rowHandler((f, ix) => {
      routes.set(f[ix["route_id"]], {
        number: (f[ix["route_short_name"]] || "").trim(),
        name: (f[ix["route_long_name"]] || "").trim(),
        desc: (f[ix["route_desc"]] || "").trim(),   // מק"ט-כיוון-חלופה
        agencyId: f[ix["agency_id"]],
      });
    }) },
  });
  console.error("  תחנות:", stops.size, "| קווים (routes):", routes.size);

  // ---- מעבר 2: stop_times — דדופ לנציג אחד לכל חתימת-מסלול (כל הארץ, ללא תיבה) ----
  console.error("מעבר 2/4: stop_times (החלק הארוך)…");
  // הקו של כל נסיעה — כדי ששתי חלופות עם אותן תחנות קצה ואותו מספר תחנות לא יתמזגו לנציג אחד
  const routeOfTrip = new Map();
  runUnzip(u8, { "trips.txt": { onLine: rowHandler((f, ix) => routeOfTrip.set(f[ix["trip_id"]], f[ix["route_id"]])) } });
  const bySig = new Map();
  let curTrip = null, curRows = null;
  const flush = () => {
    if (!curRows || !curRows.length) return;
    if (curRows.length >= MIN_STOPS) {
      curRows.sort((a, b) => a[0] - b[0]);
      const ids = curRows.map((r) => r[1]);
      const sig = (routeOfTrip.get(curTrip) || "") + "|" + ids[0] + "|" + ids[ids.length - 1] + "|" + ids.length;
      const ex = bySig.get(sig);
      if (!ex || curRows.length > ex.hits) bySig.set(sig, { trip: curTrip, hits: curRows.length, ids, dists: curRows.map((r) => r[2]) });
    }
  };
  runUnzip(u8, {
    "stop_times.txt": {
      onLine: rowHandler((f, ix) => {
        const t = f[ix["trip_id"]];
        if (t !== curTrip) { flush(); curTrip = t; curRows = []; }
        // shape_dist_traveled (מטרים מתחילת ה-shape) — מיקום התחנה על המסלול
        curRows.push([+f[ix["stop_sequence"]], f[ix["stop_id"]], ix["shape_dist_traveled"] != null ? f[ix["shape_dist_traveled"]] : ""]);
      }),
      onEnd: flush,
    },
  });
  console.error("  נציגי-מסלול ייחודיים:", bySig.size);

  // ---- מעבר 3: trips של הנציגים -> route_id + shape_id ----
  console.error("מעבר 3/4: trips…");
  const repTrips = new Set();
  for (const v of bySig.values()) repTrips.add(v.trip);
  const tripRoute = new Map(), tripShape = new Map();
  // ספירת נסיעות לכל קו לפי service_id — כדי לאמוד "יום עמוס" (ה-service עם הכי
  // הרבה נסיעות, בקירוב יום חול עמוס). משמש לחישוב ק"מ-מבוזבזים ביום.
  const routeSvc = new Map(); // route_id -> Map(service_id -> count)
  runUnzip(u8, {
    "trips.txt": { onLine: rowHandler((f, ix) => {
      const t = f[ix["trip_id"]];
      const rid = f[ix["route_id"]], svc = ix["service_id"] != null ? f[ix["service_id"]] : "";
      if (rid) { let m = routeSvc.get(rid); if (!m) { m = new Map(); routeSvc.set(rid, m); } m.set(svc, (m.get(svc) || 0) + 1); }
      if (!repTrips.has(t)) return;
      tripRoute.set(t, rid);
      if (ix["shape_id"] != null) { const sid = (f[ix["shape_id"]] || "").trim(); if (sid) tripShape.set(t, sid); }
    }) },
  });
  const tripsBusiest = new Map(); // route_id -> נסיעות ביום העמוס (max על פני services)
  for (const [rid, m] of routeSvc) { let mx = 0; for (const c of m.values()) if (c > mx) mx = c; tripsBusiest.set(rid, mx); }

  // נציג אחד לכל route (עדיפות: יש shape, ואז הכי הרבה תחנות)
  const bestPerRoute = new Map();
  for (const entry of bySig.values()) {
    const rid = tripRoute.get(entry.trip);
    if (!rid) continue;
    const cur = bestPerRoute.get(rid);
    if (!cur) { bestPerRoute.set(rid, entry); continue; }
    const eS = tripShape.has(entry.trip) ? 1 : 0, cS = tripShape.has(cur.trip) ? 1 : 0;
    if (eS > cS || (eS === cS && entry.hits > cur.hits)) bestPerRoute.set(rid, entry);
  }
  console.error("  קווים (נציג לכל route):", bestPerRoute.size);

  // רצף-התחנות *המסודר* של כל וריאנט לכל קו (לפי מספר). משמש לזהות "כיסוי שכונה":
  // וריאנט שעוצר בתחנת-ביניים *בין* שתי תחנות-הקצה של המקטע. חשוב שהבדיקה תהיה
  // לפי רצף-הנסיעה ולא רק קרבה-גיאוגרפית: קו עלול לעבור *ליד* תחנה שהוא כבר שירת
  // קודם (חפיפת-מסלול) — וזה אינו כיסוי של המקטע הזה.
  const lineVariants = new Map(); // number -> [ [ [lat,lng], ... ] ]
  for (const v of bySig.values()) {
    const rid = tripRoute.get(v.trip); if (!rid) continue;
    const info = routes.get(rid); if (!info) continue;
    const seq = [];
    for (const id of v.ids) { const s = stops.get(id); if (s) seq.push([s.lat, s.lng]); }
    if (seq.length < 2) continue;
    let arr = lineVariants.get(info.number); if (!arr) { arr = []; lineVariants.set(info.number, arr); }
    arr.push(seq);
  }

  // ---- מעבר 4: shapes של הנציגים ----
  console.error("מעבר 4/4: shapes (מסלולים מדויקים)…");
  const neededShapes = new Set();
  for (const entry of bestPerRoute.values()) { const sid = tripShape.get(entry.trip); if (sid) neededShapes.add(sid); }
  const shapeRaw = new Map();
  if (neededShapes.size) {
    runUnzip(u8, {
      "shapes.txt": { onLine: rowHandler((f, ix) => {
        const sid = f[ix["shape_id"]];
        if (!neededShapes.has(sid)) return;
        const lat = +f[ix["shape_pt_lat"]], lng = +f[ix["shape_pt_lon"]];
        if (!isFinite(lat) || !isFinite(lng)) return;
        let arr = shapeRaw.get(sid); if (!arr) { arr = []; shapeRaw.set(sid, arr); }
        arr.push([+f[ix["shape_pt_sequence"]], lat, lng]);
      }) },
    });
  }
  const shapePoly = new Map();
  for (const [sid, arr] of shapeRaw) { arr.sort((a, b) => a[0] - b[0]); shapePoly.set(sid, arr.map((r) => [+r[1].toFixed(5), +r[2].toFixed(5)])); }

  // ---- בניית הקווים (אותו מבנה כמו פלט ה-worker) ----
  const lines = [];
  for (const [rid, entry] of bestPerRoute) {
    const info = routes.get(rid); if (!info) continue;
    const pts = [];
    entry.ids.forEach((id, k) => {
      const s = stops.get(id), dm = entry.dists && entry.dists[k];
      if (s) pts.push({ id, name: s.name, city: s.city, lat: +s.lat.toFixed(5), lng: +s.lng.toFixed(5), distM: dm === "" || dm == null ? null : +dm });
    });
    if (pts.length < 2) continue;
    const sid = tripShape.get(entry.trip);
    lines.push({
      number: info.number, operator: agencies.get(info.agencyId) || "", color: DEFAULT_COLOR,
      name: info.name || ("קו " + info.number), stops: pts, shape: sid ? (shapePoly.get(sid) || null) : null,
      _rid: rid, _tripsDay: tripsBusiest.get(rid) || 0, _desc: info.desc || "",
    });
  }
  console.error("  קווים שנבנו:", lines.length, "| זמן עד כה:", secs(tnow() - t0));

  // ---- ניתוח (אותו מנוע כמו האתר) ----
  console.error("מנתח (זיהוי עיקופים + לולאות)…");
  D.addCity("כל הארץ", { key: "כל הארץ", center: { lat: 31.5, lng: 35 }, zoom: 8, lines });
  const allStops = [...stops].map(([id, s]) => ({ id, name: s.name, lat: s.lat, lng: s.lng }));
  const analyzed = D.analyzeCity("כל הארץ", { minExcess: MIN_EXCESS, allStops });
  console.error("  הניתוח הסתיים. זמן עד כה:", secs(tnow() - t0));

  // ---- סיבוב סגור: בדיקה מול ניווט מהכניסה לסיבוב ליציאה ממנו (רק עם OSRM מקומי) ----
  // אם הדרך הקצרה מהכניסה ליציאה היא 80% מהסיבוב או יותר — זו הדרך היחידה (רמפה במחלף), לא תקלה.
  // בלי OSRM הסיבוב נשאר "ספק".
  if (OSRM_LOCAL) {
    let checked = 0, dropped = 0;
    for (const L of analyzed.lines) {
      if (!L.issues) continue;
      for (let k = L.issues.length - 1; k >= 0; k--) {
        const d = L.issues[k].diag;
        if (!d || !d.ring || !d.ringIn || !d.ringOut) continue;
        const [la0, ln0, b0] = d.ringIn, [la1, ln1, b1] = d.ringOut;
        const j = await osrmFetch(`${OSRM_BASE}/route/v1/driving/${ln0},${la0};${ln1},${la1}?bearings=${b0},30;${b1},30&radiuses=30;30&overview=false`, 2);
        checked++;
        const r = j && j.code === "Ok" && j.routes && j.routes[0];
        if (!r) continue;                                   // בלי תשובה — נשאר "ספק"
        d.ringOsrmM = r.distance;
        if (r.distance >= 0.8 * d.excessKm * 1000) { L.issues.splice(k, 1); dropped++; }
        else d.ringVerified = true;
      }
    }
    console.error("  סיבובים סגורים שנבדקו בניווט:", checked, "| נפלו (אין דרך אחרת):", dropped);
    // פרסה עד תחנה שאף קו לא עוצר בה: "אמיתי" רק אם הניווט (עם כיוון הנסיעה בשני הקצוות)
    // מוצא דרך מהתחנה לתחנה שקצרה בחצי השלוחה לפחות. אחרת הפרסה היא כנראה הדרך היחידה — נשאר "ספק".
    let spurChecked = 0, spurOk = 0;
    const brgDeg = (p, q) => Math.round((Math.atan2((q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), q[0] - p[0]) * 180 / Math.PI + 360) % 360);
    for (const L of analyzed.lines) {
      if (!L.issues || !L._snap || !L.shape) continue;
      for (const it of L.issues) {
        const d = it.diag;
        if (!d || d.kind !== "spur" || !d.turnaround || d.apexServed || !it.segIdx) continue;
        const A = L._snap[it.segIdx[0]], B = L._snap[it.segIdx[0] + 1];
        if (!A || !B) continue;
        const seg = [A.proj];
        for (let k = A.seg + 1; k <= B.seg; k++) seg.push([L.shape[k][0], L.shape[k][1]]);
        seg.push(B.proj);
        // נקודה ~20 מ' מכל קצה, לכיוון הנסיעה
        let n0 = 1; while (n0 < seg.length - 1 && havM(seg[0], seg[n0]) < 20) n0++;
        let n1 = seg.length - 2; while (n1 > 0 && havM(seg[n1], seg[seg.length - 1]) < 20) n1--;
        const p0 = seg[0], p1 = seg[seg.length - 1];
        if (havM(p0, seg[n0]) < 1 || havM(seg[n1], p1) < 1) continue;
        const j = await osrmFetch(`${OSRM_BASE}/route/v1/driving/${p0[1]},${p0[0]};${p1[1]},${p1[0]}?bearings=${brgDeg(p0, seg[n0])},30;${brgDeg(seg[n1], p1)},30&radiuses=50;50&overview=false`, 2);
        spurChecked++;
        const r = j && j.code === "Ok" && j.routes && j.routes[0];
        if (!r) continue;
        d.spurOsrmM = Math.round(r.distance);
        d.spurVerified = d.lineRoadKm * 1000 - r.distance >= 0.5 * d.excessKm * 1000;
        if (d.spurVerified) spurOk++;
      }
    }
    console.error("  פרסות לתחנה בלי קווים שנבדקו בניווט:", spurChecked, "| יש דרך קצרה יותר:", spurOk);
  }

  // ---- איסוף תוצאות + הכרעה דטרמיניסטית ----
  // נסיעות GPS בפועל (המטמון של gps-scan.js, KAVBUG_GPS_CACHE): כמה נסיעות עברו במקטע כמו בתכנון
  for (const L of analyzed.lines) {
    if (!L.issues) continue;
    for (const it of L.issues) {
      if (!it.diag || !it.segIdx) continue;
      const s0 = it.segIdx[0], q = it.to ? L.stops.indexOf(it.to) : -1;
      const g = gpsSectionCheck(L, s0, (q > s0 ? q : s0 + 1) - 1);
      if (g) it.diag.gps = g;
    }
  }
  const issues = [];
  const byVerdict = {};
  const issueKeys = new Set();   // route_id + מזהי שתי התחנות — לסריקת הניווט
  for (const L of analyzed.lines) {
    if (!L.issues || !L.issues.length) continue;
    for (const it of L.issues) {
      if (it.from && it.to) issueKeys.add(L._rid + "|" + it.from.id + "|" + it.to.id);
      const d = it.diag || {};
      const vr = d.kind ? verdictOf(d) : { verdict: "(אין-אבחון)", reason: "" };
      // גאומטריה לציור על המפה: seg = מקטע הקו הנבדק (הכתום/העיקוף), ref = מסלול
      // קו-ההשוואה (הירוק). מעוגל ל-5 ספרות. round5 משאיר את הקובץ קומפקטי.
      const round5 = (g) => g && g.map((p) => [+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)]);
      const round4 = (g) => g && g.map((p) => [+(+p[0]).toFixed(4), +(+p[1]).toFixed(4)]); // ~11 מ' — מספיק לרקע
      // דילול-נקודות: משמיט נקודות קרובות (m2 = מרחק² בק"מ²-בקירוב) לחיסכון נפח
      // בלי לפגוע בצורת הכביש. שומר תמיד ראשונה ואחרונה.
      const thin = (g, m2) => {
        if (!g || g.length < 3) return g;
        const out = [g[0]]; let last = g[0];
        for (let k = 1; k < g.length - 1; k++) {
          const dy = (g[k][0] - last[0]) * 111, dx = (g[k][1] - last[1]) * 89;
          if (dy * dy + dx * dx >= m2) { out.push(g[k]); last = g[k]; }
        }
        out.push(g[g.length - 1]); return out;
      };
      // חיתוך *צפוף* של ה-shape הגולמי בין שתי תחנות (לפי נקודות-ההצמדה) — עוקב
      // אחר הכביש בפועל בלי קפיצות. (diag.lineGeometry מדולל ל-40 נק' עבור ה-AI
      // וגורם ל"ריחוף"; כאן בונים מהמקור הצפוף.) מטפל גם בלולאה (along עולה).
      const sliceDense = (LL, a, b) => {
        if (!LL.shape || LL.shape.length < 2 || !LL._snap) return null;
        let A = LL._snap[a], B = LL._snap[b];
        if (!A || !B) return null;
        if (B.along < A.along) { const t = A; A = B; B = t; }
        const out = [A.proj];
        for (let k = A.seg + 1; k <= B.seg; k++) {
          const pt = [LL.shape[k][0], LL.shape[k][1]];
          const lp = out[out.length - 1];
          if (!lp || lp[0] !== pt[0] || lp[1] !== pt[1]) out.push(pt);
        }
        const lp = out[out.length - 1];
        if (!lp || lp[0] !== B.proj[0] || lp[1] !== B.proj[1]) out.push(B.proj);
        return out.length > 1 ? out : null;
      };
      const segIdx = it.segIdx && it.segIdx[0];
      let seg = (segIdx != null) ? sliceDense(L, segIdx, segIdx + 1) : null;
      if (!(seg && seg.length > 1)) seg = (d.lineGeometry && d.lineGeometry.length > 1) ? d.lineGeometry : ((L._geom && segIdx != null && L._geom[segIdx]) || null);
      seg = thin(seg, 0.00003);             // ~5 מ' — צפוף, עוקב אחר הכביש
      // קו-הרקע (כחול): *חלון צפוף* סביב העיקוף (3 תחנות לפני/אחרי) במקום כל הקו
      // הארוך — כך הוא צפוף ועוקב אחר הכביש (לא "מרחף") ונשאר קטן. נותן הקשר: רואים
      // את הקו נכנס ויוצא מאזור העיקוף.
      // כל מסלול הקו (שלמה 24.12) — מדולל ל-~40 מ', עדיין עוקב אחר הכביש. בלי shape — החלון סביב העיקוף
      let lineShape = L.shape && L.shape.length > 1 ? thin(L.shape, 0.0009) : null;
      if (!(lineShape && lineShape.length > 1) && segIdx != null && L.stops) {
        const a = Math.max(0, segIdx - 3), b = Math.min(L.stops.length - 1, segIdx + 4);
        lineShape = thin(sliceDense(L, a, b), 0.00003);
      }
      // "כיסוי שכונה": מסווגים עיקוף מחדש כ"כיסוי לגיטימי" *רק* אם קיים וריאנט של
      // אותו קו שעוצר בתחנת-ביניים *ברצף-הנסיעה* בין שתי תחנות-הקצה של המקטע,
      // והתחנה יושבת על מסלול-העיקוף. כך מבדילים בין שירות-שכונה אמיתי (קו 31: 4
      // תחנות ב-שדרות האורנים בין "אכזיב/מולר" ל-"צומת גשר הזיו") לבין קו שסתם עובר
      // *ליד* תחנות ששירת קודם (חפיפת-מסלול) — שזה לא כיסוי של המקטע.
      let vr2 = vr;
      // (שלוחה / נסיעה חוזרת / חלופה ארוכה: בלי תחנות בקטע — וריאנט אחר שעוצר שם לא מצדיק את החלופה הזו)
      if (vr.verdict === "אמיתי" && !vr.gps && seg && seg.length > 1 && !["spur", "repeat", "sibling"].includes(d.kind)) {
        const e0 = seg[0], e1 = seg[seg.length - 1];
        let covered = false;
        for (const seq of (lineVariants.get(L.number) || [])) {
          // אינדקס התחנה הקרובה ביותר לכל קצה (עד 60 מ') — מזהים את המקטע ברצף
          let i0 = -1, d0 = 60, i1 = -1, d1 = 60;
          for (let k = 0; k < seq.length; k++) {
            const a = havM(seq[k], e0); if (a < d0) { d0 = a; i0 = k; }
            const b = havM(seq[k], e1); if (b < d1) { d1 = b; i1 = k; }
          }
          if (i0 < 0 || i1 < 0) continue;
          const lo = Math.min(i0, i1), hi = Math.max(i0, i1);
          for (let k = lo + 1; k < hi; k++) {
            const s = seq[k];
            // תחנת-ביניים אמיתית: רחוקה משתי הקצוות *ויושבת על* מסלול-העיקוף
            if (havM(s, e0) > 45 && havM(s, e1) > 45 && distToPath(s, seg) < 40) { covered = true; break; }
          }
          if (covered) break;
        }
        if (covered) vr2 = { verdict: "כיסוי לגיטימי", reason: "וריאנט של הקו עוצר בתחנות-ביניים בתוך המקטע (כיסוי שכונה) — לא עיקוף מיותר, אלא בחירת מסלול שמשרתת נוסעים." };
      }
      if (!it.edge) byVerdict[vr2.verdict] = (byVerdict[vr2.verdict] || 0) + 1;
      const excessKm = +(it.km || d.excessKm || 0).toFixed(3);
      const tripsDay = L._tripsDay || 0;
      issues.push({
        line: L.number, operator: L.operator, dir: (L.name || "").trim(),
        rd: L._desc || "", type: it.type,
        from: it.from && it.from.name, to: it.to && it.to.name,
        city: (() => { const a = it.from && it.from.city, b = it.to && it.to.city;
          return a && b && a !== b ? a + " ↔ " + b : (a || b || ""); })(),
        lat: it.loop && it.loop.a ? it.loop.a[0] : it.from && it.from.lat, lng: it.loop && it.loop.a ? it.loop.a[1] : it.from && it.from.lng,
        loop: it.loop || null,
        edge: it.edge ? 1 : 0,
        ref: it.refNumber, excessKm,
        tripsDay, wasteDayKm: +(excessKm * tripsDay).toFixed(1),
        ratio: d.ratio != null ? +d.ratio.toFixed(2) : null,
        verdict: vr2.verdict, reason: vr2.reason || "",
        gps: d.gps || null, gpsConfirmed: vr2.gps ? 1 : 0,
        seg: round5(seg), refGeom: round5(it.refGeom), lineShape: round5(lineShape),
      });
    }
  }
  issues.sort((a, b) => b.excessKm - a.excessKm);

  // ---- בדיקת ניווט על *כל* המקטעים בכל הקווים (רק עם שרת OSRM מקומי) ----
  // לכל שתי תחנות עוקבות: אורך המסלול בפועל מול הדרך הקצרה ברכב, כשמגיעים לכל
  // תחנה מצד הדלת. כל עודף מעל רצפת הרעש (MIN_EXCESS) נכנס כ"ספק" לבדיקה, אלא אם
  // הקיצור הוא בעצם אותה דרך (הפרש מדידה) או שכל הקווים בזוג התחנות נוסעים אותו מרחק.
  // מקטע ראשון/אחרון (או ליד מסוף) נכנס לקטגוריה "תחנה ראשונה / אחרונה"; קיצור שאף אוטובוס
  // לא נוסע בו נשאר עם הערה. זה חסם-תחתון (רכב פרטי), לא פסק-דין.
  if (OSRM_LOCAL) {
    console.error("בדיקת ניווט על כל המקטעים (OSRM מקומי)…");
    const busNear = busTraceIndex(analyzed.lines);
    const pairDist = pairDistances(analyzed.lines);
    const pairs = [];
    for (const L of analyzed.lines) {
      if (!L.stops || !L._snap || !L.shape) continue;
      for (let i = 0; i + 1 < L.stops.length; i++) {          // כולל מקטעי קצה (קטגוריה נפרדת)
        const A = L._snap[i], B = L._snap[i + 1];
        if (!A || !B || !(B.along > A.along)) continue;
        const a = L.stops[i], b = L.stops[i + 1];
        if (issueKeys.has(L._rid + "|" + a.id + "|" + b.id)) continue;
        pairs.push({ L, i, A, B, a, b });
      }
    }
    console.error("  מקטעים לבדיקה:", pairs.length);
    let done = 0, found = 0, requests = 0, responses = 0, failures = 0;
    const skipped = { reversal: 0, belowFloor: 0, sameRoad: 0, uncovered: 0, sameDistance: 0 };
    const navigationScan = { status: "running", pairs: pairs.length };
    const cache = new Map();
    const work = async (pr) => {
      const { L, A, B, a, b } = pr;
      const seg = [A.proj];
      for (let k = A.seg + 1; k <= B.seg; k++) seg.push([L.shape[k][0], L.shape[k][1]]);
      seg.push(B.proj);
      let km = 0; for (let k = 1; k < seg.length; k++) km += havM(seg[k - 1], seg[k]) / 1000;
      if (km < MIN_EXCESS) return;
      // נקודות ההתחלה והסוף — על מסלול האוטובוס עצמו (לא נקודת התחנה), עם כיוון הנסיעה
      // שלו שם. כך OSRM לא יכול "להצמיד" לכביש מקביל (158: הכביש שמעל) או לנתיב הנגדי
      // (100: הצד השני של הכביש) — שלמה 28.09
      const brg = (p, q) => { const y = (q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), x = q[0] - p[0]; return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360); };
      const p0 = seg[0], p0n = seg[Math.min(seg.length - 1, 1)], p1 = seg[seg.length - 1], p1p = seg[Math.max(0, seg.length - 2)];
      if (havM(p0, p0n) < 1 || havM(p1p, p1) < 1) return;
      const ck = p0.join(",") + ";" + p1.join(",");
      let o = cache.get(ck);
      if (o === undefined) {
        const j = await osrmFetch(`${OSRM_BASE}/route/v1/driving/${p0[1]},${p0[0]};${p1[1]},${p1[0]}?bearings=${brg(p0, p0n)},30;${brg(p1p, p1)},30&radiuses=50;50&overview=full&geometries=geojson`, 2);   // ניסיון חוזר רק לכשל זמני; NoSegment/NoRoute היא תשובה, לא תקלה
        requests++;
        if (j && ["Ok", "NoRoute", "NoSegment"].includes(j.code)) responses++;
        else failures++;
        const r = j && j.code === "Ok" && j.routes && j.routes[0];
        o = r ? { km: r.distance / 1000, sec: r.duration, route: r.geometry.coordinates.map((c) => [c[1], c[0]]) } : null;
        cache.set(ck, o);
      }
      if (!o || !(o.km > 0)) return;
      const ratio = km / o.km, excess = km - o.km;
      // כל עודף נחשב (שלמה 16.12) — רק רצפת רעש של מדידה
      if (excess < MIN_EXCESS) { skipped.belowFloor++; return; }
      // פרסה בדרך הקצרה = לא דרך שאוטובוס יכול לנסוע בה. גם "פרסה" דרך צומת בכביש מחולק
      // (שני נתיבים נפרדים) — OSRM רואה בה שתי פניות שמאלה ולא פרסה, כך שהקנס בפרופיל לא תופס
      // אותה (קו 100 בראשל"צ, שלמה 28.09). כלל: היפוך כיוון של יותר מ-120° בתוך 50 מ' — לא נחשב קיצור.
      if (hasReversal(o.route)) { skipped.reversal++; return; }
      // הקיצור צריך לעבור בדרך אחרת, שאוטובוס כלשהו נוסע בה באותו כיוון
      // הקו לא נוסע בשום מקום שהקיצור לא עובר בו — אותה דרך, וההפרש הוא מדידה
      if (offPathKm(seg, o.route) < NAV_MIN_DEVIATION_KM) { skipped.sameRoad++; return; }
      // הקיצור יוצא מדרכו של הקו — צריך שאוטובוס כלשהו ייסע בו באותו כיוון.
      // (קיצור שכולו על דרכו של הקו — הקו עושה סיבוב או שלוחה מעליו — לא צריך בדיקה כזו)
      // הקיצור יוצא מדרכו של הקו ואף אוטובוס לא נוסע בו באותו כיוון: לא מסננים (שלמה 16.12) — נשאר "ספק" עם הערה
      const cov = shortcutCoverage(o.route, seg, busNear);
      const uncovered = cov.devKm >= NAV_MIN_DEVIATION_KM && cov.coveredKm < NAV_MIN_COVERAGE * cov.devKm;
      if (uncovered) skipped.uncovered++;
      // כל הקווים בזוג התחנות נוסעים אותו מרחק — לא טעות של הקו הזה
      const pd = pairDist.get(a.id + "|" + b.id);
      if (sameDistanceForAll(pd)) { skipped.sameDistance++; return; }
      found++;
      const edge = pr.i === 0 || pr.i === L.stops.length - 2 || NAV_TERMINAL.test(a.name) || NAV_TERMINAL.test(b.name);
      const r5 = (g) => g && g.map((p) => [+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)]);
      // כל מסלול הקו (כחול, שלמה 24.12), מדולל: נקודה כל ~30 מ' (m2 — מרחק² בק"מ²)
      const thinN = (g, m2) => {
        if (!g || g.length < 3) return g;
        const out = [g[0]]; let last = g[0];
        for (let k = 1; k < g.length - 1; k++) {
          const dy = (g[k][0] - last[0]) * 111, dx = (g[k][1] - last[1]) * 89;
          if (dy * dy + dx * dx >= m2) { out.push(g[k]); last = g[k]; }
        }
        out.push(g[g.length - 1]); return out;
      };
      const tripsDay = L._tripsDay || 0;
      const gps = gpsSectionCheck(L, pr.i, pr.i);
      const gv = gps && V.gpsVerdict({ gps, fromName: a.name, toName: b.name });
      // זמן: הקיצור קצר יותר, אבל האם הוא גם מהיר יותר מהדרך של הקו?
      const lineSec = await lineTime(seg, o.km * 1000);
      const slow = D.navTime.notFaster(o.sec, lineSec);
      issues.push({
        line: L.number, operator: L.operator, dir: (L.name || "").trim(), rd: L._desc || "",
        type: "ניווט", from: a.name, to: b.name,
        city: a.city && b.city && a.city !== b.city ? a.city + " ↔ " + b.city : (a.city || b.city || ""),
        lat: a.lat, lng: a.lng,
        ref: null, excessKm: +excess.toFixed(3), tripsDay, wasteDayKm: +(excess * tripsDay).toFixed(1),
        ratio: +ratio.toFixed(2), verdict: gv ? "אמיתי" : "ספק",
        edge: edge ? 1 : 0, gps: gps || null, gpsConfirmed: gv ? 1 : 0,
        optSec: o.sec ? Math.round(o.sec) : null, lineSec: lineSec ? Math.round(lineSec) : null,
        optMin: D.navTime.minutes(o.sec), lineMin: D.navTime.minutes(lineSec), notFaster: slow ? 1 : 0,
        reason: `${gv ? gv.reason + " " : ""}${slow && !gv ? D.navTime.slowShortcutReason(excess, o.sec, lineSec) + " " : ""}המסלול בין התחנות ארוך ב-${Math.round(excess * 1000)} מ' (פי ${ratio.toFixed(2)}) מהדרך הקצרה ברכב (${Math.round(o.km * 1000)} מ', מאותו כביש ובאותו כיוון נסיעה). ${uncovered ? "אף קו אוטובוס לא נוסע בדרך הקצרה הזו." : "אוטובוסים אחרים נוסעים בדרך הקצרה."}${edge ? " המקטע הראשון או האחרון בנסיעה (יציאה ממסוף או כניסה אליו)." : ""} ייתכן נתיב תח"צ, איסור פנייה או מסוף — לבדיקה.`,
        seg: r5(seg), refGeom: null, lineShape: L.shape && L.shape.length > 1 ? r5(thinN(L.shape, 0.0009)) : null, optKm: +o.km.toFixed(3), optRatio: +ratio.toFixed(2), optRoute: r5(o.route), _nav: 1,
      });
    };
    const POOL = 8;
    for (let k = 0; k < pairs.length; k += POOL) {
      await Promise.all(pairs.slice(k, k + POOL).map(work));
      done = Math.min(pairs.length, k + POOL);
      if (done % 8000 < POOL) console.error("  ניווט:", done, "/", pairs.length, "| חשודים:", found);
    }
    if (!requests || failures) throw new Error(`סריקת ניווט לא הושלמה: ${responses}/${requests} תשובות, ${failures} כשלים; לא מפרסמים דוח חלקי`);
    global.navigationScan = { ...navigationScan, status: "completed", requests, responses, failures, found, skipped, timeRequests: timeStats.requests, timeOk: timeStats.ok, completedAt: new Date().toISOString() };
    console.error("  ניווט הסתיים — מקטעים חשודים:", found, "| בקשות:", requests, "| תשובות:", responses, "| סוננו:", JSON.stringify(skipped));
    console.error("  זמן בדרך של הקו — בקשות:", timeStats.requests, "| זמן אמין:", timeStats.ok, "| אורך לא תואם:", timeStats.untrusted, "| הקיצור כמעט לא חוסך זמן:", issues.filter((x) => x._nav && x.notFaster).length);
    issues.sort((a, b) => b.excessKm - a.excessKm);
  }

  // ---- העשרת OSRM: על *כל* המקטעים עם גאומטריה (לא רק "ספק") ----
  // הרצה קודמת על כל 280 המקטעים בקצב מהיר (300ms) הפעילה הגבלת-קצב זמנית
  // בשרת-ההדגמה הציבורי ונכשלה לגמרי (0/280). עכשיו רצים על כולם, אבל בקצב
  // *איטי ומכובד בהרבה* (2 שנ' בין בקשות) כדי לא לחזור על אותה תקלה — ריצה
  // מלאה לוקחת ~10-15 דקות, לא קורסת, פשוט לוקחת זמן.
  //
  // חשוב: לשאר-הכרעות (לא "ספק") *לא* משנים את הפסק על סמך OSRM בלבד — רק
  // מוסיפים אנוטציה (optKm/optRatio/optRoute) למידע/לציור. הסיבה: OSRM הוא
  // ניווט-רכב-פרטי, ואוטובוס עשוי לנסוע ארוך יותר *לגיטימית* (נתיבי-תח"צ,
  // איסורי-פנייה, מסופים) — זה חסם-תחתון/אינדיקציה, לא פסק-דין. במקום זאת
  // מסמנים osrmFlag על "אמיתי" שה-OSRM חושב שהוא כבר קרוב-לאופטימלי (ratio
  // נמוך), כדי שאפשר יהיה לראות את אלה בנפרד ולבדוק אנושית — בלי לדרוס הכרעה
  // שכבר אומתה ידנית על קווים רבים בעבר. ל"ספק" (מעטים, לרוב 0-2) ממשיכים
  // לפתור אוטומטית כמו קודם — שם אין הכרעה קיימת לדרוס.
  console.error("מעשיר עם ניווט אובייקטיבי (OSRM) — כל המקטעים…");
  const osrmIssues = issues.filter((it) => it.seg && it.seg.length > 1 && !it._nav);   // מקטעי הניווט כבר נבדקו
  console.error("  מקטעים שיועשרו:", osrmIssues.length, "(מתוך", issues.length, ")");
  const r5 = (g) => g && g.map((p) => [+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)]);
  const thinP = (g, m2) => {
    if (!g || g.length < 3) return g;
    const out = [g[0]]; let last = g[0];
    for (let k = 1; k < g.length - 1; k++) { const dy = (g[k][0] - last[0]) * 111, dx = (g[k][1] - last[1]) * 89; if (dy * dy + dx * dx >= m2) { out.push(g[k]); last = g[k]; } }
    out.push(g[g.length - 1]); return out;
  };
  const segKm = (g) => { let s = 0; for (let k = 1; k < g.length; k++) s += havM(g[k - 1], g[k]) / 1000; return s; };
  let osrmOk = 0;
  for (let idx = 0; idx < osrmIssues.length; idx++) {
    const it = osrmIssues[idx];
    const seg = it.seg;
    let o = await osrmRoute(seg[0], seg[seg.length - 1]);
    if (!OSRM_LOCAL) await sleep(2000); // קצב מכובד ובטוח לשרת-ההדגמה הציבורי — בשרת המקומי אין צורך
    // הקו קצר מהניווט "מצד המדרכה" — כנראה נקודת הקצה הוצמדה לכביש הלא נכון; בודקים שוב בלי צד המדרכה ולוקחים את הקצר
    if (o && o.km > 0 && segKm(seg) < o.km) {
      const o2 = await osrmRoute(seg[0], seg[seg.length - 1], false);
      if (!OSRM_LOCAL) await sleep(2000);
      if (o2 && o2.km > 0 && o2.km < o.km) o = o2;
    }
    if ((idx + 1) % 20 === 0 || idx === osrmIssues.length - 1) console.error("  OSRM התקדמות:", idx + 1, "/", osrmIssues.length, "| הצליחו:", osrmOk);
    if (!o || !(o.km > 0)) continue;
    osrmOk++;
    it.optKm = +o.km.toFixed(3);
    it.optRatio = +(segKm(seg) / o.km).toFixed(2);
    if (o.sec) { it.optSec = Math.round(o.sec); it.optMin = D.navTime.minutes(o.sec); }
    it.optRoute = r5(thinP(o.route, 0.00003));
    // שלוחה / נסיעה חוזרת / סיבוב: היחס לדרך הקצרה במקטע כולו לא אומר כלום על לולאה קצרה בתוכו
    // (שם ההכרעה כבר נעשתה לפי צורת המסלול, הניווט מהכניסה ליציאה ו-GPS)
    const shapeKind = ["spur", "repeat"].includes(it.type);
    if (it.verdict === "ספק" && !shapeKind) {
      // פתרון "ספק" לפי היחס לאופטימום האובייקטיבי — אין הכרעה קיימת לדרוס
      // לפני "אמיתי" לפי היחס: גם הזמן — קיצור שכמעט לא חוסך זמן משאיר "ספק"
      // (שני הזמנים באותה שיטה: כיוון נסיעה בנקודות, בלי "צד המדרכה")
      let lineSec = null, sc = null;
      if (it.optRatio >= 1.5) {
        sc = await shortcutTime(seg);
        if (!OSRM_LOCAL) await sleep(2000);
        if (sc) {
          lineSec = await lineTime(seg, sc.m);
          if (!OSRM_LOCAL) await sleep(2000);
          it.optSec = Math.round(sc.sec); it.optMin = D.navTime.minutes(sc.sec);
          if (lineSec) { it.lineSec = Math.round(lineSec); it.lineMin = D.navTime.minutes(lineSec); }
        }
      }
      if (it.optRatio >= 1.5 && sc && D.navTime.notFaster(sc.sec, lineSec)) {
        it.notFaster = 1;
        it.reason = D.navTime.slowShortcutReason((segKm(seg) * 1000 - sc.m) / 1000, sc.sec, lineSec) + " " + it.reason;
      } else if (it.optRatio >= 1.5) { it.verdict = "אמיתי"; it.reason = `הקו נוסע פי ${it.optRatio} מהדרך הקצרה בכביש (ניווט OSRM: ${Math.round(o.km * 1000)} מ') — עיקוף אמיתי לפי אמת אובייקטיבית.`; }
      else if (it.optRatio <= 1.2) { it.verdict = "לא ניתן להשוואה"; it.reason = `הקו נוסע במסלול קרוב-לאופטימלי (פי ${it.optRatio} מהדרך הקצרה בכביש) — אין עיקוף מיותר בפועל.`; }
      // 1.2–1.5: גבולי — נשאר "ספק"
    } else if (it.verdict === "אמיתי" && !shapeKind && !it.gpsConfirmed && it.optRatio >= 1.0 && it.optRatio <= 1.2) {
      // דגל (לא שינוי-הכרעה): OSRM חושב שהמסלול כבר קרוב-לאופטימלי, למרות
      // שההכרעה הראשית קבעה "אמיתי". *חייב* optRatio>=1.0 — אם ratio<1 המסלול
      // המסומן קצר מהאופטימום-לרכב, וזה *לא* עדות-נגד: זה קורה כשלאוטובוס יש
      // גישה לרחוב שרכב פרטי לא יכול (נתיב-תח"צ/רחוב-סגור-לרכב/מדרחוב) — נבדק
      // בפועל בקו 28 (יחס 0.36): המקטע המסומן אורכו 432 מ' וקו-אווירי רק 244
      // מ', בעוד OSRM הלך 1197 מ' כי הרחוב הישיר כנראה סגור לרכב. במקרה כזה
      // ratio-נמוך *לא* סותר "אמיתי" ואסור לסמן worth-review. רק ratio בטווח
      // 1.0–1.2 (המסלול לא קצר מרכב, ולכן אין "אליבי" של תשתית-תח"צ) הוא באמת
      // ראוי-לבדיקה-אנושית.
      it.osrmFlag = "worth-review";
    }
  }
  console.error("  OSRM ענה עבור", osrmOk, "מתוך", osrmIssues.length, "מקטעים. | בקשות זמן בדרך של הקו (סה\"כ):", timeStats.requests);

  // בונים מחדש את הפילוח + הבזבוז אחרי הסיווג-מחדש
  for (const k of Object.keys(byVerdict)) delete byVerdict[k];
  for (const it of issues) if (!it.edge) byVerdict[it.verdict] = (byVerdict[it.verdict] || 0) + 1;
  // "תחנה ראשונה / אחרונה": קטגוריה נפרדת, אחרי הממצאים הראשיים, לא בכותרת
  issues.sort((a, b) => (a.edge || 0) - (b.edge || 0) || b.excessKm - a.excessKm);
  const edgeCount = issues.filter((i) => i.edge).length;

  // ---- כתיבה ----
  const real = issues.filter((i) => i.verdict === "אמיתי" && !i.edge);
  const totalWasteDayKm = +real.reduce((s, i) => s + (i.wasteDayKm || 0), 0).toFixed(0);
  const report = {
    generatedAt: new Date().toISOString(),
    sourceZip: path.basename(zipPath),
    navigationScan: global.navigationScan,
    totalLines: analyzed.lines.length,
    totalIssues: issues.length,
    realCount: real.length,
    edgeCount,
    totalWasteDayKm, // סה"כ ק"מ מבוזבזים ביום עמוס (עיקופים אמיתיים × נסיעות/יום)
    byVerdict,
    issues,
  };
  fs.writeFileSync(outPrefix + ".json", JSON.stringify(report, null, 2));

  // פיצול לטובת הדפדפן: הקובץ המלא מחזיק גאומטריות לכל 222 הרשומות
  // (~3.5MB), בעוד שהטבלה צריכה רק את השדות הטבלאיים (~100KB). הקובץ
  // הרזה נטען מיד, והגאומטריה (country-geo.json) רק כשפותחים מפה.
  const GEO_FIELDS = ["seg", "refGeom", "lineShape", "optRoute", "optSteps"];
  // _k: טביעה בשני הקבצים — הדפדפן בודק שהגאומטריה שייכת לאותה רשומה (שלמה 29.10)
  const keyOf = (i) => { const t = [i.type, i.line, i.operator, i.dir, i.from, i.to, i.lat, i.lng].map((x) => (x == null ? "" : String(x))).join("|"); let h = 5381; for (let k = 0; k < t.length; k++) h = ((h << 5) + h + t.charCodeAt(k)) | 0; return (h >>> 0).toString(36); };
  const liteIssues = issues.map((i, idx) => {
    const o = { _g: idx, _k: keyOf(i) };   // מפתח הגאומטריה בקובץ הנלווה + טביעה
    for (const k of Object.keys(i)) if (!GEO_FIELDS.includes(k)) o[k] = i[k];
    o.hasGeo = !!((i.seg && i.seg.length > 1) || (i.refGeom && i.refGeom.length > 1));
    return o;
  });
  fs.writeFileSync(outPrefix + "-lite.json",
    JSON.stringify({ ...report, issues: liteIssues }));
  const geo = issues.map((i) => {
    const g = { _k: keyOf(i) };
    for (const k of GEO_FIELDS) if (i[k] != null) g[k] = i[k];
    return g;
  });
  fs.writeFileSync(outPrefix.replace(/country-scan$/, "country-geo") + ".json", JSON.stringify(geo));

  const esc = (s) => '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"';
  const header = ["verdict", "line", "operator", "type", "from", "to", "ref", "excessKm", "tripsDay", "wasteDayKm", "ratio", "lat", "lng", "reason", "edge", "optMin", "lineMin"];
  const csv = [header.join(",")].concat(
    issues.map((i) => [i.verdict, i.line, i.operator, i.type, i.from, i.to, i.ref, i.excessKm, i.tripsDay, i.wasteDayKm, i.ratio, i.lat, i.lng, i.reason, i.edge ? 1 : 0, i.optMin, i.lineMin].map(esc).join(","))
  ).join("\n");
  fs.writeFileSync(outPrefix + ".csv", "﻿" + csv); // BOM כדי שעברית תיפתח נכון באקסל

  // ---- סיכום ----
  console.error("\n========== סיכום ==========");
  console.error("קווים שנסרקו:", analyzed.lines.length);
  console.error('סה"כ מקטעים מסומנים:', issues.length);
  console.error("פילוח לפי הכרעה:");
  for (const [k, n] of Object.entries(byVerdict).sort((a, b) => b[1] - a[1])) console.error("   " + k + ": " + n);
  console.error("עיקופים *אמיתיים*:", real.length);
  console.error('ק"מ מבוזבזים ביום עמוס (אמיתיים):', totalWasteDayKm.toLocaleString("en-US"));
  console.error("זמן כולל:", secs(tnow() - t0));
  console.error("נכתב: " + outPrefix + ".json + -lite.json + country-geo.json , " + outPrefix + ".csv");
})();
