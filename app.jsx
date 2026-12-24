/* קו באג — אפליקציה ראשית + מפה (Leaflet) */

const RED = "#d8392f";
const DETOUR = "#ef8a17"; // כתום — אזור הסטייה
const ROUTE = "#2563eb";  // כחול — מסלול הקו הנבדק (הקו עם התקלה, תואם ל-legend)
const ALT = "#1f9d57";    // ירוק — מסלול קו-הייחוס (הקו שמולו משווים)

// מסיט פוליגון ~meters מ' *ימינה לכיוון-הנסיעה*. כך קטעי הלוך-חזור על אותו כביש
// נפרדים לשני קווים (כל כיוון בנתיב שלו) — כמו במפות-תחבורה, וכמו שאוטובוס נוסע
// בצד ימין. קו חד-כיווני פשוט יושב מעט ימינה (בתוך הנתיב), כמעט בלי שינוי.
function offsetRight(poly, meters) {
  if (!poly || poly.length < 2) return poly;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const lat = poly[i][0], lng = poly[i][1];
    const mLat = 111320, mLng = 111320 * Math.cos(lat * Math.PI / 180);
    const p = poly[Math.max(0, i - 1)], n = poly[Math.min(poly.length - 1, i + 1)];
    let dx = (n[1] - p[1]) * mLng, dy = (n[0] - p[0]) * mLat;
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    // ימינה לכיוון הנסיעה = סיבוב וקטור-הכיוון ב--90° → (dy, -dx)
    out.push([lat + (-dx * meters) / mLat, lng + (dy * meters) / mLng]);
  }
  return out;
}

// סוגי מפה (רקע). בסיסי = נקי ואפור (הקווים בולטים); מפורט = OSM עם שמות בעברית בכל הזומים.
// שניהם מאריחי OpenStreetMap: "בסיסי" הוא אותם אריחים בגוני אפור דרך CSS (.tiles-clean ב-styles.css).
// עד 17.09.2026 "בסיסי" הגיע מ-CARTO, שדורשים מפתח מסוף אוגוסט 2026 והחזירו אריחי "API KEY REQUIRED"
// (דיווח של רם אגמון).
const BASEMAPS = {
  clean: {
    label: "בסיסי",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    opts: { maxZoom: 19, className: "tiles-clean", attribution: "© OpenStreetMap" },
  },
  detailed: {
    label: "מפורט",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    opts: { maxZoom: 19, attribution: "© OpenStreetMap" },
  },
};

// מצמיד נקודה (תחנה) לאינדקס הקרוב ביותר על מסלול ה-shape
function nearestShapeIdx(shape, lat, lng, from) {
  let best = from || 0, bestD = Infinity;
  for (let i = best; i < shape.length; i++) {
    const dy = shape[i][0] - lat, dx = shape[i][1] - lng;
    const d = dy * dy + dx * dx;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function polyMid(poly) {
  if (!poly || !poly.length) return null;
  return poly[Math.floor(poly.length / 2)];
}

// מרחק (ק"מ) בין שתי נקודות [lat,lng]
function hav2(a, b) {
  const R = 6371, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1]);
  const la1 = toRad(a[0]), la2 = toRad(b[0]);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
// מרחק נקודה מהפוליגון (מינימום מול הקודקודים)
function distToPoly(pt, poly) {
  let m = Infinity;
  for (const q of poly) { const d = hav2(pt, q); if (d < m) m = d; }
  return m;
}
// כיוון נסיעה (מעלות, מצפן) בין שתי נקודות [lat,lng]
function bearingDeg(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const φ1 = toRad(a[0]), φ2 = toRad(b[0]), Δλ = toRad(b[1] - a[1]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
// מתאר את התמרון של מקטע מסלול במילים: ימינה/שמאלה + מטרים.
// מחזיר משפט קצר כמו "פונה ימינה ~40מ' ואז שמאלה חזרה", או "" אם אין תמרון ברור.
function describeManeuver(poly) {
  if (!poly || poly.length < 3) return "";
  // מקטעים עם כיוון ואורך, מדלגים על קטעים זעירים (רעש)
  const segs = [];
  for (let i = 1; i < poly.length; i++) {
    const d = hav2(poly[i - 1], poly[i]) * 1000; // מטרים
    if (d < 4) continue;
    segs.push({ b: bearingDeg(poly[i - 1], poly[i]), d });
  }
  if (segs.length < 2) return "";
  // זיהוי פניות חדות (>35°) + המרחק שנוסע לפני כל פנייה
  const turns = [];
  let run = segs[0].d;
  for (let i = 1; i < segs.length; i++) {
    const delta = ((segs[i].b - segs[i - 1].b + 540) % 360) - 180;
    if (Math.abs(delta) > 35) {
      turns.push({ dir: delta > 0 ? "ימינה" : "שמאלה", before: Math.round(run) });
      run = 0;
    }
    run += segs[i].d;
  }
  if (!turns.length) return "";
  const m = (x) => `${Math.max(10, Math.round(x / 5) * 5)} מ'`;
  if (turns.length === 1) {
    return `הקו פונה ${turns[0].dir} במקום להמשיך ישר`;
  }
  if (turns.length === 2) {
    return `הקו פונה ${turns[0].dir}, נוסע ~${m(turns[1].before)}, ואז ${turns[1].dir} חזרה`;
  }
  return `הקו עושה ${turns.length} פניות חדות במקום לעבור ישר`;
}
// מאתר "לולאה" (כיכר) בתוך פוליגון: נקודה שחוזרת קרוב (≤thr ק"מ) לנקודה קודמת
// אחרי קשת באורך ≥minArc. מחזיר את טווח הלולאה ההדוק ביותר, או null.
function findLoop(poly, thr, minArc) {
  if (!poly || poly.length < 4) return null;
  const cum = [0];
  for (let k = 1; k < poly.length; k++) cum[k] = cum[k - 1] + hav2(poly[k - 1], poly[k]);
  let best = null;
  for (let i = 0; i < poly.length; i++) {
    for (let j = i + 2; j < poly.length; j++) {
      if (cum[j] - cum[i] < minArc) continue;
      if (hav2(poly[i], poly[j]) <= thr) {
        const arc = cum[j] - cum[i];
        if (!best || arc < best.arc) best = { i, j, arc };
      }
    }
  }
  return best;
}

// בורר את החלק(ים) ה*מיותר* בתוך מקטע-עיקוף — לא את כל המקטע מתחנה לתחנה.
// שני מסמנים (איחוד): (1) בליטה צידית — נקודה רחוקה מקו-הייחוס (>35 מ');
// (2) חטיבת-סטייה שלמה — מהנקודה שבה ההתקדמות *לאורך הירוק* עוזבת את חזית-
// ההתקדמות ועד שהיא חוזרת אליה: כל ההלוך-חזור/לולאה מסומנים ברצף, כולל
// נקודת-הפנייה והכיסוי-החוזר (ולא רק הנקודות שכבר צברו נסיגה >50 מ').
// חטיבה נספרת רק אם היא אמיתית — נסיגה >50 מ' או בליטה >35 מ' בתוכה; לכן
// כשגם הירוק עושה את אותה "עקיפה" (קו 36 בבאר שבע) אין נסיגה ואין סימון.
// קצוות הרצף נחתכים בנקודת-החצייה המשוערת של סף ה-35 מ' (אינטרפולציה על
// קו דליל) — כך הכתום לא נמתח מאות מטרים על דרך תקינה (קו 46 טירת הכרמל).
// בלי קו-ייחוס נופלים לנסיגה לפי ציר A→B (גיבוי).
// מחזיר מערך פוליגונים, או null כשאין חלק מובהק (אז הקורא מצייר את כל המקטע).
function wastefulRuns(detourPoly, refG, from, to) {
  if (!detourPoly || detourPoly.length < 2) return null;
  const havM = (a, b) => hav2(a, b) * 1000;
  const n = detourPoly.length;
  const mask = new Array(n).fill(false);
  let perpArr = null;
  if (refG && refG.length > 1) {
    const refCum = [0];
    for (let k = 1; k < refG.length; k++) refCum[k] = refCum[k - 1] + havM(refG[k - 1], refG[k]);
    const proj = (p) => {
      const kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 110570;
      const PX = p[1] * kx, PY = p[0] * ky; let min = Infinity, arc = 0;
      for (let j = 1; j < refG.length; j++) {
        const ax = refG[j - 1][1] * kx, ay = refG[j - 1][0] * ky, bx = refG[j][1] * kx, by = refG[j][0] * ky;
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
        let t = ((PX - ax) * dx + (PY - ay) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(PX - (ax + t * dx), PY - (ay + t * dy));
        if (d < min) { min = d; arc = refCum[j - 1] + t * Math.sqrt(L2); }
      }
      return { perp: min, arc };
    };
    const perp = new Array(n), arc = new Array(n); perpArr = perp;
    for (let i = 0; i < n; i++) { const pr = proj(detourPoly[i]); perp[i] = pr.perp; arc[i] = pr.arc; }
    // (1) בליטה צידית — כמו היום
    for (let i = 0; i < n; i++) if (perp[i] > 35) mask[i] = true;
    // (2) חטיבת-סטייה: מרגע שההתקדמות לאורך הירוק יורדת מתחת לחזית (eps=15)
    //     ועד שהיא חוזרת אליה — הכל מסומן, כולל נקודת-הפנייה והכיסוי-החוזר.
    //     חטיבה נספרת רק אם היא אמיתית: נסיגה >50 מ' או בליטה >35 מ' בתוכה.
    const EPS = 15, DEPTH = 50;
    let frontier = -Infinity, frontierIdx = 0, i = 0;
    while (i < n) {
      if (arc[i] >= frontier) { frontier = arc[i]; frontierIdx = i; i++; continue; }
      if (arc[i] >= frontier - EPS) { i++; continue; }
      // נפתחה חטיבה: start = הנקודה שקבעה את החזית; end = חזרה אל (כמעט) החזית
      let j = i, minArc = arc[i], maxPerp = perp[i];
      while (j + 1 < n && arc[j + 1] < frontier - EPS) { j++; if (arc[j] < minArc) minArc = arc[j]; if (perp[j] > maxPerp) maxPerp = perp[j]; }
      const end = Math.min(n - 1, j + 1); // הנקודה שחזרה אל החזית (או סוף הקו)
      if (frontier - minArc > DEPTH || maxPerp > 35)
        for (let k = frontierIdx; k <= end; k++) mask[k] = true;
      i = j + 1;
    }
  } else if (from && to && n >= 4) {
    const A = [from.lat, from.lng], B = [to.lat, to.lng];
    const ux = B[0] - A[0], uy = (B[1] - A[1]) * Math.cos(A[0] * Math.PI / 180);
    const uu = ux * ux + uy * uy || 1e-12;
    const tOf = (p) => { const px = p[0] - A[0], py = (p[1] - A[1]) * Math.cos(A[0] * Math.PI / 180); return (px * ux + py * uy) / uu; };
    const eps = 0.03;
    let frontier = -Infinity;
    for (let i = 0; i < n; i++) { const t = tOf(detourPoly[i]); if (t > frontier) frontier = t; else if (t < frontier - eps) mask[i] = true; }
  }
  // הרחבת-בליטה דו-ספית (קו 567): רצף שזוהה בסף החזק (>35 מ') מורחב על
  // נקודות שכנות כל עוד הקו עדיין ≥20 מ' מהירוק — רחוב מקביל שנפתח ונסגר
  // בהדרגה (זרועות פרסה ב-28–34 מ') נצבע במלואו. ההרחבה נקודתית בלבד:
  // קפיצה דלילה עדיין נחתכת בחציית ה-35 (קו 46 נשאר קצר).
  if (perpArr) {
    const m2 = mask.slice();
    for (let i = 0; i < n; i++) {
      if (!mask[i]) continue;
      for (let j = i - 1; j >= 0 && !mask[j] && perpArr[j] >= 20; j--) m2[j] = true;
      for (let j = i + 1; j < n && !mask[j] && perpArr[j] >= 20; j++) m2[j] = true;
    }
    for (let i = 0; i < n; i++) mask[i] = m2[i];
  }

  // חילוץ רצפים + קיצוץ-קצה מדויק: במקום "נקודה אחת לכל צד" (שעל קו דליל
  // מותחת את הכתום מאות מטרים), הקצה מוארך אל נקודת-החצייה המשוערת של סף
  // ה-35 מ' לאורך הקפיצה אל הנקודה השכנה (אינטרפולציה לינארית של perp),
  // ולפחות 25 מ' לחיבור חלק. כשאין perp (אין ייחוס) — 25 מ' בלבד.
  const EXT = 25;
  const runs = [];
  let i2 = 0;
  while (i2 < n) {
    if (!mask[i2]) { i2++; continue; }
    let j = i2; while (j + 1 < n && mask[j + 1]) j++;
    const last = runs[runs.length - 1];
    if (last && i2 <= last[1] + 1) last[1] = Math.max(last[1], j);
    else runs.push([i2, j]);
    i2 = j + 1;
  }
  if (!runs.length) {
    const loop = findLoop(detourPoly, 0.045, 0.08);
    return loop ? [detourPoly.slice(loop.i, loop.j + 1)] : null;
  }
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // נקודת-חיתוך אמיתית עם קו-הייחוס (הצעת המשתמש): במקום קצה שרירותי,
  // מחשבים איפה הקטע edge→שכן חוצה בפועל את הירוק ומייצרים שם קואורדינטה
  // משלנו — הכתום נגמר בדיוק במפגש הכבישים. מוגבל ל-60 מ' מהקצה: חיתוך
  // רחוק (קפיצה דלילה של מאות מטרים, קו 46) לא נלקח — שם עדיף קצה שמרני.
  const refCross = (a, b) => {
    if (!refG || refG.length < 2) return null;
    const kx = 111320 * Math.cos(a[0] * Math.PI / 180), ky = 110570;
    const ax = a[1] * kx, ay = a[0] * ky, bx = b[1] * kx, by = b[0] * ky;
    const dx = bx - ax, dy = by - ay;
    let best = null;
    for (let j = 1; j < refG.length; j++) {
      const cx = refG[j - 1][1] * kx, cy = refG[j - 1][0] * ky;
      const ex = refG[j][1] * kx, ey = refG[j][0] * ky;
      const fx = ex - cx, fy = ey - cy;
      const den = dx * fy - dy * fx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * fy - (cy - ay) * fx) / den;
      const u = ((cx - ax) * dy - (cy - ay) * dx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const dist = t * Math.hypot(dx, dy);
      if (dist <= 60 && (!best || dist < best.dist)) best = { t, dist };
    }
    return best;
  };
  const extLen = (edge, nb, gap) => {
    let e = Math.min(EXT, gap);
    if (perpArr && perpArr[edge] > 35 && perpArr[nb] < perpArr[edge])
      e = Math.max(e, gap * Math.min(1, (perpArr[edge] - 35) / (perpArr[edge] - perpArr[nb])));
    return e;
  };
  return runs.map(([a, b]) => {
    const pts = detourPoly.slice(a, b + 1);
    if (a > 0) {
      const x = refCross(detourPoly[a], detourPoly[a - 1]);
      if (x) pts.unshift(lerp(detourPoly[a], detourPoly[a - 1], x.t));
      else { const g = havM(detourPoly[a - 1], detourPoly[a]), e = extLen(a, a - 1, g);
        pts.unshift(e >= g ? detourPoly[a - 1] : lerp(detourPoly[a], detourPoly[a - 1], e / g)); }
    }
    if (b < n - 1) {
      const x = refCross(detourPoly[b], detourPoly[b + 1]);
      if (x) pts.push(lerp(detourPoly[b], detourPoly[b + 1], x.t));
      else { const g = havM(detourPoly[b], detourPoly[b + 1]), e = extLen(b, b + 1, g);
        pts.push(e >= g ? detourPoly[b + 1] : lerp(detourPoly[b], detourPoly[b + 1], e / g)); }
    }
    return pts;
  });
}

// גוזם את הקידומת והסיומת המשותפות בין polyA ל-polyB, ומחזיר את הרצף הרציף
// של polyA שבו הוא נפרד (>tol ק"מ) מ-polyB — מנקודה ראשונה שנפרדת עד אחרונה.
// מחזיר null אם המסלולים חופפים לכל אורכם (אין היפרדות אמיתית).
function trimCommonEnds(polyA, polyB, tol) {
  if (!polyA || polyA.length < 2 || !polyB || polyB.length < 2) return null;
  let first = -1, last = -1;
  for (let i = 0; i < polyA.length; i++) {
    if (distToPoly(polyA[i], polyB) > tol) { if (first < 0) first = i; last = i; }
  }
  if (first < 0) return null; // הכל חופף
  const lo = Math.max(0, first - 1), hi = Math.min(polyA.length - 1, last + 1);
  if (hi - lo < 1) return null;
  return polyA.slice(lo, hi + 1);
}

function divergentRuns(polyA, polyB, tol) {
  if (!polyA || polyA.length < 2 || !polyB || polyB.length < 2) return [];
  const far = polyA.map((p) => distToPoly(p, polyB) > tol);
  // איחוד פערים קטנים (עד 2 נקודות קרובות בתוך רצף רחוק)
  const runs = [];
  let i = 0;
  while (i < far.length) {
    if (!far[i]) { i++; continue; }
    let j = i;
    let gap = 0;
    let last = i;
    for (let k = i; k < far.length; k++) {
      if (far[k]) { last = k; gap = 0; }
      else { gap++; if (gap > 2) break; }
    }
    j = last;
    runs.push([Math.max(0, i - 1), Math.min(polyA.length - 1, j + 1)]);
    i = j + 1;
  }
  // סינון רצפים זעירים (רעש): פחות מ-30 מ' אורך
  const out = [];
  for (const [lo, hi] of runs) {
    const slice = polyA.slice(lo, hi + 1);
    let len = 0;
    for (let k = 1; k < slice.length; k++) len += hav2(slice[k - 1], slice[k]);
    if (len >= 0.03) out.push(slice);
  }
  return out;
}

// פאנל-צד לעיקוף שנבחר מ"כל הארץ": מציג את פרטי הקו/המקטע/ההכרעה במקום מסך
// "בחרו עיר" (שמדבר על סריקה/העלאת-קובץ ובלבל). fmt/הצבעים מגיעים כגלובלים
// מ-components.jsx (שנטען לפני app.jsx).
function CountryIssuePanel({ issue, onBack, onClose }) {
  const [reportOpen, setReportOpen] = React.useState(false);
  const isNav = !!(issue._nav || issue.type === "ניווט");
  const isGps = issue.type === "gps";
  const busKm = issue.optKm != null ? issue.optKm + (issue.excessKm || 0) : null;
  const dv = dispVerdict(issue);   // גלובלי מ-components.jsx
  const vc = dv === "חשד לקידוד מיותר" ? "real" : dv === "כנראה עבודות תשתית" || dv === "דילוג על תחנות" ? "doubt" : dv === "אמיתי" ? "real" : dv === "רעש" ? "noise"
    : dv === "ספק" ? "doubt" : dv === "כיסוי לגיטימי" ? "cover" : dv === MAP_DOUBT ? "mapdbt" : dv === EDGE_CAT ? "edge" : "incomp";
  return (
    <aside className="panel">
      <div className="ci-panel">
        <div className="ci-top">
          <button className="ci-back" onClick={onBack} title="חזרה לרשימת כל הארץ">← כל הארץ</button>
          <button className="report-flag" title="דיווח על הקו הזה" onClick={() => setReportOpen(true)}>🚩</button>
          <button className="ci-x" onClick={onClose} title="סגירה">✕</button>
        </div>
        <div className="ci-head">
          <span className="ci-line">קו {issue.line}</span>
          {issue.rd ? <span className="ci-op" title="מק״ט — מספר הרישוי של הקו במשרד התחבורה">מק״ט {String(issue.rd).split("-")[0].replace(/^0+/, "")}</span> : null}
          {issue.operator ? <span className="ci-op">{issue.operator}</span> : null}
        </div>
        {issue.rd ? (
          <div className="ci-dir">
            {fmtRd(issue.rd)}
            {" · "}
            <a href={"https://transit-freak.github.io/kav-bochan/line-history/#" + encodeURIComponent(issue.rd)}
              target="_blank" rel="noopener"
              title="היסטוריית השינויים המלאה של הווריאנט הזה באתר הקו בזמן (נפתח בכרטיסייה חדשה)">🕰️ הקו בזמן</a>
          </div>
        ) : null}
        <div className="ci-seg">{issue.from} → {issue.to}{issue.city ? <span className="ci-city" title="העיר של המקטע השגוי"> · 📍 {issue.city}</span> : null}</div>
        {issue.dir ? <div className="ci-dir" title="כיוון הנסיעה של הקו שבו נמצא המקטע">🧭 {fmtDir(issue.dir)}</div> : null}
        <div className="ci-badges">
          <span className={"vd vd-" + vc} title={dv === MAP_DOUBT ? mapDoubtTitle(issue) : ""}>{dv === MAP_DOUBT ? "🗺️ " : ""}{dv}</span>
          {issue.ref ? <span className="ci-ref">מול קו {issue.ref}</span> : null}
          {isNav ? <span className="ci-ref">מול ניווט ברכב</span> : null}
          {isGps ? <span className="ci-ref">לפי GPS בפועל · {Math.round((issue.share || 0) * 100)}% מ-{issue.ridesChecked} נסיעות</span> : null}
          {dv === MAP_DOUBT && (
            <div className="modal-hint" style={{ margin: "6px 0 0" }}>
              קו ההשוואה קצר יותר על הנייר, אבל לפי הניווט המסלול כמעט מיטבי — כנראה הבדל
              שרטוט בין הקווים או אי-דיוק ברשת המפה, לא עיקוף אמיתי בשטח.
            </div>
          )}
        </div>
        {isNav && busKm != null ? (
          <p className="ci-reason"><b>האוטובוס {fmt(busKm)} ק"מ · הדרך הקצרה ברכב {fmt(issue.optKm)} ק"מ</b></p>
        ) : null}
        {navTimeText(issue) ? <p className="ci-reason">{navTimeText(issue)}</p> : null}
        <div className="ci-metrics">
          <div className="ci-m"><b>{fmt(issue.excessKm)}</b><span>ק"מ מיותרים</span></div>
          {issue.wasteDayKm != null
            ? <div className="ci-m"><b>{Number(issue.wasteDayKm).toLocaleString("he-IL")}</b><span>ק"מ מבוזבזים ביום עמוס</span></div>
            : null}
        </div>
        {issue.reason ? <p className="ci-reason">{issue.reason}</p> : null}
        {issue.edge ? <p className="ci-reason">מקטע ראשון או אחרון בנסיעה, או ליד מסוף — עדיפות נמוכה. ההכרעה במקטע עצמו: {issue.verdict}.</p> : null}
        {isGps && GPS_EVIDENCE[issue.evidence] ? <p className="ci-reason">{GPS_EVIDENCE[issue.evidence]}</p> : null}
        {isGps ? (
          <p className="ci-hint">המקטע מסומן על המפה: <b style={{ color: "#ef8a17" }}>כתום</b> = המסלול המתוכנן שכמעט לא נוסעים בו · <b style={{ color: "#1f9d57" }}>ירוק</b> = נקודות ה-GPS של האוטובוסים (פעם בדקה; הקו המקווקו מחבר אותן בקו ישר ואינו הכביש), ורציף — הדרך בכביש דרך הנקודות · <b style={{ color: "#2563eb" }}>כחול</b> = מסלול הקו.{issue.since ? " נצפה מ-" + new Date(issue.since).toLocaleDateString("he-IL") + "." : ""}</p>
        ) : isNav ? (
          <p className="ci-hint">המקטע מסומן על המפה: <b style={{ color: "#ef8a17" }}>כתום</b> = מסלול האוטובוס בין שתי התחנות · <b style={{ color: "#1f9d57" }}>ירוק מקווקו</b> = הדרך הקצרה ברכב.</p>
        ) : <p className="ci-hint">המקטע מסומן על המפה: <b style={{ color: "#ef8a17" }}>כתום</b> = החלק המיותר · <b style={{ color: "#1f9d57" }}>ירוק</b> = מסלול-ההשוואה · <b style={{ color: "#2563eb" }}>כחול</b> = מסלול הקו.</p>}
      </div>
      {reportOpen && <IssueReportModal issue={issue} onClose={() => setReportOpen(false)} />}
    </aside>
  );
}

function KavBug() {
  const D = window.KavBugData;
  const [query, setQuery] = React.useState("");
  const [cityName, setCityName] = React.useState(""); // ריק = פותחים על הדוח הארצי
  const [activeIdx, setActiveIdx] = React.useState(null);
  const [panelWidth, setPanelWidth] = React.useState(396);
  const draggingRef = React.useRef(false);
  const [showLabels, setShowLabels] = React.useState(false);
  const [basemap, setBasemap] = React.useState("clean");
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [infoOpen, setInfoOpen] = React.useState(false);
  const [countryCity, setCountryCity] = React.useState(null); // סינון-עיר לדוח הארצי (מחיפוש ה-TopBar)
  const [countryIssue, setCountryIssue] = React.useState(null); // העיקוף שנבחר מ"כל הארץ" (לפאנל הצדדי)

  // מצב "דווח על תקלה"
  const [reportMode, setReportMode] = React.useState(false);
  const [reportLineNum, setReportLineNum] = React.useState("");
  const [reportVariant, setReportVariant] = React.useState(0);
  const [markFrom, setMarkFrom] = React.useState(null);
  const [markTo, setMarkTo] = React.useState(null);
  const [reportText, setReportText] = React.useState("");
  const [reportAnalysis, setReportAnalysis] = React.useState({ status: "idle" });
  const [job, setJob] = React.useState(null);
  const [dataVersion, setDataVersion] = React.useState(0);
  const workerRef = React.useRef(null);
  const cancelledRef = React.useRef(false);
  const minExcess = 0.05;

  // ביטול עיבוד פעיל (לחיצה על ✕ בזמן טעינה): עוצר את ה-worker, מסמן שבוטל כדי
  // ששלב-הסיום (גם אחרי בדיקת-התקלות) לא ירוץ, ומחזיר את החלון למצב התחלתי.
  const cancelJob = () => {
    cancelledRef.current = true;
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setJob(null);
  };

  const processFile = async (file, bbox, name) => {
    cancelledRef.current = false;
    setJob({ status: "running", pct: 0, phase: "קורא את הקובץ" });
    if (workerRef.current) workerRef.current.terminate();
    const worker = new Worker("kavbug/gtfs-worker.js");
    workerRef.current = worker;
    worker.onmessage = (e) => {
      if (cancelledRef.current) return;           // בוטל ע"י המשתמש — מתעלמים מהודעות
      const m = e.data;
      if (m.type === "progress") {
        setJob((j) => ({ ...j, status: "running", pct: m.pct, phase: m.phase }));
      } else if (m.type === "done") {
        D.addCity(m.cityName, m.city);
        worker.terminate();
        // שלב אחרון בהעלאה: ניתוח האתר + בדיקת AI לכל תקלה, עם התקדמות בסרגל.
        const runKey = m.cityName + "#" + "upload";
        const analyzed = D.analyzeCity(m.cityName, { minExcess });
        const flaggedN = analyzed.lines.filter((l) => l.redundantCount > 0 && l.worst && l.worst.diag).length;
        const finish = () => {
          if (cancelledRef.current) return;         // בוטל בזמן בדיקת-התקלות — לא לסיים
          reviewedKeyRef.current = m.cityName + "#" + (dataVersion + 1);
          setJob({ status: "done" });
          setUploadOpen(false);
          setActiveIdx(null);
          setCityName(m.cityName);
          setDataVersion((v) => v + 1);
        };
        if (flaggedN > 0) {
          const aiOn = !!(window.aiAvailable && window.aiAvailable());
          const ph = (n) => (aiOn ? "בדיקת AI לתקלות" : "בדיקת תקלות") + " (" + n + "/" + flaggedN + ")";
          setJob({ status: "running", pct: 0, phase: ph(0) });
          runAIReview(analyzed, runKey, (done, total) => {
            setJob({ status: "running", pct: total ? done / total : 1, phase: ph(done) });
          }).then(finish);
        } else {
          finish();
        }
      } else if (m.type === "error") {
        setJob({ status: "error", message: m.message });
        worker.terminate();
      }
    };
    worker.onerror = (err) => setJob({ status: "error", message: "שגיאת עיבוד: " + err.message });
    const buffer = await file.arrayBuffer();
    worker.postMessage({ buffer, bbox, cityName: name, minStops: 3 }, [buffer]);
  };

  const city = React.useMemo(
    () => (cityName ? D.analyzeCity(cityName, { minExcess }) : null),
    [cityName, dataVersion, minExcess]
  );

  // ---- בדיקה-לבדיקה אוטומטית ע"י AI ----
  // אחרי שהאתר מסיים לזהות תקלות, ה-AI עובר על כל אחת (במקביל מוגבל), משווה את
  // הקואורדינטות מול כמה קווים, ומכריע אמיתי / רעש / כיסוי. תוצאות נשמרות לפי
  // מפתח קו, ומשמשות לסינון הרשימה (רעש/כיסוי מועברים לקטע מסונן).
  const [aiReview, setAiReview] = React.useState({ verdicts: {}, total: 0, done: 0, active: false });
  const reviewedKeyRef = React.useRef(null);
  const reviewCancelRef = React.useRef(null);

  // סקירת AI על כל התקלות של עיר נתונה. onProgress(done,total) לעדכון סרגל.
  // מחזיר Promise שמסתיים כשכל הבדיקות הסתיימו, עם מפת ההכרעות.
  const runAIReview = React.useCallback((cityObj, runKey, onProgress) => {
    const keyOf = (l) => l.number + "|" + l.name;
    const flagged = cityObj.lines.filter((l) => l.redundantCount > 0 && l.worst && l.worst.diag);
    if (reviewCancelRef.current) reviewCancelRef.current.cancelled = true;
    const token = { cancelled: false };
    reviewCancelRef.current = token;
    // תמיד מחשבים הכרעות — גם בלי AI: runAIVerdict נופל ל-fallbackVerdict
    // הדטרמיניסטי. בלי זה, באתר ללא proxy אין verdicts → סינון "לא ניתן להשוואה"
    // לא פועל וקווים שהמנוע פסל (כיוון מנוגד וכו') מוצגים בטעות כתקלות.
    if (!flagged.length) {
      setAiReview({ verdicts: {}, total: 0, done: 0, active: false });
      return Promise.resolve({});
    }
    const verdicts = {};
    flagged.forEach((l) => { verdicts[keyOf(l)] = { status: "loading" }; });
    setAiReview({ verdicts: { ...verdicts }, total: flagged.length, done: 0, active: true });
    if (onProgress) onProgress(0, flagged.length);
    let done = 0, idx = 0;
    const LIMIT = 4;
    const worker = async () => {
      while (idx < flagged.length && !token.cancelled) {
        const l = flagged[idx++];
        try {
          const v = await window.runAIVerdict(l.worst.diag);
          verdicts[keyOf(l)] = { status: "done", verdict: v.verdict, reason: v.reason, source: v.fallback ? "quick" : "ai" };
        } catch (_e) {
          verdicts[keyOf(l)] = { status: "error", msg: "שגיאה" };
        }
        done++;
        if (!token.cancelled) {
          setAiReview({ verdicts: { ...verdicts }, total: flagged.length, done, active: done < flagged.length });
          if (onProgress) onProgress(done, flagged.length);
        }
      }
    };
    return Promise.all(Array.from({ length: Math.min(LIMIT, flagged.length) }, worker)).then(() => verdicts);
  }, []);

  // עיר שנבחרה (פריסט / בחירה) — סקירה אוטומטית אם לא נסרקה כבר במסגרת ההעלאה.
  React.useEffect(() => {
    if (!city) { setAiReview({ verdicts: {}, total: 0, done: 0, active: false }); return; }
    const runKey = cityName + "#" + dataVersion;
    if (reviewedKeyRef.current === runKey) return; // כבר נסקר (למשל בסיום ההעלאה)
    reviewedKeyRef.current = runKey;
    runAIReview(city, runKey);
  }, [city, cityName, dataVersion, runAIReview]);

  const mapRef = React.useRef(null);
  const layerRef = React.useRef(null);
  const countryLayerRef = React.useRef(null);
  const tileRef = React.useRef(null);
  const mapEl = React.useRef(null);

  // אתחול מפה
  React.useEffect(() => {
    const map = L.map(mapEl.current, {
      zoomControl: false, attributionControl: true, preferCanvas: true,
    }).fitBounds([[29.5, 34.27], [33.3, 35.9]]);   // ישראל כולה עד שבוחרים ממצא או עיר
    map.attributionControl.setPrefix(false);   // רק "© OpenStreetMap" — תנאי השימוש של אריחי OSM דורשים קרדיט
    L.control.zoom({ position: "bottomleft" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    countryLayerRef.current = L.layerGroup().addTo(map); // שכבה נפרדת לבחירה מ"כל הארץ"
    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 60);
    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      map.remove();
    };
  }, []);

  // החלפת סוג מפה (רקע) — בסיסי / מפורט
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) map.removeLayer(tileRef.current);
    const b = BASEMAPS[basemap] || BASEMAPS.clean;
    tileRef.current = L.tileLayer(b.url, b.opts);
    tileRef.current.addTo(map);
    if (tileRef.current.setZIndex) tileRef.current.setZIndex(0);
  }, [basemap]);

  // בחירת עיקוף מהדוח הארצי ("כל הארץ") — מצייר את המקטע (כתום) ואת קו-ההשוואה
  // (ירוק) על המפה בשכבה נפרדת, ממקד אליהם, וסוגר את החלון. עובד גם בלי עיר טעונה.
  const showCountryIssue = (issue) => {
    const map = mapRef.current, grp = countryLayerRef.current;
    if (!map || !grp || !issue) return;
    setBasemap("detailed"); // מפה מפורטת (OSM) — שהכבישים יוצגו מתחת לקווים, לא "ירחפו"
    grp.clearLayers();
    if (layerRef.current) layerRef.current.clearLayers(); // לנקות ציור-עיר אם קיים
    // הסטה ימינה (~5 מ') כדי שקטעי הלוך-חזור על אותו כביש יוצגו כשני קווים נפרדים.
    const isNav = !!(issue._nav || issue.type === "ניווט"); // מול ניווט ברכב, לא מול קו אחר
    // לפי GPS בפועל: המקטע המתוכנן שלא נוסעים בו (כתום, כולו) מול הדרך בפועל (ירוק, רציף)
    if (issue.type === "gps") {
      const ctx = issue.lineShape && issue.lineShape.length > 1 ? offsetRight(issue.lineShape, 5) : null;
      if (ctx) {
        L.polyline(ctx, { color: ROUTE, weight: 13, opacity: 0.3, lineCap: "round", lineJoin: "round" }).addTo(grp);
        L.polyline(ctx, { color: ROUTE, weight: 5, opacity: 0.85, lineCap: "round", lineJoin: "round" })
          .addTo(grp).bindTooltip(`קו ${issue.line}${issue.operator ? " · " + issue.operator : ""}`, { className: "seg-tip", sticky: true });
      }
      const gseg = issue.seg && issue.seg.length > 1 ? issue.seg : null;
      if (gseg) {
        L.polyline(offsetRight(gseg, 5), { color: DETOUR, weight: 9, opacity: 1, lineCap: "round", lineJoin: "round" })
          .addTo(grp).bindTooltip(`מתוכנן ולא נוסעים בו · ${fmt(issue.segKm)} ק"מ · ${Math.round((issue.share || 0) * 100)}% מהנסיעות`, { className: "seg-tip", sticky: true });
        [[gseg[0], issue.from], [gseg[gseg.length - 1], issue.to]].forEach(([pnt, nm]) => {
          if (!pnt || !nm) return;
          L.circleMarker(pnt, { radius: 5.5, color: "#0f172a", fillColor: "#fff", fillOpacity: 1, weight: 2.5 }).addTo(grp);
          L.marker(pnt, { interactive: false, keyboard: false,
            icon: L.divIcon({ className: "stop-pin", iconSize: [0, 0], iconAnchor: [0, 0], html: `<div class="stop-name fault-stop">${nm}</div>` }) }).addTo(grp);
        });
      }
      // נקודות ה-GPS (פעם בדקה) — קו מקווקו בין הנקודות, לא כביש. הדרך לפי הכביש (ניווט דרך
      // הנקודות), אם חושבה — קו רציף.
      if (issue.gpsRoad && issue.gpsRoad.length > 1) {
        L.polyline(issue.gpsRoad, { color: ALT, weight: 6, opacity: 0.95, lineCap: "round", lineJoin: "round" })
          .addTo(grp).bindTooltip(`הדרך בפועל לפי הכביש שעובר בנקודות ה-GPS · ${fmt(issue.gpsKm)} ק"מ`, { className: "seg-tip", sticky: true });
      }
      if (issue.gpsRoute && issue.gpsRoute.length > 1) {
        L.polyline(issue.gpsRoute, { color: ALT, weight: 3, opacity: 0.9, dashArray: "4 8" })
          .addTo(grp).bindTooltip("נקודות GPS (פעם בדקה, מחוברות בקו ישר — לא הכביש עצמו)", { className: "seg-tip", sticky: true });
        issue.gpsRoute.slice(1, -1).forEach((p) => L.circleMarker(p, { radius: 3.5, color: ALT, fillColor: "#fff", fillOpacity: 1, weight: 2 }).addTo(grp));
      }
      const gfit = (gseg || []).concat(issue.gpsRoute || []);
      if (gfit.length) map.fitBounds(L.latLngBounds(gfit), { padding: [60, 60], maxZoom: 16 });
      else if (issue.lat != null) map.setView([issue.lat, issue.lng], 15);
      setTimeout(() => map.invalidateSize(), 80);
      return;
    }
    const shape = offsetRight(issue.lineShape, 5), seg = offsetRight(issue.seg, 5);
    let diffPts = [];   // החלקים שבהם הקו והדרך הקצרה נפרדים — למיקוד המפה
    // בבעיית-ניווט "הירוק" הוא הדרך הקצרה ברכב (optRoute) במקום קו-ייחוס
    const ref = isNav ? issue.optRoute : issue.refGeom;
    // כל מסלול הקו (כחול) — רקע/הקשר, כדי שהמקטע לא "ירחף". מצויר בשתי שכבות
    // (הילה רחבה + ליבה) כדי שיישאר גלוי גם כשהעיקוף (כתום, עב יותר) חופף אותו
    // כמעט לגמרי — למשל כשהעיקוף נמצא סמוך לקצה הקו וכל חלון-ההקשר הוא בעצם
    // הקטע המיותר עצמו (הילה=13 רחבה מהעיקוף=9, כך תמיד נשארת שוליים גלויים).
    if (shape && shape.length > 1) {
      L.polyline(shape, { color: ROUTE, weight: 13, opacity: 0.3, lineCap: "round", lineJoin: "round" }).addTo(grp);
      L.polyline(shape, { color: ROUTE, weight: 5, opacity: 0.85, lineCap: "round", lineJoin: "round" })
        .addTo(grp).bindTooltip(`קו ${issue.line}${issue.operator ? " · " + issue.operator : ""}`, { className: "seg-tip", sticky: true });
    }
    // המקטע הבעייתי (כתום) — מצויר *רק על החלק המיותר בפועל* (בליטה/נסיגה/לולאה),
    // לא לאורך כל המקטע מתחנה לתחנה. אותו זיהוי כמו בתצוגת-עיר. אם אין חלק מובהק —
    // נופלים לציור כל המקטע. החישוב על הגאומטריה המקורית (לא המוסטת), והציור מוסט.
    if (issue.seg && issue.seg.length > 1) {
      const from = { lat: issue.seg[0][0], lng: issue.seg[0][1] };
      const to = { lat: issue.seg[issue.seg.length - 1][0], lng: issue.seg[issue.seg.length - 1][1] };
      // גם בניווט: רק החלק שסוטה מהדרך הקצרה (optRoute) — לא כל המקטע (שלמה 28.09).
      // שאר המקטע מצויר בכחול כהקשר, כמו מסלול הקו בבדיקה מול קווים.
      if (isNav && (!shape || shape.length < 2)) {
        L.polyline(seg, { color: ROUTE, weight: 5, opacity: 0.85, lineCap: "round", lineJoin: "round" })
          .addTo(grp).bindTooltip(`קו ${issue.line} · ${fmt(issue.optKm + issue.excessKm)} ק"מ בין התחנות`, { className: "seg-tip", sticky: true });
      }
      const found = wastefulRuns(issue.seg, isNav ? issue.optRoute : issue.refGeom, from, to);
      if (found) diffPts = diffPts.concat(...found);
      const runs = found || [issue.seg];
      runs.forEach((run) => {
        if (!run || run.length < 2) return;
        L.polyline(offsetRight(run, 5), { color: DETOUR, weight: 9, opacity: 1, lineCap: "round", lineJoin: "round" })
          .addTo(grp).bindTooltip(`החלק המיותר · ${fmt(issue.excessKm)} ק"מ`, { className: "seg-tip", sticky: true });
      });
    
      // שמות תחנות-הקצה של המקטע השגוי — גלויים תמיד בלחיצה (בקשת המשתמש):
      // בלי זה צריך לרחף על כל נקודה כדי להבין איפה התקלה מתחילה ונגמרת.
      [[seg[0], issue.from], [seg[seg.length - 1], issue.to]].forEach(([pnt, nm]) => {
        if (!pnt || !nm) return;
        L.circleMarker(pnt, { radius: 5.5, color: "#0f172a", fillColor: "#fff", fillOpacity: 1, weight: 2.5 }).addTo(grp);
        L.marker(pnt, {
          interactive: false, keyboard: false,
          icon: L.divIcon({ className: "stop-pin", iconSize: [0, 0], iconAnchor: [0, 0],
            html: `<div class="stop-name fault-stop">${nm}</div>` }),
        }).addTo(grp);
      });
    }
    // קו-ההשוואה (ירוק) — *המסלול המלא* של קו-הייחוס בין שתי תחנות-הקצה: זו הדרך
    // הקצרה שהקו הנבדק *היה יכול* לנסוע. מציגים אותו במלואו (לא חתוך) כדי שרואים
    // בבירור את החלופה הקצרה. (חיתוך-לפי-התפצלות הסתיר אותו לרסיס כשהקו הנבדק
    // משוטט בשטח — קו 36.) מצויר כשכבה עליונה.
    const refDraw = ref;
    // בניווט (שלמה 24.12): הדרך הקצרה ברכב בולטת רק איפה שהיא נפרדת מהקו. במקטע ארוך (באר שבע–צומת גילת,
    // 19 ק"מ) רוב הדרך משותפת, והקו הירוק לכל אורכו הסתיר את המקום שבו באמת יש הבדל. שאר הדרך — דק ושקוף
    const navRuns = isNav && refDraw && refDraw.length > 1 && issue.seg && issue.seg.length > 1
      ? wastefulRuns(refDraw, issue.seg, { lat: refDraw[0][0], lng: refDraw[0][1] }, { lat: refDraw[refDraw.length - 1][0], lng: refDraw[refDraw.length - 1][1] }) : null;
    if (navRuns) {
      L.polyline(refDraw, { color: ALT, weight: 3, opacity: 0.45, dashArray: "2 7", lineCap: "round", lineJoin: "round" })
        .addTo(grp).bindTooltip(`הדרך הקצרה ברכב · ${fmt(issue.optKm)} ק"מ`, { className: "seg-tip", sticky: true });
      navRuns.forEach((run) => {
        if (!run || run.length < 2) return;
        diffPts = diffPts.concat(run);
        L.polyline(run, { color: ALT, weight: 7, opacity: 0.95, dashArray: "2 9", lineCap: "round", lineJoin: "round" })
          .addTo(grp).bindTooltip(`כאן הדרך הקצרה ברכב נפרדת מהקו · ${fmt(issue.optKm)} ק"מ בסך הכול`, { className: "seg-tip", sticky: true });
      });
    } else if (refDraw && refDraw.length > 1) {
      L.polyline(refDraw, { color: ALT, weight: 6, opacity: 0.95, dashArray: "2 9", lineCap: "round", lineJoin: "round" })
        .addTo(grp).bindTooltip(isNav ? `הדרך הקצרה ברכב · ${fmt(issue.optKm)} ק"מ` : `הדרך הקצרה — קו ${issue.ref}`, { className: "seg-tip", sticky: true });
    }
    // הדרך הקצרה-בכביש לפי ניווט אובייקטיבי (OSRM), אם חושבה — סגול, מקווקו דק.
    if (!isNav && issue.optRoute && issue.optRoute.length > 1) {
      L.polyline(issue.optRoute, { color: "#7c3aed", weight: 5, opacity: 0.9, dashArray: "1 8", lineCap: "round", lineJoin: "round" })
        .addTo(grp).bindTooltip(`הדרך הקצרה בכביש (ניווט)${issue.optRatio ? ` · הקו נוסע פי ${issue.optRatio}` : ""}`, { className: "seg-tip", sticky: true });
    }
    // מיקוד בתקלה עצמה (בקשת משתמש): המקטע הבעייתי + קו-ההשוואה — לא כל הקו.
    // הקו המלא עדיין מצויר בכחול; אפשר להתרחק ידנית כדי לראותו.
    // לולאה / שלוחה / סיבוב בתוך מקטע ארוך: ממקדים בלולאה עצמה ומסמנים אותה, לא בכל המקטע
    const lp = issue.loop;
    if (lp && lp.a) {
      const pts = [lp.a].concat(lp.b ? [lp.b] : []);
      if (seg && seg.length > 1 && lp.toKm != null) {
        let km = 0;
        for (let k = 0; k < seg.length; k++) {
          if (k) km += hav2(seg[k - 1], seg[k]);
          if (km >= lp.fromKm && km <= lp.toKm) pts.push(seg[k]);
        }
      }
      L.circleMarker(lp.a, { radius: 9, color: "#dc2626", fill: false, weight: 3 })
        .addTo(grp).bindTooltip(`כאן הלולאה · ${fmt(issue.excessKm)} ק"מ`, { className: "seg-tip" });
      map.fitBounds(L.latLngBounds(pts).pad(0.3), { padding: [60, 60], maxZoom: 16 });
    } else if (isNav && diffPts.length > 1) {
      // בניווט: ממקדים במקום שבו הקו והדרך הקצרה נפרדים, לא בכל המקטע
      map.fitBounds(L.latLngBounds(diffPts).pad(0.4), { padding: [60, 60], maxZoom: 16 });
    } else {
      const fit = (seg && seg.length > 1) ? seg.concat(ref && ref.length > 1 ? ref : [])
        : (shape && shape.length > 1) ? shape : (seg || []).concat(ref || []);
      if (fit.length) map.fitBounds(L.latLngBounds(fit), { padding: [60, 60], maxZoom: 16 });
      else if (issue.lat != null) map.setView([issue.lat, issue.lng], 15);
    }
    // לא מחליפים פאנל — רשימת-הדוח נשארת (גלילה/סינון נשמרים), המפה מתעדכנת.
    setTimeout(() => map.invalidateSize(), 80);
  };

  // ציור — רק הקו הנבחר (הבעייתי), עם הדגשת המקטע הבעייתי
  React.useEffect(() => {
    const map = mapRef.current, grp = layerRef.current;
    if (!map || !grp || !city) return;
    grp.clearLayers();
    if (reportMode) return; // במצב דיווח — אפקט נפרד מצייר
    if (activeIdx === null) return;
    const line = city.lines[activeIdx];
    if (!line) return;

    const segPoly = (line, seg) => {
      const g = line._geom, p = g && g[seg.index];
      return p && p.length > 1 ? p : [[seg.a.lat, seg.a.lng], [seg.b.lat, seg.b.lng]];
    };

    // תוכן החלונית שנפתחת בלחיצה על קו — מזהה איזה קו זה
    const linePopup = (line) =>
      `<div class="line-pop">` +
        `<span class="ln" style="background:${line.color}">${line.number}</span>` +
        `<div class="meta"><b>${line.name}</b><span>${line.operator}</span></div>` +
      `</div>`;

    // 1) המסלול המלא של הקו הנבדק (הקו *עם התקלה*) — שכבת-הבסיס המרכזית, מצוירת
    //    *תמיד* לפי ה-shape האמיתי (GTFS) של הקו הנבדק בלבד, בצבע כחול #2563eb.
    //    אינה תלויה בשום תוצאת-חישוב של AI/עיקוף — נתיב הרישוי מוצג כקו רציף וברור
    //    בכל מקרה. אין ציור של קו-ייחוס/השוואה כלשהו (לא מצוירת שום גרסה ירוקה).
    // הילה רחבה מתחת לכחול (weight 14 > weight 9 של הכתום) — כדי שהמסלול-המלא
    // יישאר גלוי גם כשהעיקוף חופף אותו כמעט לגמרי (למשל עיקוף סמוך לקצה-הקו).
    const fullShape = line.shape && line.shape.length > 1 ? line.shape : null;
    if (fullShape) {
      L.polyline(fullShape, { color: ROUTE, weight: 14, opacity: 0.3, lineCap: "round", lineJoin: "round" }).addTo(grp);
      const pl = L.polyline(fullShape, {
        color: ROUTE, weight: 6, opacity: 1, lineCap: "round", lineJoin: "round",
      }).addTo(grp);
      pl.bindPopup(linePopup(line), { className: "line-popup", closeButton: false, offset: [0, -2] });
    } else {
      // אין shape — קו ישר בין תחנות (עדיין הקו הנבדק בלבד, כחול)
      const poly = line.stops.map((s) => [s.lat, s.lng]);
      L.polyline(poly, { color: ROUTE, weight: 14, opacity: 0.3, lineCap: "round", lineJoin: "round" }).addTo(grp);
      const pl = L.polyline(poly, {
        color: ROUTE, weight: 6, opacity: 1, lineCap: "round", lineJoin: "round",
      }).addTo(grp);
      pl.bindPopup(linePopup(line), { className: "line-popup", closeButton: false, offset: [0, -2] });
    }

    // 1.5) קו-הייחוס (הקו שמולו משווים) — מצויר בירוק #1f9d57 כקו מקווקו. הוא
    //      ה*היפוך* של הכתום: מסומן אך ורק באזור ההתפצלות — הקטע ה*קצר* שקו-הייחוס
    //      עושה בדיוק היכן שהקו הנבדק מתפצל לדרך הארוכה. (הציור עצמו מתבצע למטה,
    //      אחרי חישוב אזור ההתפצלות, כדי לחתוך את הירוק לאותו אזור.)

    // 2) חישוב אזור הסטייה (כתום) — אך ורק על גבי הגאומטריה המדויקת של הקו הנבדק
    //    עצמו (line._geom / נתיב הרישוי). אין ציור של מסלול קו-ייחוס.
    const geomRange = (ln, a, b) => {
      // משרשר את פוליגוני המקטעים [a..b-1] לכדי קו רציף מדויק לאורך הכביש
      if (ln._geom) {
        const out = [];
        for (let s = a; s < b; s++) {
          const seg = ln._geom[s];
          if (!seg || seg.length < 2) continue;
          for (const p of seg) {
            const last = out[out.length - 1];
            if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
          }
        }
        if (out.length > 1) return out;
      }
      // נפילה לאחור: קו ישר בין תחנות
      return ln.stops.slice(a, b + 1).map((s) => [s.lat, s.lng]);
    };

    // חצי-כיוון לאורך פוליגון: מניח משולשים מסובבים לפי כיוון הנסיעה (a→b)
    // במרווחים קבועים (~לפי מרחק גאוגרפי), כך שרואים בבירור לאן הקו "זורם".
    const arrowsAlong = (latlngs, color, stepKm) => {
      if (!latlngs || latlngs.length < 2) return;
      let acc = stepKm * 0.5; // החץ הראשון מופיע מוקדם
      for (let i = 1; i < latlngs.length; i++) {
        const a = latlngs[i - 1], b = latlngs[i];
        const cos = Math.cos(a[0] * Math.PI / 180);
        const dyN = b[0] - a[0], dxE = (b[1] - a[1]) * cos;
        const segKm = Math.sqrt(dyN * dyN + dxE * dxE) * 111.32;
        if (segKm < 1e-6) continue;
        acc += segKm;
        if (acc >= stepKm) {
          acc = 0;
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          // זווית CSS עם כיוון השעון מציר ה-x (מזרח); ציר-y במסך הפוך ל-lat.
          const rot = Math.atan2(-dyN, dxE) * 180 / Math.PI;
          L.marker(mid, {
            interactive: false, keyboard: false,
            icon: L.divIcon({
              className: "",
              iconSize: [14, 14], iconAnchor: [7, 7],
              html: `<div class="dir-arrow" style="color:${color};transform:rotate(${rot}deg)">▶</div>`,
            }),
          }).addTo(grp);
        }
      }
    };

    let detourPoly = null, altPoly = null;
    if (line.worst) {
      const from = line.worst.from, to = line.worst.to;
      const segIdx = line.worst.segIdx || [];
      const a = segIdx.length ? segIdx[0] : line.posById[from.id];
      const b = segIdx.length ? segIdx[segIdx.length - 1] + 1 : line.posById[to.id];
      // המסלול של הקו הנבדק בין שתי התחנות — מהגאומטריה המדויקת של נתוני הרישוי
      // (GTFS) שלו בלבד. *לא* מציירים את מסלול קו-הייחוס: השוואה גרפית של מסלול
      // קו אחר על גבי הקו הנבדק יוצרת "קווים מרחפים" מטעים. הניתוח המתמטי (יחס/
      // הפרש ק"מ) נשאר כטקסט בדו"ח בלבד — המפה נאמנה אך ורק לנתיב הרישוי של הקו.
      detourPoly = geomRange(line, a, b);
    }

    // wastefulRuns — הוגדר ב-scope המודול (למעלה), לשימוש משותף עם showCountryIssue
    // (תצוגת "כל הארץ"), כדי ששתי התצוגות יזהו אותו "חלק מיותר".

    // צביעת אזור הסטייה — אך ורק על גבי הגאומטריה של הקו הנבדק עצמו (נתיב הרישוי).
    // הכתום מסומן *רק מהנקודה שבה הקו הנבדק מתפצל מקו-הייחוס הירוק* ועד שהוא חוזר
    // אליו — לא לאורך כל המקטע. (פרסה = כל ה-U; אם אין גאומטריית ייחוס — נופלים
    // לזיהוי לולאה.)
    // אזור הסטייה (כתום): אותו זיהוי "חלק מיותר" כמו בתצוגת "כל הארץ" — wastefulRuns
    // מאחד בליטה-צידית + נסיגה/הלוך-חזור + לולאה, כך ששתי התצוגות (העלאה ידנית ו"כל
    // הארץ") מסמנות בדיוק אותו דבר. פרסה (spur) מסומנת במלואה (כל ה-U).
    let detourRuns = detourPoly ? [detourPoly] : [];
    const wType0 = line.worst ? line.worst.type : "detour";
    const refG = line.worst && line.worst.refGeom;
    if (detourPoly && wType0 !== "spur") {
      const runs = wastefulRuns(detourPoly, refG, line.worst.from, line.worst.to);
      detourRuns = runs || [detourPoly];
    }

    // ציור הקו הירוק (קו-הייחוס) — לאורך הכביש האמיתי שלו בלבד. refG הוא כבר
    // גאומטריית-הכביש (_geom/shapes.txt) של קו-הייחוס בין אותן שתי תחנות, לכן
    // מציירים אותו *כפי שהוא* — בלי מחברים ישרים אל המסלול הכחול (אותם מחברים הם
    // שגרמו לקו "לרחף" ולחצות בין בניינים). אם אין גאומטריית-כביש אמיתית, refG
    // יהיה null (נקבע ב-data.js) — ואז פשוט לא מציירים ירוק, עדיף מאשר קו מרחף.
    // מציגים את הירוק *במלואו* (כל מסלול קו-הייחוס בין שתי תחנות-הקצה) — זו הדרך
    // הקצרה שהקו הנבדק היה יכול לנסוע, וחשוב שהיא תיראה במלואה. (חיתוך קודם לפי
    // אזור-ההתפצלות הסתיר אותה לרסיס כשהקו הנבדק משוטט בשטח, כמו קו 36 בבאר שבע.)
    const refDraw = refG;

    let labelMid = null;
    const wType = line.worst ? line.worst.type : "detour";
    const orangeLbl = wType === "spur" ? "פרסה מיותרת" : wType === "repeat" ? "נסיעה חוזרת" : wType === "loop" ? "סטייה קצרה מהנתיב" : "עיקוף מיותר";
    // תיאור התמרון (ימינה/שמאלה + מטרים) מתוך גאומטריית המסלול
    const maneuver = describeManeuver(detourPoly);
    const manHtml = maneuver ? `<br><span class="man">↪ ${maneuver}</span>` : "";
    // שמות תחנות-הקצה של התקלה — גלויים תמיד כשקו נבחר (בקשת המשתמש)
    if (line.worst) {
      [line.worst.from, line.worst.to].forEach((st) => {
        if (!st) return;
        const sp = (line.stops || []).find((s) => String(s.id) === String(st.id)) ||
                   (line.stops || []).find((s) => s.name === st.name);
        if (!sp) return;
        L.marker([sp.lat, sp.lng], {
          interactive: false, keyboard: false,
          icon: L.divIcon({ className: "stop-pin", iconSize: [0, 0], iconAnchor: [0, 0],
            html: `<div class="stop-name fault-stop">${sp.name}</div>` }),
        }).addTo(grp);
      });
    }
    detourRuns.forEach((seg) => {
      if (!seg || seg.length < 2) return;
      if (!labelMid) labelMid = seg[Math.floor(seg.length / 2)];
      L.polyline(seg, {
        color: DETOUR, weight: 9, opacity: 1, lineCap: "round", lineJoin: "round",
      }).addTo(grp).bindTooltip(
        `${orangeLbl} · <span class="km">${fmt(line.worst.km)}</span> ק"מ${manHtml}`,
        { className: "seg-tip", sticky: true }
      );
      arrowsAlong(seg, "#7a3b00", 0.13); // חצי כיוון חומים-כהים על הכתום (ניגודיות)
    });

    // הירוק (קו-הייחוס) מצויר *אחרי* הכתום — שכבה עליונה. כך הוא נשאר רציף ואינו
    // נקטע ע"י הכתום שמעליו. מותר לו להסתיר את הכחול היכן שהם חופפים (קו-הייחוס
    // הוא הנתיב התקין שאותו רוצים להבליט). הכתום שמתחתיו עדיין מבליט את הקטע
    // המיותר בקצוות, שם הירוק אינו עובר.
    if (refDraw && refDraw.length > 1) {
      L.polyline(refDraw, {
        color: ALT, weight: 6, opacity: 0.95, dashArray: "2 9",
        lineCap: "round", lineJoin: "round",
      }).addTo(grp).bindTooltip(
        `הדרך הקצרה — קו ${line.worst.refNumber} · <span class="km">${fmt(line.worst.refKm)}</span> ק"מ`,
        { className: "seg-tip", sticky: true }
      );
    }

    // 3) תחנות — נקודות לבנות אחידות. כשהטוגל "שמות תחנות" דלוק, כל שם מודבק
    //    *בדיוק* מעל הנקודה שלו דרך divIcon מעוגן (iconAnchor 0,0 + מירכוז ב-CSS),
    //    כמו תווית-הפער. לא משתמשים ב-tooltip קבוע של Leaflet — מיקומו לא-אמין
    //    עם שמות עבריים ארוכים (הוא "ברח" שמאלה מהנקודה). כבוי — שם מופיע בריחוף.
    line.stops.forEach((s) => {
      L.circleMarker([s.lat, s.lng], {
        radius: 4.5, color: ROUTE, fillColor: "#fff",
        fillOpacity: 1, weight: 3,
      }).addTo(grp).bindTooltip(s.name, {
        className: "stop-label", direction: "top", offset: [0, -6],
      });
      if (showLabels) {
        L.marker([s.lat, s.lng], {
          interactive: false, keyboard: false,
          icon: L.divIcon({
            className: "stop-pin",
            iconSize: [0, 0], iconAnchor: [0, 0],
            html: `<div class="stop-name">${s.name}</div>`,
          }),
        }).addTo(grp);
      }
    });

    // 4) תווית על אמצע המקטע הבעייתי — מעוגנת בדיוק: בסיס התווית מרכז-אופקי
    //    מעל נקודת ה-lat/lng (iconAnchor 0,0 + מיקום אבסולוטי ב-CSS), בלי סטייה.
    if (labelMid) {
      const mid = labelMid;
      L.marker(mid, {
        icon: L.divIcon({
          className: "gap-pin",
          iconSize: [0, 0], iconAnchor: [0, 0],
          html: `<div class="gap-label detour"><span class="km">${fmt(line.worst.km)}</span> ק"מ עיקוף</div>`,
        }),
      }).addTo(grp);
    }
  }, [city, activeIdx, showLabels, reportMode]);

  // ציור מצב "דווח על תקלה": כל המסלול + כל התחנות כסמנים לחיצים, והדגשת הקטע המסומן
  React.useEffect(() => {
    const map = mapRef.current, grp = layerRef.current;
    if (!map || !grp || !city || !reportMode) return;
    grp.clearLayers();
    const variants = city.lines.filter((l) => String(l.number) === String(reportLineNum));
    const line = variants[reportVariant];
    if (!line) return;
    const ROUTE = "#2563eb", MARK = "#d8392f", VTX = "#1d4ed8";
    // נקודות הקואורדינטה של המסלול (shape). אם אין shape — נופלים לתחנות.
    const verts = line.shape && line.shape.length > 1 ? line.shape : line.stops.map((s) => [s.lat, s.lng]);
    // המסלול המלא
    L.polyline(verts, { color: ROUTE, weight: 5, opacity: 0.55, lineCap: "round", lineJoin: "round" }).addTo(grp);
    // טווח מסומן לפי אינדקסי-קואורדינטה
    const lo = markFrom != null && markTo != null ? Math.min(markFrom, markTo) : markFrom;
    const hi = markFrom != null && markTo != null ? Math.max(markFrom, markTo) : markFrom;
    if (lo != null && hi != null && hi > lo) {
      const seg = verts.slice(lo, hi + 1);
      if (seg.length > 1) L.polyline(seg, { color: MARK, weight: 9, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(grp);
    }
    const pick = (i) => {
      if (markFrom == null) { setMarkFrom(i); }
      else if (markTo == null) { setMarkTo(i); }
      else { setMarkFrom(i); setMarkTo(null); }
    };
    // הצמדת אינדקס-קואורדינטה הקרוב לתחנה — לציור התחנות כסמני-עוגן
    const nearestVtx = (st) => { let bi = 0, bd = Infinity; for (let i = 0; i < verts.length; i++) { const dy = verts[i][0] - st.lat, dx = verts[i][1] - st.lng; const d = dy * dy + dx * dx; if (d < bd) { bd = d; bi = i; } } return bi; };
    // נקודות הקואורדינטה — כל נקודה לחיצה (יחידת הסימון). דגימה כדי לא להציף את המפה
    // בזום נמוך: צעד מותאם למספר הנקודות, אבל תמיד מציג את העוגנים שנבחרו.
    const N = verts.length;
    const step = N > 600 ? 3 : N > 300 ? 2 : 1;
    for (let i = 0; i < N; i++) {
      const isAnchor = i === markFrom || i === markTo;
      if (i % step !== 0 && !isAnchor) continue;
      const inSeg = lo != null && hi != null && i >= lo && i <= hi;
      const dot = L.circleMarker(verts[i], {
        radius: isAnchor ? 7 : inSeg ? 4.5 : 3.5,
        color: isAnchor ? MARK : inSeg ? MARK : VTX,
        weight: isAnchor ? 3 : 1.5,
        fillColor: isAnchor ? MARK : inSeg ? MARK : "#fff",
        fillOpacity: 1,
      }).addTo(grp);
      dot.bindTooltip(`נקודה ${i + 1}/${N}<br>${verts[i][0].toFixed(5)}, ${verts[i][1].toFixed(5)}`, { direction: "top", offset: [0, -4] });
      dot.on("click", () => pick(i));
    }
    // תחנות — סמנים גדולים יותר עם שם, לחיצה מסמנת את נקודת-הקואורדינטה הקרובה
    line.stops.forEach((s, si) => {
      const vi = nearestVtx(s);
      const inSeg = lo != null && hi != null && vi >= lo && vi <= hi;
      const m = L.circleMarker([s.lat, s.lng], {
        radius: 6.5, color: inSeg ? MARK : ROUTE, weight: 3,
        fillColor: inSeg ? MARK : "#fff", fillOpacity: 1,
      }).addTo(grp);
      m.bindTooltip(`🚏 ${si + 1}. ${s.name}`, { direction: "top", offset: [0, -5] });
      m.on("click", () => pick(vi));
    });
    // לחיצה בכל מקום על/ליד המסלול → נצמדת לנקודת-הקואורדינטה הקרובה ביותר.
    // זה הופך את הסימון לאמין — אין צורך לפגוע בדיוק בנקודה הקטנה.
    const onMapClick = (e) => {
      let bi = -1, bd = Infinity;
      for (let i = 0; i < verts.length; i++) {
        const d = map.distance(e.latlng, L.latLng(verts[i][0], verts[i][1]));
        if (d < bd) { bd = d; bi = i; }
      }
      if (bi >= 0 && bd <= 150) pick(bi);
    };
    map.on("click", onMapClick);
    return () => { map.off("click", onMapClick); };
  }, [city, reportMode, reportLineNum, reportVariant, markFrom, markTo]);

  // מסגור — ממקד את הקו הנבחר
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map || !city) return;
    // גודל-מיכל-המפה עשוי להשתנות כשנכנסים/יוצאים ממצב דיווח או בוחרים קו (הפאנל
    // משנה פריסה, בעיקר במובייל). בלי עדכון הגודל, fitBounds מחשב לפי מימדים
    // ישנים וקופץ לאזור ריק — והמפה "נעלמת". מסנכרנים את הגודל לפני המסגור, וגם
    // אחרי פריים — שכן שינוי-הפריסה עשוי להסתיים רק אחרי הרינדור (פאנל נפתח).
    const frame = () => {
      map.invalidateSize();
      if (reportMode) {
        const variants = city.lines.filter((l) => String(l.number) === String(reportLineNum));
        const ln = variants[reportVariant];
        if (ln && ln.stops.length) map.fitBounds(L.latLngBounds(ln.stops.map((s) => [s.lat, s.lng])), { padding: [70, 70], maxZoom: 15 });
        return;
      }
      const ln = activeIdx !== null ? city.lines[activeIdx] : null;
      if (ln && ln.stops.length) map.fitBounds(L.latLngBounds(ln.stops.map((s) => [s.lat, s.lng])), { padding: [80, 80], maxZoom: 14 });
      else map.setView([city.center.lat, city.center.lng], city.zoom || 12);
    };
    frame();
    const raf = requestAnimationFrame(frame);
    const t = setTimeout(frame, 260);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [city, activeIdx, reportMode, reportLineNum, reportVariant]);

  // בעת מעבר עיר/נתונים — בוחר אוטומטית את הקו הבעייתי ביותר
  React.useEffect(() => {
    if (!city) { setActiveIdx(null); return; }
    const idx = city.lines.findIndex((l) => l.redundantCount > 0);
    setActiveIdx(idx >= 0 ? idx : null);
  }, [city]);

  const selectCity = (name) => { setCityName(name); setActiveIdx(null); setQuery(""); setCountryIssue(null); };

  // ── פאנל צד בעל רוחב משתנה (Resizable Split) ──
  // הפאנל מעוגן לימין (RTL); רוחבו = רוחב-החלון פחות מיקום-העכבר האופקי.
  // גבולות: מינימום 350px (לא נעלם) ומקסימום 65vw (המפה תמיד גלויה).
  const startResize = (e) => {
    e.preventDefault();
    draggingRef.current = true;
    document.body.classList.add("col-resizing");
    const clampW = (x) => Math.max(350, Math.min(window.innerWidth * 0.65, window.innerWidth - x));
    const onMove = (ev) => {
      if (!draggingRef.current) return;
      const x = ev.touches ? ev.touches[0].clientX : ev.clientX;
      setPanelWidth(clampW(x));
      if (mapRef.current) mapRef.current.invalidateSize();
    };
    const onUp = () => {
      draggingRef.current = false;
      document.body.classList.remove("col-resizing");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
      if (mapRef.current) mapRef.current.invalidateSize();
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onUp);
  };

  // ייצוא נתוני העיר המעובדת לקובץ JSON קטן — לבדיקה/דיבאג
  const exportCity = () => {
    const c = D.CITIES[cityName];
    if (!c) return;
    const out = {
      name: cityName, center: c.center, zoom: c.zoom,
      lines: c.lines.map((l) => ({
        number: l.number, name: l.name, operator: l.operator,
        stops: l.stops.map((s) => ({ id: s.id, name: s.name, lat: s.lat, lng: s.lng })),
        shape: l.shape || null,
      })),
    };
    const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kavbug-" + cityName + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ייצוא *ממוקד* של הקו הפעיל בלבד — לדיבאג באג גאומטרי ספציפי (כמו הירוק).
  // כולל את כל מה שדרוש כדי לשחזר את הציר על המפה: גאומטריית-הכביש לכל מקטע
  // (_geom), נתוני העיקוף (worst) עם הירוק כפי שחושב (refGeom) והאינדקסים,
  // ואת קו-הייחוס (הירוק) עם הגאומטריה שלו. קובץ קטן וממוקד — בדיוק מה שצריך
  // כדי לשלוח לי לבדיקה.
  const exportLine = () => {
    if (!city || activeIdx === null) return;
    const line = city.lines[activeIdx];
    if (!line) return;
    const w = line.worst || null;
    const refLine = (w && w.refNumber != null)
      ? city.lines.find((l) => String(l.number) === String(w.refNumber)) || null
      : null;
    const slim = (l) => l && {
      number: l.number, name: l.name, operator: l.operator,
      stops: l.stops.map((s) => ({ id: s.id, name: s.name, lat: +(+s.lat).toFixed(6), lng: +(+s.lng).toFixed(6) })),
      geom: l._geom || null,   // גאומטריית-כביש לכל מקטע — מקור הקווים על המפה
      shape: l.shape || null,
    };
    const out = {
      kind: "kavbug-line-debug", version: 1, city: cityName,
      line: slim(line),
      worst: w ? {
        type: w.type, km: w.km, refNumber: w.refNumber, refKm: w.refKm,
        from: w.from && { id: w.from.id, name: w.from.name },
        to: w.to && { id: w.to.id, name: w.to.name },
        segIdx: w.segIdx, refSegIdx: w.refSegIdx,
        refGeom: w.refGeom,    // הירוק כפי שחושב בפועל
        diag: w.diag || null,
      } : null,
      referenceLine: slim(refLine),  // קו-הייחוס (הירוק) המלא
    };
    const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kavbug-קו-${line.number}-${cityName}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ----- מצב דיווח: בניית דוח, שליחה ל-AI, וייצוא -----
  const reportLine = React.useMemo(() => {
    if (!city || !reportLineNum) return null;
    return city.lines.filter((l) => String(l.number) === String(reportLineNum))[reportVariant] || null;
  }, [city, reportLineNum, reportVariant]);

  const buildReport = () => {
    const line = reportLine;
    if (!line) return null;
    const verts = line.shape && line.shape.length > 1 ? line.shape : line.stops.map((s) => [s.lat, s.lng]);
    const lo = markFrom != null && markTo != null ? Math.min(markFrom, markTo) : markFrom;
    const hi = markFrom != null && markTo != null ? Math.max(markFrom, markTo) : markFrom;
    if (lo == null || hi == null) return null;
    // קואורדינטות המסלול בקטע המסומן (בין שתי הנקודות שנבחרו)
    const coords = verts.slice(lo, hi + 1).map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]);
    // התחנות שנקודת-הקואורדינטה הקרובה אליהן נמצאת בטווח המסומן
    const nearestVtx = (st) => { let bi = 0, bd = Infinity; for (let i = 0; i < verts.length; i++) { const dy = verts[i][0] - st.lat, dx = verts[i][1] - st.lng; const d = dy * dy + dx * dx; if (d < bd) { bd = d; bi = i; } } return bi; };
    const segStops = line.stops
      .filter((s) => { const v = nearestVtx(s); return v >= lo && v <= hi; })
      .map((s) => ({ id: s.id, name: s.name, lat: +s.lat.toFixed(6), lng: +s.lng.toFixed(6) }));
    // תחנות-קצה: הקרובות לשתי נקודות-הקצה שנבחרו
    const nearestStop = (pt) => {
      let best = null, bd = Infinity;
      line.stops.forEach((s) => { const dy = s.lat - pt[0], dx = s.lng - pt[1]; const d = dy * dy + dx * dx; if (d < bd) { bd = d; best = s; } });
      return best ? { id: best.id, name: best.name, lat: +best.lat.toFixed(6), lng: +best.lng.toFixed(6) } : null;
    };
    const fromStop = segStops[0] || nearestStop(verts[lo]);
    const toStop = segStops[segStops.length - 1] || nearestStop(verts[hi]);
    return {
      city: cityName,
      lineNumber: line.number,
      lineName: line.name,
      direction: window.dirLabel ? window.dirLabel(line.name) : line.name,
      markedFromCoord: [+verts[lo][0].toFixed(6), +verts[lo][1].toFixed(6)],
      markedToCoord: [+verts[hi][0].toFixed(6), +verts[hi][1].toFixed(6)],
      fromStop, toStop,
      stopsInSegment: segStops,
      routeCoordinates: coords,
      userExplanation: reportText.trim(),
    };
  };

  const analyzeReport = async () => {
    const rep = buildReport();
    if (!rep) {
      setReportAnalysis({ status: "error", msg: "סמנו קטע תקין לפני הניתוח" });
      return;
    }
    setReportAnalysis({ status: "loading" });
    const line = reportLine;
    // קווים אחרים בקטע — זיהוי **גאוגרפי**, לא לפי מזהי-תחנות: כל קו שהמסלול שלו
    // עובר ליד שתי נקודות-הקצה של הקטע המסומן (גם אם התחנה היא תחנה-אל-עצמה, או
    // שלקו האחר יש מזהי-תחנות שונים). זה משקף נכון את "מי עוד נוסע כאן".
    const A = rep.fromStop, B = rep.toStop;
    const R = 6371000, toRad = (d) => d * Math.PI / 180;
    const hav = (la1, lo1, la2, lo2) => {
      const dLa = toRad(la2 - la1), dLo = toRad(lo2 - lo1);
      const x = Math.sin(dLa / 2) ** 2 + Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLo / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
    };
    const passesNear = (l, pt, thresh) => {
      const sh = l.shape && l.shape.length ? l.shape : (l.stops || []).map((s) => [s.lat, s.lng]);
      for (let i = 0; i < sh.length; i++) if (hav(sh[i][0], sh[i][1], pt.lat, pt.lng) <= thresh) return true;
      return false;
    };
    const THRESH = 90;
    const others = city.lines.filter((l) => String(l.number) !== String(rep.lineNumber)
      && passesNear(l, A, THRESH) && passesNear(l, B, THRESH));
    const otherNums = [...new Set(others.map((l) => String(l.number)))];
    const refsText = otherNums.length
      ? otherNums.slice(0, 10).join(", ")
      : "(לא נמצא אף קו אחר שעובר ליד שתי נקודות-הקצה)";
    const coordsText = rep.routeCoordinates
      ? rep.routeCoordinates.map((p) => `[${p[0]},${p[1]}]`).join(" ")
      : "(אין shape)";
    // האם המנוע (האתר) כבר סימן תקלה שחופפת לקטע המסומן?
    const markedIdxs = rep.stopsInSegment.map((s) => line.posById[s.id]).filter((x) => x != null);
    const mLo = Math.min(...markedIdxs), mHi = Math.max(...markedIdxs);
    const engineIssues = (line.issues || []).filter((iss) => {
      const a = iss.from && line.posById[iss.from.id], b = iss.to && line.posById[iss.to.id];
      if (a == null || b == null) return false;
      return Math.min(a, b) <= mHi && Math.max(a, b) >= mLo; // חפיפת טווחים
    });
    const engineFlagged = engineIssues.length > 0;
    const otherCount = otherNums.length;
    // האם הקטע מחבר תחנה אל עצמה (אותו מזהה משני הקצוות)?
    const selfLoop = A.id === B.id;
    const engineFacts =
`סטטוס המנוע (האתר) על הקטע: ${engineFlagged ? "סימן תקלה (" + engineIssues.map((i) => i.type).join(", ") + ")" : "לא סימן תקלה"}.
קווים אחרים שעוברים גאוגרפית ליד שתי נקודות-הקצה של הקטע: ${otherCount > 0 ? otherNums.slice(0, 10).join(", ") : "אין"}.
${selfLoop ? "שים לב: הקטע המסומן מחבר תחנה אל עצמה (אותו מזהה תחנה בשני הקצוות) — לולאה.\n" : ""}איך המנוע עובד ומה המגבלה שלו: המנוע מזהה עיקוף **רק בהשוואת מזהי-תחנות** — הוא דורש קו אחר שעוצר ב*אותם מזהי-תחנות* בדיוק. לכן הוא מפספס מקרים שבהם: (א) קווים אחרים עוברים פיזית באותו רחוב אבל עם מזהי-תחנות שונים או בלי לעצור — המנוע לא רואה אותם כהשוואה; (ב) הקטע הוא לולאה של תחנה-אל-עצמה ואין "שתי תחנות" שונות להשוות; (ג) מסנן-הארטיפקטים פוסל בטעות לולאה אמיתית שמתקפלת על עצמה. הערה: גם אם רשומים כאן קווים אחרים שעוברים גאוגרפית, ייתכן שהמנוע לא השווה אליהם כי הם לא עוצרים באותם מזהי-תחנות.`;
    const prompt =
`אתה מנתח גאומטריית קווי תחבורה. משתמש דיווח על תקלה בקטע מסוים של קו. בדוק לפי הקואורדינטות אם הדיווח מוצדק, ואז בדוק אם המנוע האוטומטי כבר תפס אותה.

קו ${rep.lineNumber} — ${rep.direction}
קטע מדווח: "${rep.fromStop.name}" → "${rep.toStop.name}"
תחנות בקטע: ${rep.stopsInSegment.map((s) => s.name).join(" → ")}
קואורדינטות המסלול בקטע (lat,lng בסדר נסיעה):
${coordsText}
קווים אחרים שעוברים גאוגרפית ליד שתי נקודות-הקצה: ${refsText}
הסבר המשתמש: "${rep.userExplanation || "(לא צוין)"}"

${engineFacts}

שלב 1 — נתח לפי הקואורדינטות: האם הקו עושה לולאה / סיבוב / עיקוף מיותר בקטע הזה?
חשוב מאוד: אם הקואורדינטות **חוזרות לאותה נקודה** או **מתקפלות אחורה** (fold-back / לולאה), זו תקלה **אמיתית** — סיבוב מיותר שאפשר היה לחסוך בקו ישר. אסור להתייחס לתקיפול-עצמי או חזרה-לנקודה כ"רעש" או "ארטיפקט" — תקיפול גאומטרי ברור הוא תמיד עיקוף אמיתי. "רעש" שמור אך ורק לתנודות זעירות (מטרים בודדים) סביב ציר ישר, בלי חזרה לאחור. אל תשתמש במילה "GPS" בתשובה.
קבע verdict: "אמיתי" (עיקוף/לולאה/תקיפול), "רעש" (תנודה זעירה בלבד), או "כיסוי לגיטימי" (סטייה *מתונה* לשרת תחנה שיושבת ממש מחוץ למסדרון הישר). **חשוב — גודל גיאומטרי גובר:** לולאה ארוכה שמוסיפה מרחק רב (עודף ≥600 מ' או פי ≥2.2 מהדרך הישרה) היא "אמיתי" גם אם יש בה תחנות — עצם קיום תחנות בתוך לולאה עמוקה אינו מצדיק תוספת מרחק חריגה ואינו הופך אותה ל"כיסוי לגיטימי". "כיסוי לגיטימי" שמור לסטייה מתונה בלבד.

שלב 2 — רק אם verdict="אמיתי" והמנוע *לא* סימן: הסבר למה המנוע **פספס** — כפגם/מגבלה במנוע שצריך לתקן, לא כהתנהגות נכונה. נסח זאת כ"המנוע לא מסוגל לזהות כי..." (למשל: אין קו אחר שעוצר בשתי התחנות ולכן אין השוואה; או מסנן-הארטיפקטים פסל בטעות לולאה אמיתית). אל תאמר שהמנוע "צדק" שהתעלם, ואל תתאר את הלולאה כרעש. אם המנוע כן סימן, או verdict אינו "אמיתי" — engineMissReason ריק.

החזר JSON בלבד: {"verdict":"אמיתי"|"רעש"|"כיסוי לגיטימי","reason":"משפט קצר בעברית בלבד לפי הקואורדינטות (חל איסור מוחלט על מילים/תווים בערבית)","engineMissReason":"אם רלוונטי — איזו מגבלה במנוע גרמה לפספוס, אחרת ריק"}`;
    // גיבוי דטרמיניסטי לדיווח — עמיד-קריסות, *זהה בעקרון* ל-runAIVerdict הראשי:
    // כשה-AI לא זמין/מחזיר תשובה לא תקינה, מפיקים הכרעה בלי שגיאה אדומה.
    //   • אם המנוע כבר סימן את הקטע → מריצים את אותו fallbackVerdict על ה-diag
    //     של אותה תקלה (הכרעה זהה למסלול הראשי).
    //   • אחרת → הערכה גאומטרית מהקואורדינטות המסומנות: יחס אורך-מסלול/קו-אווירי
    //     + זיהוי תקיפול-אחורה (fold-back). יחס גבוה/תקיפול ⇒ "אמיתי" (המנוע
    //     פספס), אחרת "ספק" (דרושה בדיקה אנושית) — לעולם לא שגיאה.
    const reportFallback = () => {
      if (engineFlagged && engineIssues[0] && engineIssues[0].diag && window.fallbackVerdict) {
        const fv = window.fallbackVerdict(engineIssues[0].diag);
        return { verdict: fv.verdict, reason: fv.reason, engineMissReason: "", source: "quick" };
      }
      const co = rep.routeCoordinates || [];
      if (co.length >= 2) {
        let pathM = 0;
        for (let k = 1; k < co.length; k++) pathM += hav(co[k - 1][0], co[k - 1][1], co[k][0], co[k][1]);
        const crowM = hav(co[0][0], co[0][1], co[co.length - 1][0], co[co.length - 1][1]);
        // תקיפול: היטל על ציר ההתחלה→סוף יורד מתחת לחזית שכבר הושגה
        const A0 = co[0], B0 = co[co.length - 1];
        const ux = B0[0] - A0[0], uy = (B0[1] - A0[1]) * Math.cos(A0[0] * Math.PI / 180);
        const uu = ux * ux + uy * uy || 1e-12;
        const tOf = (p) => ((p[0] - A0[0]) * ux + (p[1] - A0[1]) * Math.cos(A0[0] * Math.PI / 180) * uy) / uu;
        let frontier = 0, foldM = 0;
        for (const p of co) { const t = tOf(p); if (t > frontier) frontier = t; const drop = (frontier - t) * Math.sqrt(uu) * 111320; if (drop > foldM) foldM = drop; }
        const ratio = crowM > 5 ? pathM / crowM : 1;
        const fromN = rep.fromStop ? rep.fromStop.name : "התחלה", toN = rep.toStop ? rep.toStop.name : "סוף";
        if (ratio >= 1.6 || foldM >= 200) {
          return {
            verdict: "אמיתי",
            reason: `בקטע "${fromN}" ← "${toN}" המסלול נוסע ${Math.round(pathM)} מ' לעומת ${Math.round(crowM)} מ' בקו ישר (יחס פי ${ratio.toFixed(2)}${foldM >= 200 ? `, ומתקפל אחורה ~${Math.round(foldM)} מ'` : ""}) — סטייה החורגת מסף עיקוף ודאי. זהו סיבוב מיותר שניתן לקצר.`,
            engineMissReason: engineFlagged ? "" : "המנוע משווה עיקוף רק מול קו אחר שעוצר ב*אותם מזהי-תחנות* בדיוק. כאן אין קו כזה (קווים שכנים עוברים פיזית אך לא עוצרים באותן תחנות), ולכן לא נוצרה השוואה והקטע לא סומן.",
            source: "quick",
          };
        }
        // סטייה מתחת לסף — מנוסח באופן מפורט ושימושי (לא רק "יחס פי X")
        return {
          verdict: "ספק",
          reason: `בקטע "${fromN}" ← "${toN}" המסלול נוסע ${Math.round(pathM)} מ' לעומת ${Math.round(crowM)} מ' בקו אווירי ישר (יחס פי ${ratio.toFixed(2)}). הסטייה קלה ואינה מגיעה לסף עיקוף ודאי (פי 1.6, או תקיפול-אחורה ≥200 מ') — ייתכן שזהו מבנה-כביש טבעי ולא עיקוף. מומלץ לבדוק על המפה אם קיים נתיב ישר וקצר יותר בין שתי התחנות.`,
          engineMissReason: "",
          source: "quick",
        };
      }
      return { verdict: "ספק", reason: "אין מספיק נקודות-מסלול בקטע המסומן לאבחון גאומטרי אוטומטי. סמנו קטע ארוך יותר, או בדקו ידנית על המפה.", engineMissReason: "", source: "quick" };
    };
    try {
      const txt = await window.aiComplete(prompt);
      let v;
      try { v = JSON.parse(txt.match(/\{[\s\S]*\}/)[0]); v.source = "ai"; }
      catch (_e) { v = null; }
      if (!v || !v.verdict) v = reportFallback(); // תשובה לא תקינה → גיבוי דטרמיניסטי
      setReportAnalysis({
        status: "done",
        verdict: v.verdict,
        reason: window.stripArabic ? window.stripArabic(v.reason) : v.reason,
        source: v.source || "quick",
        engineFlagged,
        engineMissReason: window.stripArabic ? window.stripArabic(v.engineMissReason || "") : (v.engineMissReason || ""),
      });
    } catch (_e) {
      // AI לא נגיש → גיבוי דטרמיניסטי (כמו במסלול הראשי), לא שגיאה אדומה.
      const v = reportFallback();
      setReportAnalysis({
        status: "done",
        verdict: v.verdict,
        reason: window.stripArabic ? window.stripArabic(v.reason) : v.reason,
        source: "quick",
        engineFlagged,
        engineMissReason: window.stripArabic ? window.stripArabic(v.engineMissReason || "") : (v.engineMissReason || ""),
        fallback: true,
      });
    }
  };

  const exportReport = () => {
    const rep = buildReport();
    if (!rep) return;
    if (reportAnalysis.status === "done") rep.aiVerdict = {
      verdict: reportAnalysis.verdict, reason: reportAnalysis.reason,
      engineFlagged: reportAnalysis.engineFlagged, engineMissReason: reportAnalysis.engineMissReason || "",
    };
    const blob = new Blob([JSON.stringify(rep, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `דוח-תקלה-קו-${rep.lineNumber}-${cityName}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // שליחת דוח תקלה למפתח במייל. מורידה קובץ JSON מפורט (קואורדינטות מלאות) *וגם*
  // פותחת טיוטת מייל מוכנה עם סיכום קריא — כך שגם בלי לצרף את הקובץ, המפתח מקבל
  // את כל מה שצריך כדי לאתר את הקטע ולבדוק למה המערכת לא סימנה אותו. (mailto אינו
  // יכול לצרף קובץ אוטומטית — לכן הקובץ יורד והמשתמש מתבקש לצרפו.)
  const DEV_EMAIL = "shlomihartman@gmail.com";
  const emailReport = () => {
    const rep = buildReport();
    if (!rep) return;
    const a = reportAnalysis;
    if (a.status === "done") rep.aiVerdict = {
      verdict: a.verdict, reason: a.reason,
      engineFlagged: a.engineFlagged, engineMissReason: a.engineMissReason || "",
    };
    // הורדת הקובץ המפורט לצירוף
    const blob = new Blob([JSON.stringify(rep, null, 2)], { type: "application/json" });
    const dl = document.createElement("a");
    dl.href = URL.createObjectURL(blob);
    dl.download = `דוח-תקלה-קו-${rep.lineNumber}-${cityName}.json`;
    dl.click();
    setTimeout(() => URL.revokeObjectURL(dl.href), 2000);
    // טיוטת מייל עם סיכום קריא
    const body = [
      "שלום,",
      "זוהתה תקלת-מסלול בקו תחבורה ציבורית שכלי \"קו באג\" לא סימן אוטומטית.",
      "",
      `עיר: ${rep.city}`,
      `קו: ${rep.lineNumber} — ${rep.direction}`,
      `קטע בעייתי: "${rep.fromStop ? rep.fromStop.name : "?"}" ← "${rep.toStop ? rep.toStop.name : "?"}"`,
      `מזהי תחנות (GTFS): ${rep.fromStop ? rep.fromStop.id : "?"} → ${rep.toStop ? rep.toStop.id : "?"}`,
      `תחנות בקטע: ${rep.stopsInSegment.map((s) => s.name).join(" ← ")}`,
      "",
      a.status === "done" ? `הכרעת AI: ${a.verdict}${a.reason ? " — " + a.reason : ""}` : "",
      a.status === "done" ? `סטטוס המערכת: ${a.engineFlagged ? "סימן את הקטע" : "לא סימן את הקטע"}` : "",
      a.engineMissReason ? `למה המערכת פספסה: ${a.engineMissReason}` : "",
      rep.userExplanation ? `הסבר המדווח: ${rep.userExplanation}` : "",
      "",
      `נקודות-קצה (lat,lng): ${rep.markedFromCoord.join(",")} ← ${rep.markedToCoord.join(",")}`,
      `מספר נקודות-מסלול בקטע: ${rep.routeCoordinates.length}`,
      "",
      "📎 הקובץ המפורט (קואורדינטות מלאות) הורד למכשיר — נא לצרף אותו למייל לפני השליחה.",
    ].filter((l) => l !== "").join("\n");
    const subject = `קו באג — תקלה בקו ${rep.lineNumber} (${rep.city})`;
    window.location.href = `mailto:${DEV_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const enterReport = () => {
    // "דווח על תקלה" צריך עיר טעונה. אם פתוחים על הדוח הארצי (בלי עיר) — טוענים
    // עיר-הדגמה כברירת-מחדל כדי שהמצב יעבוד (אפשר להעלות GTFS לעיר אחרת).
    if (!cityName) setCityName(D.cityNames[0] || "באר שבע");
    setReportMode(true);
    setActiveIdx(null);
    setCountryIssue(null);
    setReportLineNum(""); setReportVariant(0);
    setMarkFrom(null); setMarkTo(null);
    setReportText(""); setReportAnalysis({ status: "idle" });
  };
  const exitReport = () => { setReportMode(false); };

  React.useEffect(() => { setReportAnalysis({ status: "idle" }); }, [markFrom, markTo, reportLineNum, reportVariant]);

  return (
    <div className="app">
      <TopBar
        query={query} setQuery={setQuery} onSelect={selectCity} cityNames={D.cityNames}
        onUpload={() => { setJob(null); setUploadOpen(true); }}
        onInfo={() => setInfoOpen(true)}
        onReport={enterReport}
        onCountry={(c) => { setCityName(""); setCountryIssue(null); setCountryCity(c || null); }}
      />
      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} onProcess={processFile} onCancel={cancelJob} job={job} />
      <InfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
      <div className="body" style={{ "--panel-w": panelWidth + "px" }}>
        {reportMode && city ? (
          <ReportPanel
            city={city}
            lineNum={reportLineNum} setLineNum={setReportLineNum}
            variantIdx={reportVariant} setVariantIdx={setReportVariant}
            markFrom={markFrom} markTo={markTo} setMarkFrom={setMarkFrom} setMarkTo={setMarkTo}
            text={reportText} setText={setReportText}
            onAnalyze={analyzeReport} analysis={reportAnalysis}
            onExport={exportReport} onEmail={emailReport} onExit={exitReport}
          />
        ) : countryIssue ? (
          <CountryIssuePanel issue={countryIssue} onBack={() => setCountryIssue(null)} onClose={() => setCountryIssue(null)} />
        ) : city ? (
          <Panel city={city} activeIdx={activeIdx} setActiveIdx={setActiveIdx} aiReview={aiReview} />
        ) : (
          // ברירת-המחדל: הדוח הארצי *ישר בפאנל* (בלי חלון). חיפוש-עיר מצמצם אותו,
          // לחיצה על שורה מציגה על המפה. countryCity מגיע מחיפוש-העיר ב-TopBar.
          <CountryModal inline onPick={showCountryIssue} initialCity={countryCity} />
        )}
        <div className="col-resizer" onMouseDown={startResize} onTouchStart={startResize} title="גרור לשינוי רוחב הפאנל">
          <span className="cr-grip"></span>
        </div>
        <div className="map-wrap">
          <div id="map" ref={mapEl}></div>
          <div className="map-style">
            {Object.keys(BASEMAPS).map((k) => (
              <button
                key={k}
                className={"sbtn " + (basemap === k ? "on" : "")}
                onClick={() => setBasemap(k)}
              >
                {BASEMAPS[k].label}
              </button>
            ))}
          </div>
          <div className="map-legend">
            <div className="row"><span className="swatch normal"></span>מסלול הקו עם התקלה</div>
            <div className="row"><span className="swatch detour"></span>הקטע המיותר (עיקוף)</div>
            <div className="row"><span className="swatch alt"></span>הדרך הקצרה (קו להשוואה)</div>
            <div className="row"><span className="swatch opt"></span>הדרך הקצרה בכביש (ניווט)</div>
            <div className="row"><span className="swatch stop"></span>תחנה</div>
          </div>
          <div className="map-toggle">
            <button className={"chip " + (showLabels ? "on" : "")} onClick={() => setShowLabels((v) => !v)}>
              <span className="sw"></span>שמות תחנות
            </button>
            {city && (
              <button className="chip export" onClick={exportCity} title="הורדת נתוני כל העיר לקובץ לבדיקה">
                ⬇ ייצוא לבדיקה
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<RootSafe><KavBug /></RootSafe>);
