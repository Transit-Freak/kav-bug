// בדיקת יחידה: זמן הנסיעה בבדיקת הניווט (data.js, navTime) והתצוגה (navTimeText ב-components.jsx).
// קיצור שחוסך פחות מ-10% מהזמן בדרך של הקו וגם פחות מ-2 דקות — כמעט לא חוסך זמן, נשאר "ספק".
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const ctx = { window: {}, console, Math, JSON, Map, Set, Array, Object, Number, String, isFinite };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "data.js"), "utf8"), ctx, { filename: "data.js" });
const T = ctx.window.KavBugData.navTime;

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) fails++; };

// הכלל
ok(T.notFaster(600, 600), "קיצור באותו זמן — לא מהיר יותר");
ok(T.notFaster(560, 600), "חוסך 7% — לא מהיר יותר");
ok(T.notFaster(700, 600), "קיצור איטי יותר — לא מהיר יותר");
ok(!T.notFaster(500, 600), "חוסך 17% — מהיר יותר");
ok(!T.notFaster(500, null) && !T.notFaster(null, 600), "בלי אחד הזמנים — אין שינוי");
ok(!T.notFaster(103.5 * 60, 113.1 * 60), "חוסך 8% אבל כמעט 10 דקות (קו 457) — חוסך זמן");
ok(T.notFaster(43.9 * 60, 44.9 * 60), "חוסך דקה אחת מתוך 45 — כמעט לא חוסך זמן");

// נקודות לאורך המקטע: קו ישר של ~5 ק"מ צפונה
const seg = [];
for (let k = 0; k <= 50; k++) seg.push([31.9 + k * 0.0009, 34.9]);
const w = T.lineWaypoints(seg);
ok(w && w.pts.length === 9, `5 ק"מ — 8 קטעים לפחות: ${w && w.pts.length} נקודות`);
ok(w && w.pts.every((x) => x.b === 0), "כיוון הנסיעה בכל נקודה — צפונה");
const u = T.lineTimeUrl("https://osrm.example", seg);
ok(u && /continue_straight=true/.test(u.url) && /radiuses=30;30/.test(u.url) && /bearings=0,30;/.test(u.url), "כתובת הבקשה: כיוונים, רדיוס 30 מ', בלי פרסות");

// אורך הדרך שנמצאה מול אורך ה-shape
const L = w.lengthM;
ok(T.lineSecFrom({ code: "Ok", routes: [{ distance: L * 1.05, duration: 300 }] }, L) === 300, "דרך באורך ה-shape — הזמן נלקח");
ok(T.lineSecFrom({ code: "Ok", routes: [{ distance: L * 1.3, duration: 300 }] }, L) === null, "דרך ארוכה ב-30% — הזמן לא אמין");
ok(T.lineSecFrom({ code: "NoRoute" }, L) === null, "אין דרך — אין זמן");
// העיקוף נפל בין שתי נקודות: OSRM נוסע בקיצור (קו 36: shape 10.14 ק"מ, OSRM 9.04, הקיצור 9.04)
ok(T.lineSecFrom({ code: "Ok", routes: [{ distance: 9040, duration: 486 }] }, 10140, 9040) === null, "הדרך שנמצאה = הקיצור — אין זמן לקו");
ok(T.lineSecFrom({ code: "Ok", routes: [{ distance: 10100, duration: 560 }] }, 10140, 9040) === 560, "הדרך שנמצאה באורך ה-shape — הזמן נלקח");
const legs = (ds) => ({ code: "Ok", routes: [{ distance: ds.reduce((a, d) => a + d[0], 0), duration: ds.reduce((a, d) => a + d[1], 0), legs: ds.map(([distance, duration]) => ({ distance, duration })) }] });
ok(T.lineSecFrom(legs([[1000, 60], [1000, 60], [9000, 600], [1000, 60], [1000, 60]]), 5000) === 300, "קטע אחד שנצמד לרמפה — משלימים לפי שאר הקטעים");
ok(T.lineSecFrom(legs([[1000, 60], [9000, 600], [9000, 600], [1000, 60], [1000, 60]]), 5000) === null, "שני קטעים שגויים (פחות מ-80%) — הזמן לא אמין");
ok(T.lineSecFrom(legs([[1000, 60], [1000, 60], [9000, 600], [500, 30], [1000, 60]]), 5000) === null, "קטע קצר מדי (הקיצור באמצעו) — אין זמן");
ok(T.lineSecFrom(legs([[1000, 60], [1000, 60], [1700, 100], [300, 20], [1000, 60]]), 5000) === null, "אורך כולל תקין, אבל קטע אחד קצר מדי — אין זמן");
ok(T.lineSecFrom(legs([[1000, 60], [1000, 60], [1000, 60], [1000, 60], [1500, 200]]), 5000) === 300, "אורך כולל תקין עם קטע ארוך מדי — הקטע מוחלף");
ok(T.lineWaypoints([[31.9, 34.9], [31.9108, 34.9]]).pts.length === 9, "מקטע של 1.2 ק\"מ — 8 קטעים");
ok(T.lineWaypoints([[31.9, 34.9], [31.9027, 34.9]]).pts.length === 3, "מקטע של 300 מ' — קטעים של 150 מ' לפחות");

// הנימוק והתצוגה
const r = T.slowShortcutReason(3.2, 690, 600);
ok(/קצרה ב-3.2 ק"מ, אבל כמעט לא חוסכת זמן/.test(r) && /כ-10 דק' בדרך של הקו/.test(r) && /כ-12 דק' בקיצור/.test(r), "נימוק: " + r);
const c = fs.readFileSync(path.join(root, "components.jsx"), "utf8");
const navTimeText = new Function(c.slice(c.indexOf("function navTimeText"), c.indexOf("function fmtDir")) + "; return navTimeText;")();
ok(navTimeText({ lineMin: 10, optMin: 11.5 }) === "בדרך של הקו כ-10 דק', בדרך הקצרה כ-12 דק'", "תצוגה: " + navTimeText({ lineMin: 10, optMin: 11.5 }));
ok(navTimeText({ lineMin: 4.25, optMin: 3.5 }) === "בדרך של הקו כ-4.3 דק', בדרך הקצרה כ-3.5 דק'", "תצוגה מתחת ל-10 דק'");
ok(navTimeText({ optMin: 3 }) === "", "בלי זמן לדרך של הקו — לא מוצג");

if (fails) { console.error(fails + " בדיקות נכשלו"); process.exit(1); }
console.log("nav-time OK");
