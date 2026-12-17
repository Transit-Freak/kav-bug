// בדיקת רגרסיה: מיקום תחנות על המסלול (snapStopsToShape) והגלאי של שלוחה לתחנה זרה.
// 1. קו 185 באליקים — המסלול עובר ליד "מסעף אליקים למערב" פעמיים (הלוך ואחרי המחלף);
//    התחנה צריכה לשבת על המעבר הראשון, והמרחק לתחנה הבאה ~520 מ' (לא 3.5 ק"מ).
// 2. מסלול סינתטי שעובר פעמיים ליד אותה תחנה, בלי shape_dist_traveled — ההיטל במעבר הנכון.
// 3. shape_dist_traveled שגוי (קצר מהקו האווירי) — חוזרים להיטל.
// 4. הגלאי מוצא את השלוחה למחנה אליקים, תחנה שהקו לא עוצר בה בכיוון הזה.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const ctx = { window: {}, console, Math, JSON, Map, Set, Array, Object, Number, isFinite };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "data.js"), "utf8"), ctx, { filename: "data.js" });
const D = ctx.window.KavBugData;

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) fails++; };
const km = (x) => Math.round(x * 1000) + " מ'";

// ---- 1. אליקים ----
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "elyakim-185.json"), "utf8"));
const offKm = fx.gtfsOffsetM / 1000;
{
  const r = D.snapStopsToShape(fx.stops, fx.shape);
  ok(r && r.pos.length === fx.stops.length, "אליקים: כל התחנות הוצמדו");
  const at = (code) => r.pos[fx.stops.findIndex((s) => s.code === code)];
  const expect = { "59581": 18.656, "59579": 19.179, "59580": 21.301 };
  for (const [code, gtfsKm] of Object.entries(expect)) {
    const p = at(code);
    ok(p && Math.abs(p.along + offKm - gtfsKm) < 0.1, `אליקים: תחנה ${code} ב-${km(p.along + offKm)} (GTFS ${km(gtfsKm)})`);
  }
  const span = at("59579").along - at("59581").along;
  ok(span > 0.45 && span < 0.65, `אליקים: מסעף אליקים למערב ← מחלף אליקים למערב = ${km(span)} (צפוי ~520 מ')`);

  // בלי shape_dist_traveled: היטל לפי סדר — עדיין המעבר הראשון
  const bare = fx.stops.map((s) => Object.assign({}, s, { distM: null }));
  const r2 = D.snapStopsToShape(bare, fx.shape);
  const i81 = fx.stops.findIndex((s) => s.code === "59581");
  ok(Math.abs(r2.pos[i81].along - r.pos[i81].along) < 0.1, `אליקים בלי GTFS: תחנה 59581 ב-${km(r2.pos[i81].along + offKm)}`);
}

// ---- 2. מסלול סינתטי עם שני מעברים ----
// מזרחה 1 ק"מ, פרסה, ומערבה 1 ק"מ במרחק 20 מ' צפונה. תחנה B באמצע — קרובה לשני המעברים.
{
  const lat0 = 32, dLat = 0.02 / 110.574, kx = 111.32 * Math.cos(lat0 * Math.PI / 180);
  const P = (xKm, yKm) => [lat0 + yKm / 110.574, 35 + xKm / kx];
  const shape = [];
  for (let x = 0; x <= 1.0001; x += 0.05) shape.push(P(x, 0));
  shape.push(P(1.03, 0.01));
  for (let x = 1; x >= -0.0001; x -= 0.25) shape.push(P(x, 0.02)); // מעבר חוזר דליל בקודקודים
  const S = (id, x, y) => { const p = P(x, y); return { id, name: id, lat: p[0], lng: p[1], distM: null }; };
  const stops = [S("A", 0.1, -0.005), S("B", 0.5, 0.012), S("C", 0.9, -0.005), S("D", 0.4, 0.025)];
  const r = D.snapStopsToShape(stops, shape);
  const al = r.pos.map((p) => p.along);
  ok(Math.abs(al[1] - 0.5) < 0.05, `שני מעברים: B על המעבר הראשון (${km(al[1])}, צפוי ~500 מ')`);
  ok(al[3] > 1.5 && al[3] < 1.7, `שני מעברים: D על המעבר החוזר (${km(al[3])}, צפוי ~1,640 מ')`);
  ok(al[0] < al[1] && al[1] < al[2] && al[2] < al[3], "שני מעברים: הסדר נשמר");

  // shape_dist_traveled שגוי — קצר מהקו האווירי בין A ל-C: לא סומכים עליו
  const bad = stops.map((s, k) => Object.assign({}, s, { distM: [100, 300, 350, 1640][k] }));
  const r3 = D.snapStopsToShape(bad, shape);
  ok(Math.abs(r3.pos[2].along - 0.9) < 0.05, `GTFS שגוי: C בהיטל (${km(r3.pos[2].along)}, צפוי ~900 מ')`);
}

// ---- 4. הגלאי: שלוחה למחנה אליקים ----
{
  const camp = { id: "6875", name: "מחנה אליקים", lat: 32.63166, lng: 35.061324 };
  D.addCity("בדיקה", {
    key: "test", center: { lat: 32.634, lng: 35.067 }, zoom: 14,
    lines: [{ number: "185", operator: "סופרבוס", name: "185", color: "#000", stops: fx.stops, shape: fx.shape, _desc: "13185-2-0" }],
    allStops: fx.stops.concat([camp]),
  });
  const city = D.analyzeCity("בדיקה", { minExcess: 0.05 });
  const issues = city.lines[0].issues || [];
  const spur = issues.find((x) => x.type === "spur");
  ok(!!spur, "גלאי: נמצאה שלוחה");
  ok(spur && spur.apex && spur.apex.id === "6875", `גלאי: קצה השלוחה = ${spur && spur.apex ? spur.apex.name : "—"}`);
  ok(spur && spur.from.id === "6877" && spur.to.id === "6878", `גלאי: בין ${spur ? spur.from.name : "—"} ל-${spur ? spur.to.name : "—"}`);
  ok(!issues.some((x) => x.from && x.from.id === "6874" && x.type !== "spur"), "גלאי: אין עיקוף שגוי מ'מרכז אליקים'");
}

// 5. הכרעה: פרסה עד תחנה שאף קו לא עוצר בה — "ספק" בלי ניווט, "אמיתי" רק כשהניווט מצא דרך קצרה;
//    אישור GPS (כמעט אף נסיעה לא עוברת במקטע) — "אמיתי" בכל סוג; מרחק רשמי שווה ותחנה שלא מוקמה — "ספק"
{
  const c = fs.readFileSync(path.join(root, "components.jsx"), "utf8");
  const src = c.slice(c.indexOf("function entryAxisDisqualified"), c.indexOf("async function runAIVerdict"));
  const V = new Function(src + "; return { fallbackVerdict };")();
  const sp = { kind: "spur", fromName: "א", toName: "ב", apexName: "ג", turnaround: true, apexServed: false, excessKm: 0.54, lineRoadKm: 0.539 };
  ok(V.fallbackVerdict(sp).verdict === "ספק", "הכרעה: פרסה בלי ניווט — ספק");
  ok(V.fallbackVerdict({ ...sp, spurOsrmM: 525, spurVerified: false }).verdict === "ספק", "הכרעה: פרסה שהיא הדרך הקצרה — ספק");
  ok(V.fallbackVerdict({ ...sp, spurOsrmM: 120, spurVerified: true }).verdict === "אמיתי", "הכרעה: פרסה עם דרך קצרה בניווט — אמיתי");
  const gv = V.fallbackVerdict({ ...sp, apexServed: true, gps: { known: 199, drove: 0, days: 14 } });
  ok(gv.verdict === "אמיתי" && /0 מתוך 199/.test(gv.reason), "הכרעה: GPS 0 מתוך 199 — אמיתי");
  ok(V.fallbackVerdict({ ...sp, apexServed: true, gps: { known: 199, drove: 150, days: 14 } }).verdict === "ספק", "הכרעה: GPS שנוסע במקטע לא משנה");
  const det = { kind: "detour", fromName: "א", toName: "ב", refNumber: "5", excessKm: 0.4, ratio: 1.5, lineRoadKm: 1.2, refRoadKm: 0.8, gtfsKm: 0.82, refGtfsKm: 0.81, crowKm: 0.6 };
  ok(V.fallbackVerdict({ ...det, placed: false }).verdict === "ספק", "הכרעה: מרחק רשמי שווה, תחנה לא מוקמה — ספק");
}

// 6. CSV: מרכאות באמצע שדה (יעד "נחלת הר חב"ד") הן טקסט — לא פותחות שדה במרכאות ולא מזיזות את shape_id
for (const f of ["scan-country.js", "gps-scan.js", "kavbug/gtfs-worker.js"]) {
  const c = fs.readFileSync(path.join(root, f), "utf8");
  const parseCSV = new Function(c.slice(c.indexOf("function parseCSV"), c.indexOf("function lineSplitter")) + "; return parseCSV;")();
  const r = parseCSV('11506,272,42552794_131226,קרית מלאכי_נחלת הר חב"ד,0,150899,2');
  ok(r.length === 7 && r[5] === "150899" && parseCSV('1,"a,b",c')[1] === "a,b", `${f}: CSV עם מרכאות באמצע שדה`);
}

if (fails) { console.error(fails + " בדיקות נכשלו"); process.exit(1); }
console.log("snap OK");
