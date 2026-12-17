/* ===========================================================================
   קו באג — שכבת נתונים + מנוע זיהוי (דמו)
   מודל בסגנון GTFS: ערים → קווים → תחנות {id, name, lat, lng}.
   זיהוי שני סוגי "באגים":
     • פער   — מקטע ארוך ללא אף תחנה (סף ק"מ).
     • עיקוף — הקו עובר בין שתי תחנות משותפות בדרך ארוכה בהרבה מקו אחר
               שמחבר אותן ישירות → המקטע החורג מסומן.
   =========================================================================== */
(function () {
  "use strict";

  function haversine(a, b) {
    const R = 6371, toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // --- תחנות באר שבע (אובייקט אחד לכל תחנה; מזהה משותף בין קווים) ---
  const BS = {
    merkazit: { id: "bs_merkazit", name: "תחנה מרכזית", lat: 31.2435, lng: 34.7995 },
    gimel: { id: "bs_gimel", name: "שכונה ג'", lat: 31.2470, lng: 34.7920 },
    daled: { id: "bs_daled", name: "שכונה ד'", lat: 31.2440, lng: 34.7650 },
    vav: { id: "bs_vav", name: "שכונה ו'", lat: 31.2380, lng: 34.7800 },
    yaalef: { id: "bs_yaalef", name: 'שכונה י"א', lat: 31.2745, lng: 34.8105 },
    soroka: { id: "bs_soroka", name: "סורוקה", lat: 31.2585, lng: 34.8005 },
    bgu: { id: "bs_bgu", name: "אוניברסיטת בן-גוריון", lat: 31.2625, lng: 34.8005 },
    rakevet: { id: "bs_rakevet", name: "רכבת מרכז/אוניברסיטה", lat: 31.2620, lng: 34.7990 },
    ramotW: { id: "bs_ramotw", name: "רמות מערב", lat: 31.2840, lng: 34.8160 },
    ramot: { id: "bs_ramot", name: "רמות מרכז", lat: 31.2885, lng: 34.8230 },
    amek: { id: "bs_amek", name: "אזור תעשייה עמק שרה", lat: 31.2160, lng: 34.7955 },
    big: { id: "bs_big", name: "ביג באר שבע", lat: 31.2120, lng: 34.8120 },
    grand: { id: "bs_grand", name: "קניון גרנד", lat: 31.2510, lng: 34.7720 },
    neve: { id: "bs_neve", name: "נווה זאב", lat: 31.2300, lng: 34.7700 },
    omerIn: { id: "omer_in", name: "עומר — כניסה", lat: 31.2660, lng: 34.8430 },
    omerC: { id: "omer_ctr", name: "עומר — מרכז מסחרי", lat: 31.2700, lng: 34.8490 },
    meitarIn: { id: "meitar_in", name: "מיתר — כניסה", lat: 31.3185, lng: 34.9330 },
    meitarC: { id: "meitar_ctr", name: "מיתר — מרכז", lat: 31.3240, lng: 34.9395 },
  };

  const DAN = "#2b7a3d", METRO = "#9c27b0";

  const CITIES = {
    "באר שבע": {
      key: "beer-sheva",
      center: { lat: 31.252, lng: 34.81 },
      zoom: 12,
      lines: [
        // קו "יעיל" — מחבר מרכזית↔רמות בדרך הקצרה (משמש כעוגן השוואה)
        { number: "5", operator: "דן בדרום", color: DAN, name: "מרכזית ← רמות",
          stops: [BS.merkazit, BS.soroka, BS.bgu, BS.yaalef, BS.ramotW, BS.ramot] },
        // אותן תחנות קצה (מרכזית, רמות) אבל דרך עמק שרה — עיקוף ענק + פער
        { number: "13", operator: "דן בדרום", color: DAN, name: "מרכזית ← עמק שרה ← רמות",
          stops: [BS.merkazit, BS.gimel, BS.amek, BS.ramot] },
        // בין-עירוני למיתר — פער ארוך ללא תחנה
        { number: "462", operator: "מטרופולין", color: METRO, name: "באר שבע ← מיתר",
          stops: [BS.merkazit, BS.rakevet, BS.meitarIn, BS.meitarC] },
        // קו צפוף ותקין
        { number: "25", operator: "דן בדרום", color: DAN, name: "נווה זאב ← סורוקה",
          stops: [BS.neve, BS.vav, BS.gimel, BS.merkazit, BS.soroka] },
        // ביג ← עומר עם פער דרך עמק שרה
        { number: "55", operator: "מטרופולין", color: METRO, name: "ביג ← עמק שרה ← עומר",
          stops: [BS.big, BS.amek, BS.omerIn, BS.omerC] },
        // קו צפוף ותקין
        { number: "9", operator: "דן בדרום", color: DAN, name: "מרכזית ← גרנד ← נווה זאב",
          stops: [BS.merkazit, BS.grand, BS.daled, BS.neve] },
      ],
    },

    "אשדוד": {
      key: "ashdod",
      center: { lat: 31.8, lng: 34.65 },
      zoom: 12,
      lines: [
        { number: "7", operator: "אגד", color: "#1565c0", name: "סיטי ← רובע ט\"ז",
          stops: [
            { id: "ash_city", name: "סיטי", lat: 31.7920, lng: 34.6490 },
            { id: "ash_g", name: "רובע ג'", lat: 31.7980, lng: 34.6420 },
            { id: "ash_z", name: "רובע ז'", lat: 31.8060, lng: 34.6480 },
            { id: "ash_16", name: "רובע ט\"ז", lat: 31.8160, lng: 34.6550 },
          ] },
        { number: "16", operator: "אגד", color: "#1565c0", name: "מרכזית ← אזה\"ת צפוני",
          stops: [
            { id: "ash_mrk", name: "תחנה מרכזית", lat: 31.7900, lng: 34.6510 },
            { id: "ash_a", name: "רובע א'", lat: 31.7960, lng: 34.6560 },
            { id: "ash_ind", name: "אזור תעשייה צפוני", lat: 31.8350, lng: 34.6720 },
            { id: "ash_port", name: "נמל אשדוד", lat: 31.8230, lng: 34.6360 },
          ] },
        { number: "9", operator: "אגד", color: "#1565c0", name: "רובע י\"א ← מרינה",
          stops: [
            { id: "ash_11", name: "רובע י\"א", lat: 31.8090, lng: 34.6620 },
            { id: "ash_h", name: "רובע ח'", lat: 31.8030, lng: 34.6560 },
            { id: "ash_sq", name: "כיכר העיר", lat: 31.7960, lng: 34.6470 },
            { id: "ash_marina", name: "מרינה", lat: 31.7880, lng: 34.6380 },
          ] },
      ],
    },
  };

  // ---------------------------------------------------------------------------
  // מנוע זיהוי
  // ---------------------------------------------------------------------------
  const SEVRANK = { ok: 0, low: 1, medium: 2, high: 3 };
  const sevGap = (km) => (km >= 8 ? "high" : km >= 4 ? "medium" : "low");
  const sevDetour = (km) => (km >= 6 ? "high" : km >= 3 ? "medium" : "low");

  function buildLine(line) {
    const stops = line.stops;
    const cum = [0];
    const segments = [];
    const posById = {};
    const idset = {};
    let isLoop = false; // האם הקו חוזר לתחנה שכבר ביקר בה (לולאת שכונה)
    stops.forEach((s, i) => {
      if (posById[s.id] != null) isLoop = true;
      else posById[s.id] = i;
      idset[s.id] = true;
    });
    for (let i = 0; i < stops.length - 1; i++) {
      const dist = haversine(stops[i], stops[i + 1]);
      cum[i + 1] = cum[i] + dist;
      segments.push({ a: stops[i], b: stops[i + 1], dist, index: i, flags: {} });
    }
    return { ...line, stops, cum, segments, posById, idset, isLoop, hasShape: !!(line.shape && line.shape.length > 1), issues: [] };
  }

  // מאתר בקו O זוג מיקומים (bi של idX, bj של idY) שהם *עוקבים אמיתית בסדר
  // הנסיעה* — כלומר ההפרש בסדר התחנות הוא 1 (צמודות) או עד maxGap (תחנת-ביניים
  // אחת). סורק את *כל* המופעים של שתי התחנות (לא רק posById שמחזיק את הראשון
  // בלבד), ובוחר את הזוג בעל הפער המינימלי בסדר. כך קו מעגלי/הלוך-חזור שמבקר
  // תחנה פעמיים לא יזווג תחנה מתחילת המסלול עם תחנה מסופו. מחזיר {bi,bj,gap}
  // או null אם אין זוג עוקב אמיתי. מכבד כיוון (קדימה או אחורה) אך לא דילוג ארוך.
  function adjacentStopPair(O, idX, idY, maxGap) {
    const xs = [], ys = [];
    for (let i = 0; i < O.stops.length; i++) {
      if (O.stops[i].id === idX) xs.push(i);
      if (O.stops[i].id === idY) ys.push(i);
    }
    let best = null;
    for (const bi of xs) for (const bj of ys) {
      const gap = Math.abs(bj - bi);
      if (gap < 1 || gap > maxGap) continue; // חייב להיות עוקב, לא אותה תחנה ולא רחוק
      if (!best || gap < best.gap) best = { bi, bj, gap };
    }
    return best;
  }

  function polyLen(poly) {
    if (!poly || poly.length < 2) return 0;
    let d = 0;
    for (let i = 1; i < poly.length; i++)
      d += haversine({ lat: poly[i - 1][0], lng: poly[i - 1][1] },
                     { lat: poly[i][0], lng: poly[i][1] });
    return d;
  }

  // מחשב פעם אחת לכל קו (cache על האובייקט): אורך מצטבר לאורך ה-shape, ולכל
  // אורך-המסלול (לפי כביש) שקו L נוסע בין אינדקסי תחנות p,q — חיבור ישיר של
  // מרחקי-המקטע שכבר חושבו ב-snapStopsToShape (_roadDist) / applyRoadDistances
  // (roadCum). O(|p-q|) בלבד — בלי לסרוק את ה-shape בכל קריאה.
  function spanRoadKm(L, p, q) {
    const lo = Math.min(p, q), hi = Math.max(p, q);
    if (L.roadCum) return Math.abs(L.roadCum[hi] - L.roadCum[lo]);
    const rd = L._roadDist;
    if (rd) {
      let d = 0;
      for (let i = lo; i < hi; i++) d += rd[i] != null ? rd[i] : haversine(L.stops[i], L.stops[i + 1]);
      return d;
    }
    if (L.cum) return Math.abs(L.cum[hi] - L.cum[lo]);
    return haversine(L.stops[lo], L.stops[hi]);
  }

  // מרחק בין שתי תחנות של קו לפי shape_dist_traveled (ק"מ), או null אם חסר/לא עולה
  function gtfsSpanKm(L, p, q) {
    const a = L.stops[p] && L.stops[p].distM, b = L.stops[q] && L.stops[q].distM;
    if (a == null || b == null || a === "" || b === "" || !isFinite(+a) || !isFinite(+b) || +b < +a) return null;
    return (+b - +a) / 1000;
  }

  // עיקוף מיותר — השוואת קו אחד מול *כל* הקווים שמחברים את אותן שתי תחנות,
  // ושימוש בקצר שבהם כאמת-מידה (לא מול קו יחיד שרירותי).

  // בונה פוליגון מסלול של קו L בין תחנות p..q מהגאומטריה המדויקת (_geom)
  function pathBetween(L, p, q) {
    const lo = Math.min(p, q), hi = Math.max(p, q);
    if (L._geom) {
      const out = [];
      for (let s = lo; s < hi; s++) {
        const seg = L._geom[s];
        if (!seg || seg.length < 2) continue;
        for (const pt of seg) {
          const last = out[out.length - 1];
          if (!last || last[0] !== pt[0] || last[1] !== pt[1]) out.push(pt);
        }
      }
      if (out.length > 1) return out;
    }
    return L.stops.slice(lo, hi + 1).map((s) => [s.lat, s.lng]);
  }
  // דוגם פוליגון ל-~maxN נקודות (שומר ראש/זנב) — לקלט קומפקטי ל-AI.
  function downsample(poly, maxN) {
    if (!poly || poly.length <= maxN) return poly || [];
    const step = (poly.length - 1) / (maxN - 1);
    const out = [];
    for (let i = 0; i < maxN; i++) out.push(poly[Math.round(i * step)]);
    return out;
  }
  // בונה חבילת-גאומטריה לבוררות AI: פוליגון המסלול של הקו וקו-הייחוס בין שתי
  // התחנות (קואורדינטות אמיתיות, מעוגלות ל-6 ספרות), רשימת התחנות בסדר הנסיעה,
  // וכיוון הנסיעה (מתוך שם הקו). מאפשר ל-AI לנתח את המסלול עצמו — לא רק מספרים.
  // חילוץ כיוון הנסיעה מתוך שם הקו "מוצא<->יעד-עיר-index" — הצד הפעיל הוא היעד.
  function travelDirection(name) {
    if (!name) return "";
    const parts = String(name).split("<->");
    if (parts.length < 2) return name;
    const origin = parts[0].trim();
    let dest = parts[1].replace(/-\d+#?$/, "").trim();
    return `מ-${origin} אל ${dest}`;
  }
  function buildGeoDiag(L, p, q, O, allLines) {
    const round = (pt) => [+pt[0].toFixed(6), +pt[1].toFixed(6)];
    // מסלול הקו לפי _geom — נתיב הנסיעה המונוטוני (סדר הנסיעה האמיתי). זה משקף
    // נכון גם זרועות יציאה-וחזרה (שהצמדת idx-קרוב הייתה מקריסה), ומראה ל-AI את
    // הכביש שהאוטובוס באמת נוסע בו.
    const lineP = pathBetween(L, p, q).map(round);
    const aId = L.stops[p].id, bId = L.stops[q].id;
    // אוסף את *כל* הקווים האחרים שמשרתים את שתי התחנות (לא רק קו-ייחוס יחיד),
    // עם הגאומטריה שלהם בין אותן תחנות — כדי שה-AI ישווה את הקואורדינטות של
    // הקו הנבדק מול כמה קווים ויקבע אם המסלול באמת שונה.
    const baseNum = (n) => String(n).replace(/[^0-9].*$/, "");
    const refMap = new Map(); // מספר-קו -> הגרסה הקצרה ביותר (מדדים מנוקים מכפילות כיוון)
    for (const Oc of (allLines || (O ? [O] : []))) {
      if (Oc === L || baseNum(Oc.number) === baseNum(L.number)) continue;
      // אכיפת סדר-תחנות: רק קו שמחבר את A→B כתחנות עוקבות אמיתיות (לא תחנה
      // מתחילת המסלול מול תחנה מסופו עקב מופע כפול).
      const pair = adjacentStopPair(Oc, aId, bId, 5);
      if (!pair) continue;
      const rp = pair.bi, rq = pair.bj;
      const geo = pathBetween(Oc, Math.min(rp, rq), Math.max(rp, rq)).map(round);
      let len = 0;
      for (let i = 1; i < geo.length; i++) {
        const dy = geo[i][0] - geo[i - 1][0], dx = (geo[i][1] - geo[i - 1][1]) * Math.cos(geo[i][0] * Math.PI / 180);
        len += Math.sqrt(dy * dy + dx * dx);
      }
      const lo = Math.min(rp, rq), hi = Math.max(rp, rq);
      // תחנה נחשבת "משורתת ע"י קו-הייחוס במקטע הזה" רק אם המופע שלה נופל *בתוך
      // טווח האינדקסים הכרונולוגי* של זוג-העוקבות (lo..hi) — לא מופע מקרי
      // בחלק אחר של המסלול (posById הישן תפס את הראשון בלבד והטעה את ה-AI).
      const refIdInRange = new Set();
      for (let i = lo; i <= hi; i++) refIdInRange.add(Oc.stops[i].id);
      const served = [];
      for (let i = p; i <= q; i++) if (refIdInRange.has(L.stops[i].id)) served.push(L.stops[i].name);
      const prev = refMap.get(String(Oc.number));
      if (!prev || len < prev.len) refMap.set(String(Oc.number), {
        number: Oc.number, geometry: downsample(geo, 30), servesStops: served, len,
        refFrom: lo, refTo: hi, refGap: hi - lo,
        refFromName: Oc.stops[lo].name, refToName: Oc.stops[hi].name,
      });
    }
    const refLines = [...refMap.values()].sort((a, b) => a.len - b.len).slice(0, 6).map(({ len, ...r }) => r);
    const stops = [];
    for (let i = p; i <= q; i++) {
      const s = L.stops[i];
      const servedBy = [...new Set((allLines || []).filter((Oc) => Oc !== L && baseNum(Oc.number) !== baseNum(L.number) && Oc.posById[s.id] != null).map((Oc) => String(Oc.number)))];
      stops.push({ name: s.name, lat: +s.lat.toFixed(6), lng: +s.lng.toFixed(6), servedByOtherLines: servedBy });
    }
    return {
      lineGeometry: downsample(lineP, 40),
      refLines,
      stopsInTravelOrder: stops,
      headsign: travelDirection(L.name),
    };
  }

  // אגרגציה לכל קו — מיון, חישוב גרוע ביותר, ספירות, חומרה (עיקופים + סיבובים)
  function finalizeLine(L) {
    L.issues.sort((a, b) => b.km - a.km);
    L.worst = L.issues[0] || null;
    L.wasted = L.issues.reduce((s, x) => s + x.km, 0);
    L.gapCount = 0;
    L.detourCount = L.issues.filter((x) => x.type === "detour").length;
    L.loopCount = L.issues.filter((x) => x.type === "loop" || x.type === "selfloop").length;
    L.spurCount = L.issues.filter((x) => x.type === "spur").length;
    L.redundantCount = L.issues.length;
    L.severity = L.issues.reduce((sv, x) => (SEVRANK[x.severity] > SEVRANK[sv] ? x.severity : sv), "ok");
  }

  // ===========================================================================
  // גלאי מאוחד — הצלבה בין קווים (Cross-Reference)
  // ---------------------------------------------------------------------------
  // עיקרון: סורקים כל מקטע של שתי תחנות עוקבות X→Y בקו הנבדק (A), ומחפשים קו
  // ייחוס (B) שמחבר את אותן שתי תחנות מקומית. משווים את אורך-המסלול ש-A עושה
  // ב-shape שלו בין X ל-Y מול אורך-המסלול שהחלופה ה*קצרה ביותר* עושה בין אותן
  // תחנות. ההכרעה *יחסית בלבד* — אין שום סף אבסולוטי במטרים. אם A ארוך משמעותית
  // מהחלופה (יחס ≥ XREF_RATIO) — זהו חשד: קו B הוא "הוכחה מהשטח" שהכביש פתוח
  // וישר, ובכל זאת A מתפתל/מעקף שם — כמעט בוודאות באג ב-shape של ה-GTFS.
  // אם אף קו אחר לא מחבר את X→Y — אין הוכחה, ואין חשד מהגלאי הזה.
  // נדיב במכוון; הבוררות האוטומטית של ה-AI מסננת רעש מאמיתי.
  // ===========================================================================
  const XREF_RATIO = 1.35; // כמה (יחסית) A ארוך מהחלופה הקצרה כדי להיחשב חשד
  // שער 1 (בזבוז אפס) ברמת הגלאי: מקטע שבו הבזבוז נטו נמוך מרצפת-הרעש הזו
  // (במטרים) הוא רעש דגימה גיאומטרי / מיקום רציפים — לא ייווצר עליו "באג" כלל,
  // כדי שלעולם לא יוצג עיקוף של "0.0 ק"מ".
  const NOISE_FLOOR_KM = 0.06; // 60 מ' — מתחת לזה: כיסוי לגיטימי, לא עיקוף
  // שער 0 (נקודת מוצא משותפת): קו-ייחוס שתחנת-המוצא שלו רחוקה מתחנת-המוצא של
  // הקו הנבדק מעבר לטווח הזה אינו רלוונטי גיאוגרפית — אסור להשוות מולו.
  const ORIGIN_MAX_KM = 10; // טווח קרבה מרבי בין נקודות המוצא של שני הקווים
  // שער ארטיפקט-הצמדה (כיוון 1): אם ההצמדה המונוטונית של תחנה "נתקעה" מוקדם על
  // חצייה-עצמית של ה-shape (ה-along שלה קטן בהרבה מהנקודה הקרובה-באמת,
  // gnearAlong), המקטע סביבה מנופח לכל הלולאה ואינו אמין. סף הפער (בק"מ) שמעליו
  // מדלגים על המקטע.
  const SNAP_STUCK_KM = 0.3;
  // שער ארטיפקט-הצמדה (כיוון 2): הכיוון ההפוך (along גדול בהרבה מ-gnearAlong)
  // אינו ניתן לפסילה לפי גודל-הפער בלבד — קווים תקינים לגמרי (למשל shape שעובר
  // פעמיים ליד אותו רחוב) מראים אותו פער בלי שום בעיית-מדידה. הבדיקה האמינה כאן
  // ישירה: המרחק (בק"מ) בין נקודת-ההטלה (proj — הנקודה שממנה בפועל נמדד המקטע)
  // למיקום *האמיתי* של התחנה (מ-GTFS). סף המרחק שמעליו מדלגים על המקטע.
  const SNAP_PROJ_GAP_KM = 0.1;
  // שער כיווניות (Directional Gate): סטייה מרבית בין וקטור-הכניסה למקטע של הקו
  // הנבדק לזה של קו-הייחוס. ≥30° (APPROACH_MAX_DEG) — הקווים מגיעים למקטע
  // ממסלול/רחוב שונה, אינם אלטרנטיבה אמיתית; יחס-המרחקים ביניהם חסר משמעות
  // (תמרון גישה לגיטימי לצומת). זהה לסף שבהכרעה ב-components.jsx.
  const APPROACH_MAX_DEG = 30;

  // אורך הפוליגון ה*מצויר* של קו L בין אינדקסי תחנות a..b — סכום אורכי מקטעי
  // ה-_geom, *זהה בדיוק* ל-geomRange שב-app.jsx שצובע את המפה. קריטי שההחלטה
  // (מי עיקוף) תימדד מאותה גאומטריה שמציירים — אחרת קו יכול להימדד "קצר"
  // (לפי roadCum, שעלול להתקצר במקטע בעייתי) אך להיות מצויר "לולאה ארוכה",
  // וכך קו ישר ייחשב בטעות לעיקוף מול קו שמתפתל. נפילה ל-spanRoadKm אם אין _geom.
  function drawnKm(L, a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (!L._geom) return spanRoadKm(L, lo, hi);
    let d = 0;
    for (let s = lo; s < hi; s++) {
      const g = L._geom[s];
      if (!g || g.length < 2) continue;
      for (let j = 1; j < g.length; j++) {
        const dy = g[j][0] - g[j - 1][0];
        const dx = (g[j][1] - g[j - 1][1]) * Math.cos(g[j][0] * Math.PI / 180);
        d += Math.sqrt(dy * dy + dx * dx) * 111.32;
      }
    }
    return d || spanRoadKm(L, lo, hi);
  }

  // מדידת "התקדמות-קדימה נטו" של מקטע הקו הנבדק בין שתי תחנות עוקבות a→b, לאורך
  // ציר A→B, וזיהוי האם המקטע *נסוג מאחורי תחנת-המוצא* (turnaround). מחזיר
  // { fwdKm, behind } כאשר behind=true אם המקטע יורד מתחת ל-~-8% מאורך הציר —
  // כלומר הקו נוסע פיזית מאחורי הנקודה שבה התחיל. תמרון כזה הוא לולאת-היפוך
  // בתחנת-קצה (כמו קו 24 בתחנת הר הרצל: שתי תחנות בשם זהה, הקו מסתובב), *לא*
  // עיקוף-מסלול. במקרה כזה אורך-הפוליגון הגולמי (drawnKm) סופר את כל לולאת-
  // ההיפוך ומנפח את היחס; ה-fwdKm (ההתקדמות המונוטונית בלבד) הוא המידה ההוגנת.
  // עיקוף-קדימה אמיתי (לרוחב או הלוך-חזור בין התחנות) נשאר עם behind=false ואינו
  // מושפע — שכן הוא לעולם אינו עובר מאחורי תחנת-המוצא.
  function forwardKm(L, a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    if (!L._geom) return null;
    const pts = [];
    for (let s = lo; s < hi; s++) {
      const g = L._geom[s];
      if (!g || g.length < 2) continue;
      for (const p of g) {
        const last = pts[pts.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
      }
    }
    if (pts.length < 2) return null;
    const A = pts[0], B = pts[pts.length - 1];
    const ux = B[0] - A[0], uy = (B[1] - A[1]) * Math.cos(A[0] * Math.PI / 180);
    const uu = ux * ux + uy * uy;
    if (uu < 1e-12) return null;
    const tOf = (p) => {
      const px = p[0] - A[0], py = (p[1] - A[1]) * Math.cos(A[0] * Math.PI / 180);
      return (px * ux + py * uy) / uu;
    };
    const segKm = (p, q) => {
      const dy = q[0] - p[0], dx = (q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180);
      return Math.sqrt(dy * dy + dx * dx) * 111.32;
    };
    let frontier = tOf(pts[0]), fwd = 0, minT = 0;
    for (let i = 1; i < pts.length; i++) {
      const ti = tOf(pts[i]);
      if (ti < minT) minT = ti;
      if (ti > frontier) { fwd += segKm(pts[i - 1], pts[i]); frontier = ti; }
    }
    return { fwdKm: fwd, behind: minT < -0.08 };
  }

  // מאפיין "תמרון-קצה": מודד שני סימנים גאומטריים של מקטע הקו הנבדק a→b ביחס
  // לקו-הייחוס O (בין refBi..refBj), על ציר A→B המשותף:
  //   backFrontierKm — הנסיגה-לאחור המקסימלית *אחרי* התקדמות-קדימה (frontier−t,
  //                    כש-t חיובי) במטרים-לאורך-הציר. הלוך-חזור אמיתי = ערך גדול;
  //                    תמרון יציאה/היפוך ליד תחנה = זעיר.
  //   latExtraKm     — כמה הקו הנבדק סוטה הצידה מהציר *מעבר* לסטיית קו-הייחוס.
  //                    אם הוא עוקב אחר אותו כביש מתפתל כמו הייחוס → ≈0 (אין
  //                    עיקוף-צד); אם סוטה הרבה יותר → עיקוף-צד אמיתי.
  // מחזיר null אם אין גאומטריה. (הסף להכרעה נקבע במקום-הקריאה.)
  function terminalManeuver(L, ti, O, rbi, rbj) {
    const g = (function () {
      const lo = ti, hi = ti + 1, pts = [];
      const seg = L._geom && L._geom[lo];
      if (!seg || seg.length < 2) return null;
      for (const p of seg) {
        const last = pts[pts.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
      }
      return pts.length >= 2 ? pts : null;
    })();
    if (!g) return null;
    const A = g[0], B = g[g.length - 1];
    const cosLat = Math.cos(A[0] * Math.PI / 180);
    const ux = B[0] - A[0], uy = (B[1] - A[1]) * cosLat;
    const uu = ux * ux + uy * uy;
    if (uu < 1e-12) return null;
    const KM = 111.32;
    const crowKm = Math.sqrt(uu) * KM;
    const tOf = (p) => {
      const px = p[0] - A[0], py = (p[1] - A[1]) * cosLat;
      return (px * ux + py * uy) / uu;
    };
    const latKmOf = (p) => {
      const t = tOf(p);
      const projLat = A[0] + t * (B[0] - A[0]);
      const projLng = A[1] + t * (B[1] - A[1]);
      const dy = (p[0] - projLat), dx = (p[1] - projLng) * cosLat;
      return Math.sqrt(dy * dy + dx * dx) * KM;
    };
    // backFrontier + סטיית-צד של הקו הנבדק
    let frontier = 0, backFrontKm = 0, latTested = 0;
    for (const p of g) {
      const t = tOf(p);
      if (t > frontier) frontier = t;
      if (t > 0) { const drop = (frontier - t) * crowKm; if (drop > backFrontKm) backFrontKm = drop; }
      const lt = latKmOf(p); if (lt > latTested) latTested = lt;
    }
    // סטיית-צד של קו-הייחוס על אותו ציר (מאותה גאומטריית-כביש)
    let latRef = 0;
    if (O && O._geom) {
      const lo = Math.min(rbi, rbj), hi = Math.max(rbi, rbj);
      for (let s = lo; s < hi; s++) {
        const seg = O._geom[s];
        if (!seg) continue;
        for (const p of seg) { const lt = latKmOf(p); if (lt > latRef) latRef = lt; }
      }
    }
    return { backFrontierKm: backFrontKm, latExtraKm: latTested - latRef };
  }

  // הפרש זווית-הגעה (במעלות) בין הקו הנבדק (כניסתו לתחנה באינדקס p) לבין קו-ייחוס
  // O (כניסתו לתחנת-המוצא של מקטע-הייחוס, אינדקס refLo). >90° = הקווים מגיעים
  // למקטע מצירים/כיוונים שונים — קו-הייחוס אינו אלטרנטיבה תחבורתית לגיטימית.
  // מקור-אמת יחיד: גם בחירת קו-הייחוס וגם הדיאגנוסטיקה משתמשות בו.
  function approachAngleDiffAt(L, p, O, refLo) {
    const tP = p - 1 >= 0 ? L.stops[p - 1] : null, tF = L.stops[p];
    const rP = refLo - 1 >= 0 ? O.stops[refLo - 1] : null, rF = O.stops[refLo];
    if (!tP || !tF || !rP || !rF) return null;
    const ang = (a, b) => {
      const dy = b.lat - a.lat, dx = (b.lng - a.lng) * Math.cos(a.lat * Math.PI / 180);
      return Math.atan2(dy, dx) * 180 / Math.PI;
    };
    let diff = Math.abs(ang(tP, tF) - ang(rP, rF)) % 360;
    if (diff > 180) diff = 360 - diff;
    return Math.round(diff);
  }

  // עיקוף נמדד תמיד ומוצג תמיד — אין שום חסימת קילומטראז' עיוורת. ההכרעה אם
  // מדובר בתמרון מקומי (כיכר) או עיקוף אמיתי נעשית ע"י ה-AI לפי הגאומטריה
  // וסדר התחנות, לא ע"י פילטר מספרי שמסתיר נתונים.
  function detectCrossRef(lines) {
    const baseNum = (n) => String(n).replace(/[^0-9].*$/, "");
    for (const L of lines) {
      L.issues = [];
      for (const s of L.segments) { s.flags = {}; s._excess = 0; s._ref = null; s._refKm = 0; }
    }
    // אינדקס תחנה→קווים (רק קווים עם shape) — כדי לא לסרוק את כל הקווים לכל מקטע.
    const servedBy = new Map();
    for (const O of lines) {
      if (!O.hasShape) continue;
      for (const s of O.stops) {
        let arr = servedBy.get(s.id);
        if (!arr) { arr = []; servedBy.set(s.id, arr); }
        arr.push(O);
      }
    }
    for (const L of lines) {
      const found = [];
      // (1) מקטע ממוקד: שתי תחנות עוקבות X→Y בקו הנבדק (רק אם יש shape להשוואה)
      if (L.hasShape) for (let i = 0; i < L.stops.length - 1; i++) {
        const X = L.stops[i], Y = L.stops[i + 1];
        const roadA = drawnKm(L, i, i + 1);          // אורך ה*מצויר* של הקו הנבדק
        if (!(roadA > 0)) continue;
        // שער היפוך-סדר (לולאה חוצה-עצמה): אם המיקום הגלובלי של תחנה Y על ה-shape
        // נמצא *לפני* זה של X (אף שסדר-הנסיעה הוא X→Y), ה-shape חוצה את עצמו כאן
        // ושתי התחנות יושבות עליו בסדר הפוך — אשכול תחנות צפוף על אותו רחוב בקו
        // מעגלי. במצב כזה ההצמדה המונוטונית נאלצת לקפוץ קדימה סביב הלולאה כדי
        // להגיע ל-Y, וכך roadA מנופח לכל היקף הלולאה (היה הבאג בקו 465/469: תחנות
        // 8,9,10 על "הרב פנחס לוין" בסדר-shape הפוך → מקטע 8→9 נמדד 555מ' במקום
        // ~200מ'). מקטע כזה אינו אמין למדידת-עיקוף — מדלגים.
        // (תחנה שהוצמדה לפי shape_dist_traveled — gnear ריק — לא עוברת את שערי ההצמדה האלה.)
        if (L._snap && L._snap[i] && L._snap[i + 1] && L._snap[i].gnear != null &&
            L._snap[i + 1].gnear != null && L._snap[i + 1].gnear < L._snap[i].gnear) continue;
        // שער ארטיפקט-הצמדה. שני כיוונים, שני מבחנים — לא ניתן לאחד לבדיקה
        // סימטרית אחת (נבדק אמפירית על סריקה ארצית מלאה, ראה השוואה למטה):
        // (1) "נתקעה מוקדם" (קו 90 בצפת: "קניון/הגליל" נתקעה ב-along 5.0 במקום
        //     10.5) — proj עצמו יוצא קרוב לתחנה (חלק מלולאה שעוברת ליד פעמיים),
        //     כך שרק גודל-הפער מול gnearAlong (לכיוון הזה) חושף את התקלה.
        // (2) "עברה רחוק מדי" (קווים 34/36 ב"דליה", קו 97 ב"זמיר") — לכיוון ההפוך
        //     גודל-הפער מול gnearAlong *אינו* אמין: קווים תקינים לגמרי (62/29/
        //     29א/54) מראים פער-gnearAlong גדול באותו כיוון בלי שום בעיה בפועל.
        //     המבחן האמין כאן הוא ישיר — המרחק (ק"מ) בין proj (הנקודה שממנה
        //     בפועל נמדד המקטע) למיקום *האמיתי* של התחנה (מ-GTFS): תקלות אמיתיות
        //     יוצאות ≥128מ', מקטעים תקינים ≤39מ' — הפרדה נקייה, סף 100מ' באמצע.
        // מדלגים אם אחד משני המבחנים נופל.
        {
          const A = L._snap && L._snap[i], B = L._snap && L._snap[i + 1];
          if ((A && A.gnearAlong != null && A.gnearAlong - A.along > SNAP_STUCK_KM) ||
              (B && B.gnearAlong != null && B.gnearAlong - B.along > SNAP_STUCK_KM)) continue;
          const projGapKm = (P, st) => (P && P.proj) ? haversine({ lat: P.proj[0], lng: P.proj[1] }, st) : 0;
          if (projGapKm(A, X) > SNAP_PROJ_GAP_KM || projGapKm(B, Y) > SNAP_PROJ_GAP_KM) continue;
        }
        // מדידת התקדמות-קדימה נטו וזיהוי נסיגה-מאחורי-המוצא (turnaround). משמש
        // בהמשך — אחרי בחירת קו-הייחוס — כדי לסנן לולאת-היפוך בתחנת-קצה.
        const fwd = forwardKm(L, i, i + 1);
        // (2) קו-ייחוס: מבין הקווים שעוצרים ב-X, מי שגם עוצר ב-Y מקומית.
        //     אמת-המידה = הקצר שבכולם (ההוכחה החזקה ביותר שהכביש ישר).
        const cands = servedBy.get(X.id);
        if (!cands) continue;                        // אף קו לא עוצר ב-X → אין הוכחה
        // בחירת קו-ייחוס *הוגנת*, לא "נוחה מתמטית". סורקים את כל המועמדים ומפרידים
        // אותם לפי שער-הכיווניות: וקטור-הכניסה למקטע (תחנה-קודמת→A) חייב להיות
        // דומה (סטייה ≤45°) לזה של הקו הנבדק. רק קו שנכנס למקטע מאותו כיוון רחוב
        // הוא אלטרנטיבה אמיתית — "תואם". קו שמגיע מרחוב/כיוון אחר (>45°) הוא
        // *תמרון גישה שונה*, יחס-המרחקים מולו חסר משמעות; נשמר רק כגיבוי-אחרון
        // כדי שה-UI יוכל להסביר למה אין השוואה, ולא יוצג כעיקוף.
        let best = null, bestAlt = null;
        for (const O of cands) {
          if (O === L || baseNum(O.number) === baseNum(L.number)) continue;
          // אכיפת סדר-תחנות קשיחה: קו-הייחוס חייב לחבר את X→Y כתחנות *עוקבות
          // אמיתיות* בסדר הנסיעה שלו (פער של מקטע אחד, ולכל היותר תחנת-ביניים אחת).
          const pair = adjacentStopPair(O, X.id, Y.id, 5);
          if (!pair) continue;                       // לא עוקבות בקו-הייחוס → לא רלוונטי
          // שער 0 — נקודת מוצא משותפת: קו-ייחוס שיוצא מנקודת מוצא רחוקה מדי אינו
          // על אותו ציר-מוצא — קו זר, אסור להשוות (מונע המצאת עיקופים, כמו 35↔333).
          if (L.stops[0] && O.stops[0] && haversine(L.stops[0], O.stops[0]) > ORIGIN_MAX_KM) continue;
          const roadB = drawnKm(O, pair.bi, pair.bj); // אורך ה*מצויר* של קו-הייחוס
          if (!(roadB > 0)) continue;
          // שער גאומטריה-אמיתית של קו-הייחוס: כדי לשמש "הוכחה שהכביש פתוח וישר",
          // לקו-הייחוס חייבת להיות גאומטריית-כביש *ממשית* במקטע — לא קו-ישר מנוון.
          // מקטע _geom בן ≤2 קודקודים (שאורכו ≈ הקו האווירי בין התחנות) פירושו
          // שאין לקו-הייחוס נתוני-shape כאן (הצמדה שקרסה / shape דליל), ואז roadB
          // הוא סתם המרחק האווירי — והשוואת קו-נבדק על כביש אמיתי מולו מייצרת
          // עיקוף-שווא. קריטי בקווים *מעגליים* שה-shape שלהם חוצה את עצמו וההצמדה
          // פר-מקטע מעורפלת (היה הבאג ב-218/218א/273 מול 207, וכן ב-992).
          const refLoSeg = Math.min(pair.bi, pair.bj);
          const refSegGeom = O._geom && O._geom[refLoSeg];
          const refCrow = haversine(O.stops[pair.bi], O.stops[pair.bj]);
          const refDegenerate = (!refSegGeom || refSegGeom.length < 3) && roadB <= refCrow * 1.06;
          if (refDegenerate) continue; // אין גאומטריית-כביש אמיתית → אינו ראיה
          // שער כיווניות: סטיית וקטור-הכניסה (<30°=תואם) *וגם* פער התחנה-הקודמת
          // ≤300 מ' (אותו ציר-כניסה). אם הסטייה ≥30° או שהתחנה-הקודמת רחוקה
          // >300 מ' — הקו נכנס למקטע ממסלול/רחוב אחר ⇒ גיבוי-אחרון בלבד, לא תואם.
          const ang = approachAngleDiffAt(L, i, O, Math.min(pair.bi, pair.bj));
          const rLo = Math.min(pair.bi, pair.bj);
          const tPrev = i - 1 >= 0 ? L.stops[i - 1] : null;
          const rPrev = rLo - 1 >= 0 ? O.stops[rLo - 1] : null;
          const prevGap = (tPrev && rPrev) ? haversine(tPrev, rPrev) : null;
          const farPrev = prevGap != null && prevGap > 0.3; // 300 מ'
          // כיוון-נסיעה הפוך: קו-הייחוס עובר X→Y בסדר-נסיעה הפוך (bj<bi) — הוא נוסע
          // Y→X, כיוון מנוגד. אינו אלטרנטיבה תקפה בכיוון הנבדק (רחובות חד-סטריים),
          // ולכן אינו "תואם". נשמר רק כגיבוי-אחרון כדי שה-UI יסביר "לא ניתן להשוואה".
          const reversed = pair.bj < pair.bi;
          const compatible = !reversed && (ang == null || ang < APPROACH_MAX_DEG) && !farPrev;
          const cand = { O, roadB, bi: pair.bi, bj: pair.bj, ang };
          if (compatible) {
            if (!best || roadB < best.roadB) best = cand;       // תואם-כיווניות — עדיפות
          } else {
            if (!bestAlt || roadB < bestAlt.roadB) bestAlt = cand; // כיוון/ציר שונה — גיבוי
          }
        }
        // מעדיפים תמיד קו-ייחוס תואם-כיווניות. אם קיים *רק* קו מכיוון שונה,
        // עדיין מייצרים רשומה — אך שער-הכיווניות בהכרעה יסמן 'לא ניתן להשוואה /
        // תמרון גישה לגיטימי', ולא יוצג עיקוף על בסיס מרחק בלבד.
        const chosen = best || bestAlt;
        if (!chosen) continue;                       // אין חלופה → אין הוכחה → אין חשד
        // שער תמרון-קצה (יציאת-מסוף / לולאת-היפוך) — מסנן עודף תפעולי ליד תחנה.
        if (fwd && fwd.behind && chosen) {
          // מבחין עודף שמקורו תמרון תפעולי ליד תחנה (יציאת-מסוף / לולאת-היפוך
          // בתחנת-קצה) מעיקוף אמיתי, בלי תלות בשמות-תחנות. שני סימנים גאומטריים
          // מול קו-הייחוס: backFrontier (נסיגה אחרי התקדמות — הלוך-חזור) ו-latExtra
          // (סטיית-צד מעבר לזו של הייחוס). שניהם זעירים ⇒ כל ה"עודף" תמרון-קצה.
          // קו 34: backFront 33מ', latExtra 5מ' → דילוג. קו 140/64/36: backFront
          // 214–587מ' → נשמרים. דורש גם fwd.behind (נסיגה מאחורי תחנת-המוצא).
          const tm = terminalManeuver(L, i, chosen.O, chosen.bi, chosen.bj);
          if (tm && tm.backFrontierKm < 0.15 && tm.latExtraKm < 0.09) continue;
        }
        // האם נבחר *רק* קו מכיוון-כניסה שונה (אין ולו תאום-כיווניות אחד)? אם כן,
        // אין בסיס להשוואת מרחק — שער-הכיווניות בהכרעה יסמן 'תמרון גישה לגיטימי'.
        const approachIncompatible = !best && !!bestAlt;
        // (3) השוואת חלופות יחסית טהורה — מי קצר ומי מתפתל בין אותן שתי תחנות.
        //     שתי המידות נמדדות מאותה גאומטריה שמציירים (drawnKm), כך שהקו
        //     המסומן הוא *תמיד* הארוך-בפועל על המפה — לעולם לא היפוך.
        const ratio = roadA / chosen.roadB;
        if (ratio < XREF_RATIO) continue;            // הנבדק לא ארוך משמעותית → תקין
        if (!(roadA > chosen.roadB)) continue;       // משמר אנטי-היפוך מפורש
        // שער 1 — בזבוז אפס/רעש: בזבוז נטו מתחת לרצפת-הרעש = כיסוי לגיטימי,
        // לא ייווצר עליו באג (מונע תצוגת "0.0 ק"מ עיקוף").
        if ((roadA - chosen.roadB) < NOISE_FLOOR_KM) continue;
        found.push({ i, excess: roadA - chosen.roadB, ratio, roadA, roadB: chosen.roadB, ref: chosen.O, refBi: chosen.bi, refBj: chosen.bj, approachIncompatible });
      }
      // הגדולים תחילה; מקטעים בודדים — לא חוסמים זה את זה
      found.sort((a, b) => b.excess - a.excess);
      for (const f of found) {
        const p = f.i, q = f.i + 1;
        if (L.segments[p]) L.segments[p].flags.detour = true;
        L.issues.push({
          type: "detour", km: f.excess,
          from: L.stops[p], to: L.stops[q], segIdx: [p],
          refNumber: f.ref.number, refKm: f.roadB, longKm: f.roadA,
          refSegIdx: [f.refBi, f.refBj],
          // גאומטריית קו-הייחוס (הקו שמולו משווים) בין שתי התחנות — לציור הירוק.
          // נבנית מה-shape ה*גולמי* של קו-הייחוס, חתוך בין נקודות-ההטלה של שתי
          // התחנות (refBi, refBj) — בדיוק כמו שמצב "דיווח על תקלה" מצייר את ה-shape
          // המלא. כך הירוק תמיד עוקב אחרי הכביש האמיתי ולעולם אינו "מרחף":
          // לא מסתמכים על מקטע _geom בודד, שעלול לצאת מנוון (2 נקודות בקו-ישר)
          // כשהצמדת-התחנות יוצאת לא-מונוטונית בקו בין-עירוני (היה הבאג בקו 992,
          // שם _geom[21] של קו-הייחוס היה מקטע-ישר מנוון אף שה-shape מלא ותקין).
          refGeom: (function () {
            const RL = f.ref;
            if (!RL.shape || RL.shape.length < 2 || !RL._snap) return null;
            let A = RL._snap[f.refBi], B = RL._snap[f.refBj];
            if (!A || !B) return null;
            if (B.along < A.along) { const t = A; A = B; B = t; } // לפי סדר ה-shape
            const out = [A.proj];
            for (let i = A.seg + 1; i <= B.seg; i++) {
              const pt = [RL.shape[i][0], RL.shape[i][1]];
              const last = out[out.length - 1];
              if (!last || last[0] !== pt[0] || last[1] !== pt[1]) out.push(pt);
            }
            const last = out[out.length - 1];
            if (!last || last[0] !== B.proj[0] || last[1] !== B.proj[1]) out.push(B.proj);
            return out.length > 1 ? out : null;
          })(),
          refColor: f.ref.color,
          severity: sevDetour(f.excess),
          diag: Object.assign({
            kind: "detour", lineNumber: L.number, lineName: L.name,
            fromName: L.stops[p].name, toName: L.stops[q].name,
            // אינדקסים כרונולוגיים מפורשים (מ-adjacentStopPair) — כדי שה-AI
            // יידע שמדובר בתחנות *עוקבות* ולא בקצוות-מסלול רחוקים.
            testedSequence: { from: p, to: q, fromName: L.stops[p].name, toName: L.stops[q].name },
            referenceSequence: { from: f.refBi, to: f.refBj, gap: Math.abs(f.refBj - f.refBi),
              fromName: f.ref.stops[f.refBi] && f.ref.stops[f.refBi].name,
              toName: f.ref.stops[f.refBj] && f.ref.stops[f.refBj].name },
            // האם קו-הייחוס נמצא ב*תחנת-קצה* שלו במקטע הזה (מתחיל/מסתיים בו): אם
            // המופע ב-refBi/refBj הוא התחנה הראשונה (0) או האחרונה ברצף הנסיעה של
            // קו-הייחוס — הוא יוצא/מסיים שם, ואינו "מסדרון מעבר" תקף להשוואה. קו
            // שמתחיל בתחנה עושה קפיצה ישירה קצרה, בעוד הקו הנבדק עשוי לבצע לולאת-
            // שירות לגיטימית באמצע מסלולו (כמו קו 174 מול קו 171 שמוצאו שם).
            refIsTerminus: (Math.min(f.refBi, f.refBj) === 0) ||
              (Math.max(f.refBi, f.refBj) === f.ref.stops.length - 1),
            // תחנות-הסמך (קודמת/באה) של שני הקווים — כדי שה-AI יזהה אם הקו
            // הנבדק מגיע למקטע מ*כיוון אחר* מקו-הייחוס (תמרון גישה לצומת/כיכר).
            testedPrev: p - 1 >= 0 ? L.stops[p - 1].name : null,
            testedNext: q + 1 < L.stops.length ? L.stops[q + 1].name : null,
            refPrev: (() => { const lo = Math.min(f.refBi, f.refBj); return lo - 1 >= 0 ? f.ref.stops[lo - 1].name : null; })(),
            refNext: (() => { const hi = Math.max(f.refBi, f.refBj); return hi + 1 < f.ref.stops.length ? f.ref.stops[hi + 1].name : null; })(),
            differentApproach: (() => {
              const tPrev = p - 1 >= 0 ? L.stops[p - 1].id : null;
              const lo = Math.min(f.refBi, f.refBj);
              const rPrev = lo - 1 >= 0 ? f.ref.stops[lo - 1].id : null;
              return tPrev != null && rPrev != null && tPrev !== rPrev;
            })(),
            // מרחק גיאוגרפי בין התחנה-הקודמת של הקו הנבדק לתחנה-הקודמת של קו-הייחוס
            // (ק"מ). זהו מדד ה*ציר-כניסה*: גדול → הקווים מגיעים למקטע מצירים שונים
            // לחלוטין (כמו "יהושע ייבין" מול "נפתלי הרץ אימבר") ⇒ השוואה לא תקפה.
            // מעל 300 מ' = פסילה קשיחה: אסור לסווג עיקוף.
            prevApproachGapKm: (() => {
              const tPrev = p - 1 >= 0 ? L.stops[p - 1] : null;
              const lo = Math.min(f.refBi, f.refBj);
              const rPrev = lo - 1 >= 0 ? f.ref.stops[lo - 1] : null;
              return (tPrev && rPrev) ? haversine(tPrev, rPrev) : null;
            })(),
            // הפרש זווית-הגעה (במעלות) בין הקו הנבדק לקו-הייחוס שנבחר — מאותו
            // מקור-אמת ששימש לבחירת קו-הייחוס (approachAngleDiffAt). ערך זה תמיד
            // ≤90° כשנבחר קו תואם-ציר; >90° רק כשלא נמצא אף מועמד תואם.
            approachAngleDiff: approachAngleDiffAt(L, p, f.ref, Math.min(f.refBi, f.refBj)),
            // כיוון-נסיעה הפוך: קו-הייחוס עובר את שתי התחנות בסדר-נסיעה הפוך
            // (refBj<refBi → נוסע B→A). כיוון מנוגד — פסילה קשיחה בהכרעה, גם כש-
            // approachAngleDiff אינו ניתן לחישוב (קו-הייחוס בתחנת-מוצא).
            oppositeDirection: f.refBj < f.refBi,
            // שער-כיווניות: true כשנבחר *רק* קו-ייחוס מכיוון-כניסה שונה (>45°),
            // כלומר אין אף קו שחולק את וקטור-הכניסה למקטע — לא ניתן להשוואה.
            approachIncompatible: !!f.approachIncompatible,
            // הלוך-חזור / תחנה כפולה (A→B→A): סורקים *אך ורק* בתוך גבולות המקטע
            // ומעט אחרי B (p..q+1) — לעולם לא לפני תחנה A. כל מה שקרה לפני A הוא
            // "שטח מת" (תמרון/גישה לצומת) ואין לכלול אותו בזיהוי הלולאה. כך לולאה
            // תיספר רק אם הקו באמת חוזר לאותו כביש *בתוך* המקטע הנבדק.
            uTurnRevisit: (() => {
              const lo = p, hi = Math.min(L.stops.length - 1, q + 1);
              const seen = new Map();
              for (let i = lo; i <= hi; i++) {
                const id = L.stops[i].id;
                if (seen.has(id)) return L.stops[i].name; // שם התחנה שחוזרת
                seen.set(id, i);
              }
              return null;
            })(),
            // מקטע ראשון/אחרון בנסיעה — יציאה ממסוף או סיבוב בקצה, לא "לולאה" באמצע המסלול
            terminalSegment: p === 0 || q === L.stops.length - 1,
            // שתי התחנות מוקמו על ה-shape לפי shape_dist_traveled (ולא בהטלה — שם המיקום פחות בטוח)
            placed: L._snap ? !!(L._snap[p] && L._snap[q] && L._snap[p].gtfs && L._snap[q].gtfs) : null,
            // המרחק בין שתי התחנות לפי shape_dist_traveled של משרד התחבורה, בקו הנבדק ובקו-הייחוס
            gtfsKm: gtfsSpanKm(L, p, q), refGtfsKm: gtfsSpanKm(f.ref, Math.min(f.refBi, f.refBj), Math.max(f.refBi, f.refBj)),
            lineRoadKm: f.roadA, refNumber: f.ref.number, refRoadKm: f.roadB,
            excessKm: f.excess, ratio: f.ratio,
            // מרחק בין נקודות-המוצא של שני הקווים (שער 0 — נקודת מוצא משותפת).
            originDistanceKm: (L.stops[0] && f.ref.stops[0]) ? haversine(L.stops[0], f.ref.stops[0]) : null,
            crowKm: haversine(L.stops[p], L.stops[q]), stopsBetween: 0,
            // תמרון כניסה לצומת: A ו-B כמעט באותה נקודה (≤80 מ' אווירי) — כל
            // ה"עודף" הוא גאומטריית הפנייה/הכניסה לצומת ברדיוס ~50 מ', לא נסיעה
            // מסביב. במצב כזה יחס-המרחק חסר משמעות (מקטע קצרצר) ⇒ גישה לגיטימית.
            junctionApproach: haversine(L.stops[p], L.stops[q]) <= 0.08 && f.excess <= 0.15,
          }, buildGeoDiag(L, p, q, f.ref, lines)),
        });
      }
      finalizeLine(L);
    }
  }

  function summarize(city) {
    city.lines.sort((a, b) => b.wasted - a.wasted);
    const flagged = city.lines.filter((l) => l.redundantCount > 0);
    city.flagged = flagged;
    city.totalLines = city.lines.length;
    city.flaggedCount = flagged.length;
    city.totalWasted = city.lines.reduce((s, l) => s + l.wasted, 0);
    city.gapTotal = city.lines.reduce((s, l) => s + l.gapCount, 0);
    city.detourTotal = city.lines.reduce((s, l) => s + (l.detourCount || 0), 0);
    city.loopTotal = city.lines.reduce((s, l) => s + (l.loopCount || 0), 0);
    city.loopLineCount = city.lines.filter((l) => (l.loopCount || 0) > 0).length;
    city.spurTotal = city.lines.reduce((s, l) => s + (l.spurCount || 0), 0);
    city.worstLine = flagged[0] || null;
    return city;
  }

  // מנקה "מחטים" (needles) מפוליגון shape גולמי: שגיאת-דיגיטציה נפוצה ב-GTFS
  // שבה הקו יוצא לנקודה וחוזר כמעט בדיוק לאותו מקום (P[i-1] ≈ P[i+1]), ויוצר
  // דקירה דקיקה חסרת-שטח. מחט כזו מנפחת מדידת-מרחק ומבלבלת את הצמדת-התחנות
  // (היה הבאג בקו 500: מחט של ~75מ' ליד "ישראל טל/המסגר" → המקטע נמדד 640מ'
  // במקום 476מ' והתחנה הוצמדה ל-35מ' במקום 7מ'). שמרני בכוונה: מסיר נקודה רק
  // כשנקודת-החזרה צמודה למוצא (≤30% מאורך הדקירה) והדקירה בטווח 15–250מ' — כך
  // לולאות-כביש אמיתיות (שאינן חוזרות לנקודת-המוצא) נשמרות במלואן.
  function despikeShape(pts) {
    if (!pts || pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      const ab = haversine({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] });
      const bc = haversine({ lat: b[0], lng: b[1] }, { lat: c[0], lng: c[1] });
      const ac = haversine({ lat: a[0], lng: a[1] }, { lat: c[0], lng: c[1] });
      if (ab >= 0.015 && ab <= 0.25 && ac < 0.30 * (ab + bc)) continue; // מחט → השמטה
      out.push(b);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  // מיקום כל תחנה על ה-shape, ופוליגון לכל מקטע בין תחנות עוקבות.
  // מקור ראשון: shape_dist_traveled מ-stop_times (stop.distM, מטרים מתחילת ה-shape) — כך
  // מוצמדת תחנה למעבר הנכון גם כשה-shape עובר לידה פעמיים (כביש דו-מסלולי, פרסה, מחלף:
  // קו 185 באליקים). המרחק של משרד התחבורה לא תמיד נכון (צומת תבור: 800 מ' הצידה), ולכן
  // הוא מתקבל רק אם הוא עולה, לא קצר מהקו האווירי מהתחנה הקודמת, ויש מעבר של ה-shape ליד
  // התחנה בסביבת המיקום הזה. תחנה שנכשלה בבדיקה — היטל על ה-shape, במעבר הקרוב למיקום
  // המשוער בין התחנות השכנות, ולא לפני התחנה הקודמת.
  const PASS_KM = 0.06;   // מעבר של ה-shape ליד התחנה: עד 60 מ' ממנה
  const FAR_KM = 0.12;    // תחנה רחוקה מכל מעבר — עדיין מתקבלת עד 120 מ'
  function snapStopsToShape(stops, shape) {
    if (!shape || shape.length < 2) return null;
    const n = shape.length, D2R = Math.PI / 180, ky = 110.574;
    const cum = new Array(n); cum[0] = 0;
    for (let i = 1; i < n; i++) {
      const kx = 111.32 * Math.cos((shape[i][0] + shape[i - 1][0]) / 2 * D2R);
      const dy = (shape[i][0] - shape[i - 1][0]) * ky, dx = (shape[i][1] - shape[i - 1][1]) * kx;
      cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy);
    }
    const total = cum[n - 1];
    const segAt = (km) => { let lo = 0, hi = n - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= km) lo = m; else hi = m; } return lo; };
    // כל המעברים של ה-shape ליד התחנה בטווח מקטעים [i0, i1): לכל מעבר ההיטל הקרוב בו
    function passes(st, i0, i1) {
      const kx = 111.32 * Math.cos(st.lat * D2R), list = [];
      let run = null, best = null;
      for (let i = Math.max(0, i0); i < Math.min(n - 1, i1); i++) {
        const sa = shape[i], sb = shape[i + 1];
        const ax = (sa[1] - st.lng) * kx, ay = (sa[0] - st.lat) * ky;
        const dx = (sb[1] - st.lng) * kx - ax, dy = (sb[0] - st.lat) * ky - ay;
        const len2 = dx * dx + dy * dy || 1e-12;
        let t = -(ax * dx + ay * dy) / len2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        const c = { seg: i, t, along: cum[i] + t * (cum[i + 1] - cum[i]), d };
        if (!best || d < best.d) best = c;
        if (d <= PASS_KM) {
          if (run) { if (d < run.d) run = list[list.length - 1] = c; }
          else { run = c; list.push(c); }
        } else run = null;
      }
      return { list, best };
    }
    const crow = (a, b) => haversine(a, b);
    // shape_dist_traveled במטרים, מותאם לאורך ה-shape כפי שנמדד כאן כשהתחנה האחרונה בסופו
    const num = (v) => (v == null || v === "" || !isFinite(+v)) ? null : +v;
    const lastD = stops.length ? num(stops[stops.length - 1].distM) : null;
    let scale = 0.001;
    if (lastD > 0) { const r = total / (lastD / 1000); if (r > 0.97 && r < 1.03) scale = r / 1000; }
    const exp = stops.map((s) => { const v = num(s.distM); return v == null ? null : v * scale; });
    const pos = new Array(stops.length), gtfs = new Array(stops.length).fill(false);
    let prev = -1;
    for (let s = 0; s < stops.length; s++) {
      if (exp[s] == null) continue;
      const step = prev >= 0 ? exp[s] - exp[prev] : exp[s];
      if (prev >= 0 && (step < 0 || step < crow(stops[prev], stops[s]) * 0.9 - 0.03)) continue;
      // המיקום הצפוי נמדד מהתחנה הקודמת שהוצמדה, כך שהפרש קטן באורך ה-shape לא מצטבר
      const e = prev >= 0 ? pos[prev].along + step : exp[s];
      const tol = 0.15 + 0.02 * step;
      const r = passes(stops[s], segAt(Math.max(0, e - tol)), segAt(Math.min(total, e + tol)) + 1);
      let b = null;
      for (const p of r.list) if (Math.abs(p.along - e) <= tol && (!b || Math.abs(p.along - e) < Math.abs(b.along - e))) b = p;
      if (!b && r.best && r.best.d <= FAR_KM && Math.abs(r.best.along - e) <= tol) b = r.best;
      if (!b || (prev >= 0 && b.along < pos[prev].along)) continue;
      pos[s] = b; gtfs[s] = true; prev = s;
    }
    let lastAlong = 0;
    for (let s = 0; s < stops.length; s++) {
      if (gtfs[s]) { lastAlong = pos[s].along; continue; }
      let nx = s + 1; while (nx < stops.length && !gtfs[nx]) nx++;
      const hiAlong = nx < stops.length ? pos[nx].along : total;
      // המיקום המשוער: בין התחנה הקודמת לבאה שהוצמדה, לפי היחס בין המרחקים האוויריים
      const a = s > 0 ? crow(stops[s - 1], stops[s]) : 0;
      let e = lastAlong + a;
      if (s > 0 && nx < stops.length) {
        let b = 0;
        for (let j = s; j < nx; j++) b += crow(stops[j], stops[j + 1]);
        e = lastAlong + (hiAlong - lastAlong) * (a + b > 0 ? a / (a + b) : 0.5);
      }
      const r = passes(stops[s], segAt(lastAlong), segAt(hiAlong) + 1);
      let b = null;
      for (const p of r.list) if (p.along >= lastAlong && p.along <= hiAlong && (!b || Math.abs(p.along - e) < Math.abs(b.along - e))) b = p;
      if (!b && r.best && r.best.along >= lastAlong && r.best.along <= hiAlong) b = r.best;
      if (!b) { const i = segAt(lastAlong); b = { seg: i, t: cum[i + 1] > cum[i] ? (lastAlong - cum[i]) / (cum[i + 1] - cum[i]) : 0, along: lastAlong }; }
      pos[s] = b; lastAlong = b.along;
    }

    // לתחנה שלא הוצמדה לפי GTFS: קודקוד ה-shape הקרוב ביותר בלי אילוץ סדר. משמש את שערי
    // ארטיפקט-ההצמדה ב-detectCrossRef (תחנות בסדר הפוך על shape שחוצה את עצמו).
    const gnear = new Array(stops.length).fill(null);
    for (let s = 0; s < stops.length; s++) {
      if (gtfs[s]) continue;
      const plat = stops[s].lat, plng = stops[s].lng, kx = 111.32 * Math.cos(plat * D2R);
      let bi = 0, bd = Infinity;
      for (let i = 0; i < n; i++) {
        const dy = (shape[i][0] - plat) * ky, dx = (shape[i][1] - plng) * kx;
        const d2 = dy * dy + dx * dx;
        if (d2 < bd) { bd = d2; bi = i; }
      }
      gnear[s] = bi;
    }

    // נקודת-ההטלה המדויקת של כל תחנה על ה-shape (הקואורדינטה שבה הקו *באמת*
    // מגיע לתחנה לאורך מסלולו) — משמשת כקצה-החיתוך המדויק של המקטע.
    const projOf = (P) => {
      const sa = shape[P.seg], sb = shape[P.seg + 1];
      return [sa[0] + P.t * (sb[0] - sa[0]), sa[1] + P.t * (sb[1] - sa[1])];
    };

    // בניית פוליגון לכל מקטע — חתוך *בדיוק* מנקודת ההטלה של תחנה A ועד נקודת
    // ההטלה של תחנה B. כל מה שלפני A (תמרון/פנייה/גישה לצומת) הוא "שטח מת" שאינו
    // נכלל במדידה או בציור — המדידה מתחילה רק מהרגע שהקו פוגע בתחנה A.
    const segs = [], roadDist = [];
    for (let k = 0; k < stops.length - 1; k++) {
      const A = pos[k], B = pos[k + 1];
      let a = A.seg, b = B.seg;
      const pa = projOf(A), pb = projOf(B);
      const poly = [pa]; // קצה-חיתוך מדויק בתחנה A (לא מטר לפניה)
      if (b >= a) {
        for (let i = a + 1; i <= b; i++) poly.push([shape[i][0], shape[i][1]]);
      }
      poly.push(pb); // קצה-חיתוך מדויק בתחנה B
      segs.push(poly.length > 1 ? poly : null);
      // מרחק = הפרש מיקום לאורך ה-shape (עמיד יותר מאורך הפוליגון)
      let d = B.along - A.along;
      if (!(d > 0)) d = haversine(stops[k], stops[k + 1]);
      roadDist.push(d);
    }
    // מיקום-הצמדה לכל תחנה (נקודת-הטלה על ה-shape + אינדקס-מקטע + מרחק-לאורך).
    // נשמר על הקו (_snap) כדי שאפשר יהיה לחתוך את ה-shape הגולמי בין *כל* שתי
    // תחנות בצורה עמידה — גם כשמקטע _geom בודד יצא מנוון (הצמדה לא-מונוטונית).
    const posOut = pos.map((P, i) => ({ seg: P.seg, t: P.t, along: P.along, proj: projOf(P), gtfs: gtfs[i],
      gnear: gnear[i], gnearAlong: gnear[i] == null ? null : cum[gnear[i]] }));
    return { segs, roadDist, pos: posOut, cum };
  }

  function analyzeCity(cityName, opt) {
    const c = CITIES[cityName];
    if (!c) return null;
    const minExcess = (opt && opt.minExcess) || 0.3;
    const lines = c.lines.map(buildLine);
    // הצמדה למסלול המדויק (shapes.txt) — מציירים ומודדים לפיו
    let anyShape = false;
    for (const L of lines) {
      if (L.shape && L.shape.length > 1) {
        L.shape = despikeShape(L.shape); // ניקוי מחטים לפני הצמדה ומדידה
        const r = snapStopsToShape(L.stops, L.shape);
        if (r) { L._geom = r.segs; L._roadDist = r.roadDist; L._snap = r.pos; L._cum = r.cum; anyShape = true; }
      }
    }
    const city = {
      name: cityName, key: c.key, center: c.center, zoom: c.zoom, lines, _minExcess: minExcess,
      _allStops: (opt && opt.allStops) || c.allStops || null,
    };
    if (anyShape) {
      // מדידה לפי הכביש האמיתי, ואז זיהוי+סיכום — פעם אחת בלבד.
      return applyRoadDistances(city);
    }
    // אין shape — זיהוי לפי קו אווירי בלבד
    detectCrossRef(lines);
    markEdges(lines);
    return summarize(city);
  }

  // ===========================================================================
  // גלאי לולאה-עצמית — "סיבוב מיותר" (הקפת כיכר / טיפה)
  // ---------------------------------------------------------------------------
  // סורק כל מקטע _geom וסופר כמה פעמים *כיוון-הנסיעה* הסתובב בתוך חלון קצר. הקפת
  // כיכר מלאה = ~1 סיבוב (360°); סיבוב מיותר/כפול = ≥1.15. תמרון-מעבר רגיל או
  // עיקול-כביש = פחות. כך מבדילים "סיבוב מיותר" אמיתי (קווים 67/2/6) מ"זרוע"
  // לגיטימית או מעבר-כיכר רגיל (≤1 סיבוב). עובד על ה-_geom הגולמי — חסין לארטיפקט
  // ההצמדה של הגלאי-המוצלב (465/469): מודד את צורת הכביש עצמה.
  // ===========================================================================
  const SELFLOOP_TURNS = 1.15;   // ≥1.15 סיבובים בחלון קצר = סיבוב מיותר
  const SELFLOOP_WIN_KM = 0.25;  // חלון מרבי (250 מ') — לולאה צמודה, לא עיקול ארוך
  function maxWindowWinding(pts) {
    if (!pts || pts.length < 8) return 0;
    const cum = [0];
    for (let i = 1; i < pts.length; i++)
      cum[i] = cum[i - 1] + haversine({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] });
    const brg = (a, b) => Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]);
    const cturn = [0];
    let prev = null;
    for (let i = 1; i < pts.length; i++) {
      const b = brg(pts[i - 1], pts[i]);
      let t = 0;
      if (prev != null) { let d = b - prev; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; t = d; }
      cturn.push(cturn[i - 1] + t);
      prev = b;
    }
    let best = 0;
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        if (cum[j] - cum[i] > SELFLOOP_WIN_KM) break;
        const w = Math.abs(cturn[j] - cturn[i]);
        if (w > best) best = w;
      }
    return best / (2 * Math.PI);
  }
  const SELFLOOP_MAX_CROW = 1.0; // מקטע עירוני קצר בלבד — לא מקטע בין-עירוני (982: 86 ק"מ!)
  const SELFLOOP_MAX_KM = 0.6;   // בזבוז-לולאה סביר — לא הפרש-מסלול ענק (982: 27.6 ק"מ!)
  const SELFLOOP_REF_RATIO = 1.2; // הקו הנבדק נוסע ≥1.2× מקו-הייחוס הקצר ביותר
  function detectSelfLoops(lines) {
    // אינדקס תחנה→קווים (עם _geom) — לבדיקת-ייחוס: האם קו אחר עושה אותו סיבוב.
    const baseNum = (n) => String(n).replace(/[^0-9].*$/, "");
    const servedBy = new Map();
    for (const O of lines) {
      if (!O._geom) continue;
      for (const s of O.stops) {
        let a = servedBy.get(s.id); if (!a) { a = []; servedBy.set(s.id, a); } a.push(O);
      }
    }
    for (const L of lines) {
      if (!L._geom) continue;
      const last = L._geom.length - 1;
      let added = false;
      for (let i = 0; i < L._geom.length; i++) {
        // מקטע-קצה נבדק גם הוא; הממצא עובר לקטגוריה "תחנה ראשונה / אחרונה" (markEdges)
        const seg = L._geom[i];
        if (!seg || seg.length < 8) continue;
        const turns = maxWindowWinding(seg);
        if (turns < SELFLOOP_TURNS) continue;
        const from = L.stops[i], to = L.stops[i + 1];
        if (!from || !to) continue;
        const crowKm = haversine(from, to);
        if (crowKm > SELFLOOP_MAX_CROW) continue;        // מקטע ארוך (בין-עירוני) — לא לולאת-כיכר
        const segKm = drawnKm(L, i, i + 1);
        const km = segKm - crowKm;                       // בזבוז = אורך-הלולאה מעבר לקו האווירי
        if (!(km > NOISE_FLOOR_KM) || km > SELFLOOP_MAX_KM) continue; // בזבוז קטן מדי / גדול מדי
        // בדיקת-ייחוס (חובה — לב הכלל): מסמנים סיבוב מיותר *רק* אם קיים קו-ייחוס
        // אחר ששירת את אותן שתי תחנות ונוסע ביניהן דרך *קצרה יותר* (יחס ≥1.2).
        // קו-הייחוס הוא ההוכחה מהשטח שאפשר לעבור את הקטע קצר — והקו הנבדק מקיף
        // לחינם. כיכר *לבדה* (בלי קו אחר שעובר אותה קצר) אינה תקלה. (קו 70: 372 מ',
        // מול קווים 2/16 שעוברים את אותן תחנות ב-~290 מ' — יחס 1.27 → תקלה.)
        let shortestRefKm = Infinity, refLineNum = null, refLine = null, refLo = 0, refHi = 0;
        for (const O of (servedBy.get(from.id) || [])) {
          if (O === L || baseNum(O.number) === baseNum(L.number)) continue;
          const pair = adjacentStopPair(O, from.id, to.id, 2);
          if (!pair) continue;
          // ציר-כניסה לפי תחנות: קו-הייחוס חייב להגיע לתחנה הראשונה במקטע מאותה
          // תחנה-קודמת כמו הקו הנבדק. תחנה-קודמת שונה ⇒ הוא הגיע למקטע בדרך אחרת
          // (אותו זוג-תחנות אך רצף שונה) — והסיבוב נובע מכיוון-ההגעה, לא מבזבוז
          // שאפשר ליישר. (קו שמגיע מאותה תחנה-קודמת — סיבוב מיותר אמיתי — נשמר.)
          const tPrev = i - 1 >= 0 ? L.stops[i - 1] : null;
          const rPrev = pair.bi - 1 >= 0 ? O.stops[pair.bi - 1] : null;
          if (!tPrev || !rPrev || tPrev.id !== rPrev.id) continue;
          const lo = Math.min(pair.bi, pair.bj), hi = Math.max(pair.bi, pair.bj);
          // קו-ייחוס שמתחיל/מסיים את מסלולו באחת התחנות אינו מסדרון-מעבר תקף:
          // הוא עושה משם קפיצה קצרה למסוף, לא חוצה את הקטע. (קו 50 שמסיים שם מול
          // קו 14א.) פוסלים אותו כקו-ייחוס.
          if (lo === 0 || hi === O.stops.length - 1) continue;
          const refKm = drawnKm(O, lo, hi);
          if (refKm > 0 && refKm < shortestRefKm) { shortestRefKm = refKm; refLineNum = O.number; refLine = O; refLo = lo; refHi = hi; }
        }
        if (!(shortestRefKm < Infinity) || segKm / shortestRefKm < SELFLOOP_REF_RATIO) continue;
        const waste = segKm - shortestRefKm;             // בזבוז מול הקו הקצר ביותר
        // גאומטריית קו-הייחוס בין שתי התחנות (לציור הקו הירוק על המפה) — נבנית
        // מה-shape הגולמי של קו-הייחוס, חתוך בין נקודות-ההטלה (refLo→refHi), בדיוק
        // כמו בגלאי ההצלבה. בלעדיה הקו הירוק לא צויר עבור לולאות (היה חסר).
        const refGeom = (function () {
          const RL = refLine;
          if (!RL || !RL.shape || RL.shape.length < 2 || !RL._snap) return null;
          let A = RL._snap[refLo], B = RL._snap[refHi];
          if (!A || !B) return null;
          if (B.along < A.along) { const t = A; A = B; B = t; } // לפי סדר ה-shape
          const out = [A.proj];
          for (let k = A.seg + 1; k <= B.seg; k++) {
            const pt = [RL.shape[k][0], RL.shape[k][1]];
            const lastp = out[out.length - 1];
            if (!lastp || lastp[0] !== pt[0] || lastp[1] !== pt[1]) out.push(pt);
          }
          const lastp = out[out.length - 1];
          if (!lastp || lastp[0] !== B.proj[0] || lastp[1] !== B.proj[1]) out.push(B.proj);
          return out.length > 1 ? out : null;
        })();
        // סיבוב ≥1.15 שקו אחר עושה קצר — תקלה ודאית. גובר על סיווג ההצלבה (שעשוי
        // לכנות אותו "כיסוי לגיטימי"). מסירים תקלה קיימת באותו מקטע ומחליפים.
        const ex = L.issues.findIndex((x) => x.segIdx && x.segIdx[0] === i);
        if (ex >= 0) L.issues.splice(ex, 1);
        if (L.segments[i]) L.segments[i].flags.detour = true;
        L.issues.push({
          type: "selfloop", km: waste, from, to, segIdx: [i], refKm: shortestRefKm, longKm: segKm,
          refNumber: refLineNum, refSegIdx: [refLo, refHi], refGeom,
          refColor: refLine && refLine.color, severity: sevDetour(waste),
          diag: {
            kind: "selfloop", lineNumber: L.number, lineName: L.name,
            fromName: from.name, toName: to.name,
            lineRoadKm: segKm, refRoadKm: shortestRefKm, refNumber: refLineNum,
            excessKm: waste, crowKm, turns: +turns.toFixed(2), stopsBetween: 0,
          },
        });
        added = true;
      }
      if (added) finalizeLine(L);
    }
  }

  // ===========================================================================
  // שלוחה ונסיעה חוזרת — שני גלאים שלא צריכים קו-ייחוס
  // ---------------------------------------------------------------------------
  // שלוחה (spur): בין שתי תחנות עוקבות המסלול יוצא לדרך צדדית, חוזר עליה לאותה נקודה
  // וממשיך בכיוון שבו הגיע, ובקצה השלוחה תחנה שהקו לא עוצר בה (קו 185: מחנה אליקים,
  // תחנה שירדה מהקו והשלוחה נשארה ב-shape).
  // נסיעה חוזרת (repeat): מקטע בלי תחנות שנוסע שוב, באותו כיוון, על דרך שהקו כבר עבר בה
  // — לולאה שכונתית שחוזרת פעם שנייה (קו 90 בצפת) או סיבוב וחצי סביב טבעת (קו 330).
  // גם המקטע הראשון/האחרון נבדק; markEdges מסמן אותו אחר כך לקטגוריה "תחנה ראשונה / אחרונה".
  // ===========================================================================
  const TRACE_STEP_KM = 0.015;   // דגימת ה-shape כל 15 מ'
  const SPUR_MIN_KM = 0.4;       // שלוחה: לפחות 400 מ' הלוך-חזור
  const SPUR_FOLD_KM = 0.04;     // הדרך חזרה עד 40 מ' מהדרך הלוך (כביש דו-מסלולי)
  const SPUR_STOP_KM = 0.06;     // תחנה "בקצה השלוחה": עד 60 מ' מהחלק הרחוק שלה
  const REPEAT_MIN_KM = 0.2;     // נסיעה חוזרת: לפחות 200 מ' על דרך שכבר נסעו בה
  const REPEAT_NEAR_KM = 0.025;  // "אותה דרך": עד 25 מ'
  const REPEAT_GAP_KM = 0.25;    // ולא החלק הסמוך לאורך המסלול (פנייה, כיכר)
  const RING_MIN_KM = 0.3;       // סיבוב סגור: המסלול חוזר לנקודה שעבר בה אחרי 300 מ' לפחות
  const SIBLING_MIN_KM = 0.3;    // חלופה אחרת של אותו קו מחברת את אותן תחנות קצר יותר ב-300 מ' לפחות…
  const SIBLING_RATIO = 1.35;    // …ופי 1.35 לפחות
  // מסופים, תחנות מרכזיות ותחנות רכבת: תנועה פנימית במתחם, לא שלוחה מיותרת
  const RING_TURN = 5.6;                // ~320°: סיבוב סגור
  const TERMINAL_NAME = /מסוף|מרכזית|רכבת|רציף|חניון|התרעננות/;
  function traceLine(L, from, to) {
    // נקודות לאורך ה-shape בין המרחקים from..to (ק"מ), עם כיוון נסיעה בכל נקודה
    const sh = L.shape, cum = L._cum, pts = [];
    let i = 0;
    for (let a = Math.max(0, from); a <= Math.min(cum[cum.length - 1], to); a += TRACE_STEP_KM) {
      while (i < cum.length - 2 && cum[i + 1] < a) i++;
      const len = cum[i + 1] - cum[i], t = len > 0 ? Math.max(0, Math.min(1, (a - cum[i]) / len)) : 0;
      pts.push({ lat: sh[i][0] + t * (sh[i + 1][0] - sh[i][0]), lng: sh[i][1] + t * (sh[i + 1][1] - sh[i][1]), along: a });
    }
    for (let k = 0; k < pts.length; k++) {
      const p = pts[Math.max(0, k - 1)], q = pts[Math.min(pts.length - 1, k + 1)];
      pts[k].brg = Math.atan2((q.lng - p.lng) * Math.cos(p.lat * Math.PI / 180), q.lat - p.lat);
    }
    return pts;
  }
  const angDiff = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
  function gridOf(pts, cellKm) {
    const g = new Map(), cy = cellKm / 110.574, cx = cellKm / (111.32 * Math.cos(pts[0].lat * Math.PI / 180));
    const key = (lat, lng) => Math.floor(lat / cy) + "," + Math.floor(lng / cx);
    pts.forEach((p, k) => { const kk = key(p.lat, p.lng); let a = g.get(kk); if (!a) { a = []; g.set(kk, a); } a.push(k); });
    return (p, fn) => {
      const y = Math.floor(p.lat / cy), x = Math.floor(p.lng / cx);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const a = g.get((y + dy) + "," + (x + dx)); if (a) for (const k of a) fn(k);
      }
    };
  }
  function detectSpursAndRepeats(lines, allStops) {
    // תחנות בגריד — לזיהוי תחנה בקצה שלוחה (כל התחנות בקובץ, לא רק של הקווים שנסרקו)
    const stopPts = (allStops && allStops.length ? allStops : (() => {
      const m = new Map(); for (const L of lines) for (const s of L.stops) m.set(s.id, s); return [...m.values()];
    })()).filter((s) => isFinite(s.lat) && isFinite(s.lng));
    if (!stopPts.length) return;
    const nearStops = gridOf(stopPts, SPUR_STOP_KM);
    // חלופות של אותו קו (מספר + מפעיל) לפי זוג תחנות עוקבות — להשוואת אורך בין חלופות
    const sib = new Map();
    for (const O of lines) {
      if (!O._snap) continue;
      for (let i = 0; i + 1 < O.stops.length; i++) {
        const a = O._snap[i], b = O._snap[i + 1];
        if (!a || !b || !a.gtfs || !b.gtfs || !(b.along > a.along)) continue;   // רק תחנות שמוקמו לפי GTFS
        const k = O.number + "|" + O.operator + "|" + O.stops[i].id + "|" + O.stops[i + 1].id;
        let e = sib.get(k); if (!e) { e = []; sib.set(k, e); } e.push({ O, km: b.along - a.along });
      }
    }
    // התחנות של כל החלופות של הקו באותו כיוון (מק"ט-כיוון מתוך route_desc): שלוחה לתחנה שחלופה אחרת עוצרת בה היא תכנון
    const dirKey = (O) => { const m = /^(\d+-\d+)-/.exec(O._desc || ""); return m ? m[1] : null; };
    const lineStops = new Map();
    for (const O of lines) {
      const k = dirKey(O); if (!k) continue;
      let st = lineStops.get(k); if (!st) { st = new Set(); lineStops.set(k, st); }
      for (const s of O.stops) st.add(s.id);
    }
    // תחנות שקו כלשהו בקובץ עוצר בהן
    const servedAny = new Set();
    for (const O of lines) for (const s of O.stops) servedAny.add(s.id);
    const brgOf = (p, q) => Math.atan2((q.lng - p.lng) * Math.cos(p.lat * Math.PI / 180), q.lat - p.lat);
    for (const L of lines) {
      if (!L._geom || !L._snap || !L._cum) continue;
      const own = (dirKey(L) && lineStops.get(dirKey(L))) || new Set(L.stops.map((s) => s.id));
      let added = false, whole = null, near = null;
      for (let i = 0; i < L.stops.length - 1; i++) {          // כולל מקטעי קצה (קטגוריה נפרדת)
        const A = L._snap[i], B = L._snap[i + 1];
        // רק כששתי התחנות מוקמו לפי GTFS: בלי זה (למשל shape של חלופה אחרת) הגבולות לא אמינים
        if (!A || !B || !A.gtfs || !B.gtfs || !(B.along > A.along)) continue;
        const segKm = B.along - A.along, crowKm = haversine(L.stops[i], L.stops[i + 1]);
        if (segKm - crowKm < Math.min(SPUR_MIN_KM, REPEAT_MIN_KM)) continue;
        if (L.issues.some((x) => x.segIdx && x.segIdx[0] === i && x.type !== "detour")) continue;
        const pts = traceLine(L, A.along, B.along);
        if (pts.length < 10) continue;
        let found = null;
        // --- שלוחה: נקודה שהמסלול חוזר אליה בכיוון ההפוך, ברצף מתקפל ---
        if (segKm - crowKm >= SPUR_MIN_KM) {
          const look = gridOf(pts, SPUR_FOLD_KM);
          const match = pts.map((p, k) => {
            let best = -1;
            look(p, (j) => {
              if (j <= k + 2) return;
              if (haversine(p, pts[j]) > SPUR_FOLD_KM || angDiff(p.brg, pts[j].brg) < 2.4) return;
              if (best < 0 || j < best) best = j;
            });
            return best;
          });
          for (let k = 0; k < pts.length; k++) {
            if (match[k] < 0) continue;
            let e = k; while (e + 1 < pts.length && match[e + 1] >= 0 && match[e + 1] <= match[e] + 2 && e + 1 < match[e + 1]) e++;
            const s0 = k, s1 = match[k], foldKm = pts[s1].along - pts[s0].along;
            k = e;
            if (foldKm < SPUR_MIN_KM) continue;
            // ממשיכים בכיוון שבו נכנסו לשלוחה (לא פרסה שהופכת את כיוון הנסיעה)
            const bIn = pts[Math.max(0, s0 - 3)], bIn2 = pts[s0];
            const bOut = pts[s1], bOut2 = pts[Math.min(pts.length - 1, s1 + 3)];
            if (s0 >= 3 && s1 + 3 < pts.length) {
              const inB = Math.atan2((bIn2.lng - bIn.lng) * Math.cos(bIn.lat * Math.PI / 180), bIn2.lat - bIn.lat);
              const outB = Math.atan2((bOut2.lng - bOut.lng) * Math.cos(bOut.lat * Math.PI / 180), bOut2.lat - bOut.lat);
              if (angDiff(inB, outB) > Math.PI / 3) continue;
            }
            // שלוחה שמתחילה ונגמרת בתחנות עצמן והקו חוזר בה על עקבותיו — הקו מסתובב שם (פרסה דרך התחנה הזרה)
            let turnaround = false;
            if (s0 < 3 || s1 + 3 >= pts.length) {
              const a = traceLine(L, pts[s0].along - 0.045, pts[s0].along), b = traceLine(L, pts[s1].along, pts[s1].along + 0.045);
              turnaround = a.length >= 2 && b.length >= 2 && angDiff(brgOf(a[0], a[a.length - 1]), brgOf(b[0], b[b.length - 1])) > Math.PI / 3;
            }
            // תחנה שהקו לא עוצר בה, בקצה השלוחה (ליד הנקודה הרחוקה ביותר)
            let far = 0, fj = s0; for (let j = s0; j <= s1; j++) { const d = haversine(pts[s0], pts[j]); if (d > far) { far = d; fj = j; } }
            let apex = null;
            nearStops(pts[fj], (si) => { const st = stopPts[si]; if (!own.has(st.id) && haversine(st, pts[fj]) <= SPUR_STOP_KM && (!apex || haversine(st, pts[fj]) < haversine(apex, pts[fj]))) apex = st; });
            if (!apex) continue;
            found = { type: "spur", km: foldKm, apex, from: pts[s0].along, to: pts[s1].along, turnaround, apexServed: servedAny.has(apex.id), terminalApex: TERMINAL_NAME.test(apex.name) };
            break;
          }
        }
        // --- נסיעה חוזרת: נקודות במקטע שהמסלול כבר עבר בהן קודם, באותו כיוון ---
        if (!found) {
          if (!whole) { whole = traceLine(L, 0, L._cum[L._cum.length - 1]); near = gridOf(whole, REPEAT_NEAR_KM); }
          let rep = 0, first = null, last = null;
          for (const p of pts) {
            let hit = false;
            near(p, (j) => {
              const q = whole[j];
              // רק חזרה בתוך המקטע עצמו (בלי תחנה בין שני המעברים); חזרה לכביש אחרי סיבוב שמשרת תחנות היא תכנון, לא תקלה
              if (hit || q.along > p.along - REPEAT_GAP_KM || q.along < A.along - 0.05) return;
              if (haversine(p, q) <= REPEAT_NEAR_KM && angDiff(p.brg, q.brg) < Math.PI / 6) hit = true;
            });
            if (hit) { rep += TRACE_STEP_KM; if (first == null) first = p.along; last = p.along; }
          }
          if (rep >= REPEAT_MIN_KM) found = { type: "repeat", km: rep, from: first, to: last };
        }
        // --- סיבוב סגור: המסלול חוזר לנקודה שכבר עבר בה במקטע וממשיך באותו כיוון שבו נכנס ---
        if (!found) {
          const look = gridOf(pts, REPEAT_NEAR_KM);
          let best = null;
          for (let k = 3; k + 3 < pts.length; k++) {
            let j0 = -1;
            look(pts[k], (j) => {
              if (j < 3 || pts[k].along - pts[j].along < RING_MIN_KM || (j0 >= 0 && j >= j0)) return;
              if (haversine(pts[k], pts[j]) <= REPEAT_NEAR_KM && angDiff(pts[k].brg, pts[j].brg) < Math.PI / 4) j0 = j;
            });
            if (j0 < 0) continue;
            const inB = brgOf(pts[j0 - 3], pts[j0]), outB = brgOf(pts[k], pts[k + 3]);
            if (angDiff(inB, outB) > Math.PI / 3) continue;
            // סיבוב שלם (360°), לא רמפת תלתן (270°) שחוצה את עצמה בגשר
            let turn = 0;
            for (let m = j0 + 1; m <= k; m++) { let d = pts[m].brg - pts[m - 1].brg; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn += d; }
            if (Math.abs(turn) < RING_TURN) continue;
            const km = pts[k].along - pts[j0].along;
            if (!best || km > best.km) best = { type: "repeat", ring: true, km, from: pts[j0].along, to: pts[k].along,
              ringIn: [pts[j0].lat, pts[j0].lng, Math.round((inB * 180 / Math.PI + 360) % 360)], ringOut: [pts[k].lat, pts[k].lng, Math.round((outB * 180 / Math.PI + 360) % 360)] };
          }
          if (best) found = best;
        }
        // --- חלופה אחרת של אותו קו מחברת את אותן שתי תחנות עוקבות בדרך קצרה בהרבה ---
        if (!found) {
          const alts = (sib.get(L.number + "|" + L.operator + "|" + L.stops[i].id + "|" + L.stops[i + 1].id) || []).filter((x) => x.O !== L);
          const m = alts.reduce((b, x) => (!b || x.km < b.km ? x : b), null);
          if (m && segKm - m.km >= SIBLING_MIN_KM && segKm >= SIBLING_RATIO * m.km) found = { type: "sibling", km: segKm - m.km, refKm: m.km, ref: m.O };
        }
        if (!found) continue;
        const where = (km) => { const q = traceLine(L, km, km); return q.length ? [+q[0].lat.toFixed(5), +q[0].lng.toFixed(5)] : null; };
        const ex = L.issues.findIndex((x) => x.segIdx && x.segIdx[0] === i);
        const prior = ex >= 0 ? L.issues.splice(ex, 1)[0] : null;
        if (L.segments[i]) L.segments[i].flags.detour = true;
        const from = L.stops[i], to = L.stops[i + 1];
        const issueType = found.type === "sibling" ? "detour" : found.type;
        L.issues.push({
          type: issueType, km: found.km, from, to, segIdx: [i], longKm: segKm,
          apex: found.apex ? { id: found.apex.id, name: found.apex.name, lat: found.apex.lat, lng: found.apex.lng } : null,
          // איפה במקטע (ק"מ מתחילתו ונקודות) — במקטע ארוך הלולאה/השלוחה היא חלק קטן ממנו
          loop: found.from != null ? { fromKm: +(found.from - A.along).toFixed(3), toKm: +(found.to - A.along).toFixed(3), a: where(found.from), b: where(found.to) } : null,
          refNumber: found.ref ? found.ref.number : prior ? prior.refNumber : null, refKm: found.ref ? found.refKm : prior ? prior.refKm : null,
          refSegIdx: prior ? prior.refSegIdx : null, refGeom: found.ref ? null : prior ? prior.refGeom : null, refColor: prior ? prior.refColor : null,
          severity: sevDetour(found.km),
          diag: {
            kind: found.type, lineNumber: L.number, lineName: L.name, fromName: from.name, toName: to.name,
            lineRoadKm: segKm, crowKm, excessKm: found.km, apexName: found.apex ? found.apex.name : null, turnaround: !!found.turnaround,
            apexServed: !!found.apexServed, ring: !!found.ring, ringIn: found.ringIn || null, ringOut: found.ringOut || null, ringVerified: null,
            refNumber: found.ref ? found.ref.number : prior ? prior.refNumber : null, refRoadKm: found.ref ? found.refKm : prior ? prior.refKm : null,
            refName: found.ref ? found.ref.name : null,
            gtfsKm: gtfsSpanKm(L, i, i + 1), stopsBetween: 0,
          },
        });
        added = true;
      }
      if (added) finalizeLine(L);
    }
  }

  // ממצא במקטע הראשון/האחרון, או ליד מסוף/תחנה מרכזית/רכבת: קטגוריה נפרדת "תחנה ראשונה / אחרונה"
  // (יציאה ממסוף, סיבוב בקצה) — מוצג בנפרד ובעדיפות נמוכה, לא נספר בכותרת
  function markEdges(lines) {
    for (const L of lines) {
      const last = L.stops.length - 2;
      for (const it of L.issues || []) {
        const i = it.segIdx ? it.segIdx[0] : -1;
        const named = (it.from && TERMINAL_NAME.test(it.from.name || "")) || (it.to && TERMINAL_NAME.test(it.to.name || "")) || (it.apex && TERMINAL_NAME.test(it.apex.name || ""));
        it.edge = i === 0 || i === last || !!named;
        if (it.diag) it.diag.edge = it.edge;
      }
    }
  }

  // לאחר הצמדה-לכביש (כשגאומטריה נשמרה על L._geom) — מדידה מדויקת לפי כביש.
  function applyRoadDistances(city) {
    if (!city) return city;
    for (const L of city.lines) {
      const rd = L._roadDist;
      L.roadCum = [0];
      for (const s of L.segments) {
        // מרחק כביש מהמדידה לאורך ה-shape, עם רשת ביטחון מול ניפוח
        let d = rd && rd[s.index] != null ? rd[s.index] : s.dist;
        if (d > s.dist * 6 + 0.5) d = s.dist * 6 + 0.5; // עיקוף סביר עד פי 6 מהקו האווירי
        s.roadDist = d;
        L.roadCum[s.index + 1] = L.roadCum[s.index] + d;
      }
    }
    detectCrossRef(city.lines); // גלאי מאוחד — הצלבה בין קווים (יחסי, ללא ספים אבסולוטיים)
    detectSelfLoops(city.lines); // גלאי לולאה-עצמית — סיבוב מיותר בכיכר (משלים, על ה-_geom)
    detectSpursAndRepeats(city.lines, city._allStops); // שלוחה לתחנה זרה; נסיעה חוזרת באותו כיוון
    markEdges(city.lines);
    return summarize(city);
  }

  if (window.GTFS_CITIES) Object.assign(CITIES, window.GTFS_CITIES);

  // ===========================================================================
  // זמן נסיעה בבדיקת הניווט (scan-country.js): דרך קצרה יותר שלא חוסכת זמן (כביש מהיר מול כביש
  // עם צמתים ורמזורים) היא לא עיקוף. שואלים את OSRM גם על הדרך של הקו עצמו, דרך נקודות לאורך ה-shape.
  // ===========================================================================
  const WAYPOINT_STEP_M = 1750;   // נקודת ביניים כל ~1.75 ק"מ לאורך ה-shape
  const MAX_WAYPOINTS = 40;
  const MIN_LEGS = 8;             // לפחות 8 קטעים — כדי שתהיה נקודה גם בתוך העיקוף
  const MIN_LEG_M = 150;          // …אבל לא קטעים קצרים מ-150 מ' במקטע קצר
  const RADIUS_M = 30;
  const LENGTH_TOLERANCE = 0.15;  // הדרך ש-OSRM מצא דרך הנקודות — עד 15% מאורך ה-shape, אחרת הזמן לא אמין
  const MIN_SAVING = 0.1;         // קיצור שחוסך פחות מ-10% מהזמן…
  const MIN_SAVING_SEC = 120;     // …ופחות מ-2 דקות — כמעט לא חוסך זמן

  function navHavM(a, b) {
    const R = 6371000, T = (x) => x * Math.PI / 180;
    const dLat = T(b[0] - a[0]), dLng = T(b[1] - a[1]);
    return 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(T(a[0])) * Math.cos(T(b[0])) * Math.sin(dLng / 2) ** 2));
  }
  function bearing(p, q) {
    const y = (q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), x = q[0] - p[0];
    return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360);
  }

  // נקודות לאורך המקטע (כולל שני הקצוות), כל אחת עם כיוון הנסיעה של ה-shape שם
  function lineWaypoints(seg) {
    if (!seg || seg.length < 2) return null;
    const cum = [0];
    for (let i = 1; i < seg.length; i++) cum.push(cum[i - 1] + navHavM(seg[i - 1], seg[i]));
    const tot = cum[cum.length - 1];
    if (!(tot > 20)) return null;
    const at = (d) => {
      d = Math.max(0, Math.min(tot, d));
      let i = 1; while (i < seg.length - 1 && cum[i] < d) i++;
      const a = seg[i - 1], b = seg[i], L = cum[i] - cum[i - 1] || 1, t = Math.max(0, Math.min(1, (d - cum[i - 1]) / L));
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    // נקודות צפופות: כשהעיקוף כולו בין שתי נקודות, OSRM נוסע שם בדרך הקצרה עצמה
    const n = Math.min(MAX_WAYPOINTS - 1, Math.max(1, Math.min(MIN_LEGS, Math.floor(tot / MIN_LEG_M)), Math.ceil(tot / WAYPOINT_STEP_M)));
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const d = tot * k / n;
      const p0 = at(Math.max(0, d - 15)), p1 = at(Math.min(tot, d + 15));
      if (navHavM(p0, p1) < 1) return null;
      pts.push({ p: at(d), b: bearing(p0, p1) });
    }
    return { pts, lengthM: tot };
  }

  // בקשת OSRM לדרך של הקו (בלי גאומטריה)
  function lineTimeUrl(base, seg) {
    const w = lineWaypoints(seg);
    if (!w) return null;
    const coords = w.pts.map((x) => `${x.p[1].toFixed(6)},${x.p[0].toFixed(6)}`).join(";");
    const bearings = w.pts.map((x) => `${x.b},30`).join(";");
    const radiuses = w.pts.map(() => RADIUS_M).join(";");
    return { url: `${base}/route/v1/driving/${coords}?bearings=${bearings}&radiuses=${radiuses}&continue_straight=true&overview=false`, lengthM: w.lengthM };
  }

  // זמן הדרך של הקו (שניות) מתשובת OSRM, רק כשהדרך שנמצאה באורך ה-shape.
  // optM — אורך הקיצור: דרך שקרובה יותר לקיצור מאשר ל-shape היא הקיצור עצמו (העיקוף נפל בין שתי נקודות).
  // כל קטע בין שתי נקודות נבדק לחוד: קטע קצר מדי — OSRM נסע בו בקיצור, אין זמן. קטע ארוך מדי (נקודה
  // שנצמדה לרמפה או למסלול הנגדי) — מוחלף לפי המהירות בשאר הקטעים, כשהם לפחות 80% מהאורך.
  function lineSecFrom(json, lengthM, optM) {
    const r = json && json.code === "Ok" && json.routes && json.routes[0];
    if (!r || !(r.duration > 0) || !(lengthM > 0)) return null;
    if (optM > 0 && r.distance < (lengthM + optM) / 2) return null;
    const legs = r.legs || [];
    if (legs.length < 2) return Math.abs(r.distance - lengthM) <= LENGTH_TOLERANCE * lengthM ? r.duration : null;
    const legM = lengthM / legs.length, tol = LENGTH_TOLERANCE * legM + 30;
    let sec = 0, m = 0;
    for (const l of legs) {
      if (l.distance < legM - tol) return null;
      if (l.distance <= legM + tol) { sec += l.duration; m += legM; }
    }
    return m >= 0.8 * lengthM && sec > 0 ? sec * lengthM / m : null;
  }

  // הקיצור כמעט לא חוסך זמן: פחות מ-10% מהזמן בדרך של הקו, וגם פחות מ-2 דקות
  function notFaster(optSec, lineSec) {
    return optSec > 0 && lineSec > 0 && optSec >= (1 - MIN_SAVING) * lineSec && lineSec - optSec < MIN_SAVING_SEC;
  }
  const minutes = (sec) => (sec > 0 ? +(sec / 60).toFixed(1) : null);
  const minText = (sec) => { const m = sec / 60; return m < 10 ? m.toFixed(1).replace(/\.0$/, "") : String(Math.round(m)); };

  // נימוק ל"ספק" כשהקיצור כמעט לא חוסך זמן
  function slowShortcutReason(excessKm, optSec, lineSec) {
    return `הדרך הקצרה קצרה ב-${excessKm.toFixed(1)} ק"מ, אבל כמעט לא חוסכת זמן לפי הניווט (כ-${minText(lineSec)} דק' בדרך של הקו מול כ-${minText(optSec)} דק' בקיצור).`;
  }

  window.KavBugData = {
    CITIES,
    cityNames: Object.keys(CITIES),
    haversine,
    analyzeCity,
    applyRoadDistances,
    snapStopsToShape,
    navTime: { lineWaypoints, lineTimeUrl, lineSecFrom, notFaster, minutes, slowShortcutReason },
    addCity: function (name, obj) {
      CITIES[name] = obj;
      if (!window.KavBugData.cityNames.includes(name)) window.KavBugData.cityNames.push(name);
    },
  };
})();
