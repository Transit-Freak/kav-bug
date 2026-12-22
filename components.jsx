// הנתונים (JSON) נשארים באתר של הריפו; הקוד עצמו מועתק גם ל-kavbochan.app/kavbug/
const KB_DATA = window.KAVBUG_DATA_BASE || "";
/* קו באג — רכיבי UI */

function fmt(n, d = 1) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

// מועד הסריקה היומית הבאה. הסריקה רצה בתוך line-history.yml של ריפו
// kav-bochan (cron '30 7 * * *' = 07:30 UTC), והתוצאות מסתנכרנות לכאן
// זמן קצר אחרי. מחושב ב-UTC ומוצג בזמן-המקומי של המבקר. ההערה הקודמת
// ציינה 03:00 והחישוב 08:00 — המשתמש ראה מועד שלא תואם שום דבר אמיתי.
function nextWeeklyRun(from) {   // השם ההיסטורי נשמר; הסריקה יומית
  const d = from ? new Date(from) : new Date();
  const todayAtRunTime = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 7, 30, 0);
  const addDays = d.getTime() >= todayAtRunTime ? 1 : 0;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + addDays, 7, 30, 0));
}

// מועד העדכון הבא לפי תאריך הנתונים: אם המועד כבר עבר והנתונים לא התעדכנו — "מתעכב", לא שעה שהייתה
function nextRunText(generatedAt, now) {
  const t = now ? new Date(now) : new Date();
  const next = nextWeeklyRun(generatedAt || t);
  if (generatedAt && t.getTime() > next.getTime()) return "העדכון הבא מתעכב. הנתונים הם מ-" + new Date(generatedAt).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" });
  return "העדכון האוטומטי הבא: " + next.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

const SEV_LABEL = { high: "חמור", medium: "בינוני", low: "קל", ok: "תקין" };

// גרסת האפליקציה — *גרסה אחת ליום*: כל השינויים של אותו יום מתועדים תחת אותו
// מספר, ומצטברים לאותה רשומת-יומן. (חותם-ה-cache KAVBUG_BUILD ב-index.html הוא
// ערך נפרד שמוגדל בכל פריסה, כדי שקבצים ישנים לא יישארו ב-cache.)
const KAVBUG_VERSION = "5.1";

// קטגוריית-תצוגה נפרדת ל"אמיתי" שה-OSRM סותר: קו-ההשוואה קצר יותר על
// הנייר, אבל הניווט האובייקטיבי מראה שהמסלול כבר כמעט מיטבי — הפער כנראה
// נובע מהבדלי שרטוט בין הקווים או מאי-דיוק ברשת המפה, לא מעיקוף בשטח.
// ההכרעה בנתונים לא משתנה — רק ההצגה מפרידה, כדי שקידוד-בעייתי אמיתי לא
// יתערבב עם חשדות-מפה (בקשת משתמש: אותו מקטע הופיע כ"אמיתי" בעשרות קווים).
// var/function (לא const) — כדי שיחצו גם את סביבות ה-eval של הבדיקות
var MAP_DOUBT = "חשד שרטוט/מפה";
// מקטע ראשון/אחרון בנסיעה או ליד מסוף: קטגוריה נפרדת, בעדיפות נמוכה ולא בספירת "אמיתי"
var EDGE_CAT = "תחנה ראשונה / אחרונה";
function dispVerdict(i) { return (i && i.edge) ? EDGE_CAT : (i && i.verdict === "אמיתי" && i.osrmFlag === "worth-review") ? MAP_DOUBT : (i ? i.verdict : ""); }
// "מוצא<->יעד-מק"ט#" (route_long_name) → "מוצא ← יעד" קריא
// זמני הנסיעה לפי הניווט, כשחושבו שניהם: בדרך של הקו ובדרך הקצרה
function navTimeText(i) {
  if (!i || !(i.lineMin > 0) || !(i.optMin > 0)) return "";
  const m = (x) => (x < 10 ? String(+x.toFixed(1)) : String(Math.round(x)));
  return `בדרך של הקו כ-${m(i.lineMin)} דק', בדרך הקצרה כ-${m(i.optMin)} דק'`;
}
function fmtDir(d) {
  if (!d) return "";
  const parts = String(d).split("<->");
  if (parts.length !== 2) return d;
  const clean = (x) => x.replace(/-\d+[א-ת#]?#?$/, "").trim();
  return clean(parts[0]) + " ← " + clean(parts[1]);
}
// "10388-1-1" (route_desc: מק"ט-כיוון-חלופה) → "כיוון 1 · חלופה 1 · מק״ט 10388"
function fmtRd(rd) {
  if (!rd) return "";
  const p = String(rd).split("-");
  if (p.length < 3) return rd;
  // חלופה מוצגת כמו שהיא ברישוי — '#' או '0' הן החלופה הראשית (בקשת משתמש:
  // להציג את הסימן עצמו, פחות טקסט)
  return `כיוון ${p[1]} · חלופה ${p[2]}`;
}
function mapDoubtTitle(i) { return `קו ההשוואה${i.ref ? ` (${i.ref})` : ""} קצר יותר על הנייר, אבל לפי ניווט אובייקטיבי (OSRM) המסלול כבר כמעט מיטבי (פי ${i.optRatio ?? "?"} מהדרך הקצרה בכביש) — ההפרש כנראה נובע מהבדל שרטוט בין הקווים או מאי-דיוק ברשת המפה, לא מעיקוף אמיתי בשטח.`; }

// יומן שינויים — מוצג בלחיצה על מספר הגרסה. הראש = הגרסה הנוכחית.
const CHANGELOG = [
  { version: "5.1", date: "6.8.2026", items: [
    "הקטע הכתום מדויק יותר (בקשת משתמש): לולאות והלוך-חזור מסומנים עכשיו בשלמותם — מנקודת העזיבה של המסלול הסביר ועד החזרה אליו, כולל נקודת-הפנייה (קו 547, קו 283) — במקום רק הנקודות שכבר צברו סטייה גדולה.",
    "ובכיוון השני: הכתום לא נמתח יותר מאות מטרים על דרך תקינה כשנקודות הקו דלילות (קו 46 טירת הכרמל) — קצה הסימון נחתך בנקודה שבה הקו באמת מתרחק מהמסלול הסביר.",
  ] },
  { version: "5.0", date: "6.8.2026", items: [
    "לחיצה על \"הצג על המפה\" ממקדת עכשיו את המפה בתקלה עצמה (המקטע הכתום וקו-ההשוואה) במקום בכל מסלול הקו (בקשת משתמש). הקו המלא עדיין מצויר — אפשר להתרחק ידנית.",
    "בשורת המקטע ובפאנל: קודם כיוון הקו וספרת החלופה, ורק אחר-כך מאיפה-לאיפה — בלי צורך לגלול (בקשת משתמש). החלופה מוצגת כמו שהיא ברישוי ('#' או '0' = החלופה הראשית).",
    "נוספה העיר של המקטע השגוי (📍) ליד שם המקטע — בטבלה ובפאנל. נשלפת מנתוני התחנות של משרד התחבורה; תופיע החל מהסריקה היומית הבאה.",
    "הסריקה היומית אוחדה לצינור אחד עם שאר אתרי הקו הבוחן: קובץ ה-GTFS יורד פעם אחת ומשמש את כולם, והתוצאות מסונכרנות לכאן אוטומטית.",
  ] },
  { version: "4.9", date: "4.8.2026", items: [
    "הפרדה ברורה בין בעיית-קידוד אמיתית לחשד-מפה (בקשת משתמש): \"אמיתי\" שניווט-הרכב סותר אותו (המסלול כבר כמעט מיטבי, אך קו-ההשוואה קצר על הנייר) מוצג עכשיו כקטגוריה נפרדת \"חשד שרטוט/מפה\" עם צ'יפ-סינון משלה והסבר מלא — במקום דגל ⚠️ קטן ליד \"אמיתי\". המקרה שחשף: מקטע בית ספר נטופה בנוף הגליל שסומן \"אמיתי\" בעשרות קווים בגלל הפרש-שרטוט של ~100 מ' מול קו 34. ארצית: 33 מתוך 150 ה\"אמיתיים\" עברו לקטגוריה החדשה.",
    "סיכומי \"עיקופים אמיתיים\" ו\"ק\"מ מבוזבזים\" (עירוני וארצי) לא כוללים יותר את חשדות-המפה.",
    "רשומות כפולות בדוח הארצי (אותו קו ואותו מקטע פעמיים — וריאנטים זהים) מאוחדות בתצוגה.",
    "המק״ט מוצג מתחת למספר הקו בטבלה, והחיפוש עובד גם לפי יעד ולפי מק״ט (בקשת משתמש).",
    "הסריקה הארצית רצה מעכשיו כל בוקר במקום פעם בשבוע, מיושרת לצינור היומי של הקו בזמן (אחרי חלון הפרסום של משרד התחבורה, ~11:00) — אותו קובץ, אותו בוקר, כמו צינור אחד (בקשת משתמש).",
    "לכל ממצא מוצג עכשיו גם כיוון-הנסיעה של הקו (🧭 מוצא ← יעד) וגם המזהה המלא של הווריאנט — כיוון, חלופה ומק״ט (אותם מזהים כמו באתר \"הקו בזמן\") — בטבלה ובפאנל, כולל קישור ישיר לדף הקו בהקו בזמן. הנתונים נכנסים לדוח מהסריקה הבאה ואילך (בקשת משתמש).",
  ] },
  { version: "4.8", date: "19.7.2026", items: [
    "\"קו באג · רכבות\" (השוואת לוח-הזמנים הרשמי מול אתר רכבת ישראל) הופסק. פנינו לרכבת ישראל בבקשה מפורשת לאשר שימוש ב-API הציבורי שלהם לצורך הכלי, והם השיבו בסירוב — הנימוק שניתן הוא הצורך לשמור על יציבותן וזמינותן של המערכות והשירותים המיועדים לכלל ציבור הנוסעים. בהתאם לכך, הופסקה כל שאילתה מול ה-API של רכבת ישראל (אוטומטית וידנית כאחד), וסריקת \"קו באג · רכבות\" הוסרה גם מהעדכון השבועי האוטומטי.",
  ] },
  { version: "4.7", date: "7.7.2026", items: [
    "נוסתה והוסרה קטגוריית-הכרעה נפרדת (\"חשד עיקוף — רק לפי רכב\", מגרסה 4.6) למקטעים בלי קו-אוטובוס אחר שמוכיח דרך קצרה יותר, שנבדקה מול ניווט-רכב אובייקטיבי בלבד. בבדיקה התברר שגיאומטרית אי-אפשר להבדיל בין עיקוף מיותר אמיתי לבין הסבר לגיטימי (למשל כביש מפוצל שדורש נסיעה לצומת-מעבר כדי להגיע לצד השני של התחנה) — לשניהם אותה חתימה גיאומטרית בדיוק. בלי הוכחת-קו אמיתית זה לא מספיק מדויק כדי להציג כממצא.",
  ] },
  { version: "4.6", date: "6.7.2026", items: [
    "בדיקת-ניווט אובייקטיבית (OSRM) הורחבה מ\"ספק\" בלבד לכל המקטעים המסומנים — לכל אחד יש עכשיו גם מרחק-נסיעה-אופטימלי לפי רכב, להשוואה. כשההכרעה \"אמיתי\" אך הניווט מראה שהמקטע כבר קרוב-לאופטימלי, הוא מסומן ⚠️ לבדיקה (בלי לשנות את ההכרעה אוטומטית — ייתכן שזו כניסה תקינה לצומת ולא עיקוף).",
    "תוקן סימון-שווא אפשרי בבדיקת-הניווט: מקטע שבו האוטובוס קצר מהמסלול-האופטימלי-לרכב (ולא רק דומה לו) כבר לא מסומן לבדיקה — זה קורה כשלאוטובוס יש גישה לרחוב הסגור לרכב פרטי (למשל רחוב-שכונתי), ולא מעיד על טעות בזיהוי.",
    "תוקן דיווח-שווא נוסף מאותה משפחת-תקלות (הצמדה למסלול חוצה-עצמו, ראו גרסה 3.17): קווים 34/36 (\"דליה\") וקו 97 (סביבת \"זמיר\") דיווחו על עיקוף גדול שלא היה קיים בפועל, כי נקודת-המדידה נתקעה על חצייה שגויה של המסלול. נוסף מבחן ישיר שמשווה את נקודת-המדידה למיקום האמיתי של התחנה — מזהה את התקלה גם כשהבדיקה הקודמת (מרחק לאורך המסלול בלבד) פספסה אותה, בלי לפסול בטעות מקטעים תקינים שנראים דומים במבט ראשון.",
    "נוספה קטגוריית-הכרעה חדשה: \"חשד עיקוף (רק לפי רכב)\" — מקטעים שאין להם אף קו-אוטובוס אחר שמוכיח דרך קצרה יותר (ולכן הגלאי הרגיל לא רואה אותם בכלל), אבל המרחק המצויר גדול משמעותית מהקו-האווירי בין שתי התחנות. נבדקים בנפרד מול ניווט-רכב אובייקטיבי, ומאושרים רק אם גם הניווט מראה פער גדול. זו קטגוריה נפרדת מ\"אמיתי\" — פחות ודאית, כי אין כאן הוכחת-קו, רק פער-גיאומטרי ואישור-רכב בודד.",
    "תוקן: במקטעי \"חשד עיקוף (רק לפי רכב)\" שיש בהם לולאה (למשל כניסה למתחם), הקטע הכתום סימן רק את הכניסה והיציאה מהלולאה ולא אותה עצמה — כי בלי קו-ייחוס ירוק, הזיהוי נפל לבדיקה חלשה יותר (נסיגה על ציר ישר בין שתי התחנות, שלא תופסת לולאה שלמה). עכשיו משתמשים בדרך-הקצרה-בכביש (הסגול) כרפרנס במקומו, וכל הלולאה מסומנת.",
    "הרחבת-אזהרה בהסבר של \"חשד עיקוף (רק לפי רכב)\": יתכן שהפער מוסבר על-ידי מסדרון-תח\"צ ייעודי (כמו נתיב-BRT/מטרונית) שרכב פרטי לא יכול לנסוע בו — ה-OSRM לא רואה נתיבים כאלה, כך שהמרחק-האופטימלי-לרכב שהוא מחשב אינו רלוונטי במקרה כזה.",
    "מקטעי \"חשד עיקוף (רק לפי רכב)\" שצורתם חוזרת כמעט לאותה נקודה שממנה יצאו לפני שממשיכים הלאה (סימן לגישה לתחנת-קצה בדרך-ללא-מוצא, כמו בית-חולים) הוסרו מהקטגוריה — בבדיקה התברר שזה חל על רוב המקטעים (כ-70%!), כנראה גישה לגיטימית ולא עיקוף-צד. הקטגוריה ירדה מ-445 ל-137 רשומות.",
    "תוקן: כשה-OSRM לא באמת מסיים ליד התחנה (למשל תחנת-מוצא/מסוף עם גישה פרטית שהוא לא רואה, ומצמיד לכביש ציבורי קרוב אבל שונה) — המקטע לא מאושר, כי ההשוואה לא אמינה. הוריד את \"חשד עיקוף (רק לפי רכב)\" מ-137 ל-110 רשומות.",
    "תוקן זיהוי-רטרייס חלקי: הבדיקה הקודמת (התקדמות על ציר מוצא-יעד) פספסה מקטעים שהלוך-חזור בהם מתלכד בכיוונו עם היעד הסופי (למשל קו 45 \"עלמה 1\"←\"עלמה 2\" — 27% מהמקטע חוזר על עצמו, לא זוהה). נוסף מבחן ישיר על הגאומטריה עצמה (נקודה קרובה לנקודה מוקדמת יותר באותו מקטע), בלי תלות בכיוון. הוריד את \"חשד עיקוף (רק לפי רכב)\" מ-110 ל-28 רשומות — רוב מה שנשאר קודם התברר כאותה תקלה בדיוק.",
  ] },
  { version: "4.5", date: "4.7.2026", items: [
    "בתצוגת \"כל הארץ\" מוצג עכשיו מתי מתוכנן העדכון האוטומטי הבא — כדי שיהיה ברור שהדוח מתעדכן פעם בשבוע (לא בכל רגע), ולא ייראה כאילו הוא \"תקוע\".",
  ] },
  { version: "4.4", date: "2.7.2026", items: [
    "עדכון-הנתונים השבועי אוחד לריצה אחת: מוריד את קובץ ה-GTFS הארצי פעם אחת בלבד (עם ניסיונות-חוזרים אם השרת נופל), ומריץ עליו גם את סריקת \"כל הארץ\" וגם את השוואת-הרכבות. אם השוואת-הרכבות נכשלת או לא מחזירה תוצאות (למשל אם שרת חיצוני לא זמין) — הדוח הקודם נשמר במקום להימחק.",
    "מגמות: כל עדכון שומר את הסיכום היומי (עיקופים אמיתיים, ק\"מ מבוזבזים ביום), וב\"כל הארץ\" מוצגת שורת-מגמה מול הריצה הקודמת (▲/▼).",
    "כפתור \"🚩 דיווח\" בכל שורת-עיקוף (וגם בתצוגה המורחבת של קו נבחר) — פותח חלון קצר לבחירת סיבה ושליחה, כדי לדווח כשההכרעה נראית לא-נכונה.",
  ] },
  { version: "4.3", date: "1.7.2026", items: [
    "בדוח הארצי: מקטעים שסומנו \"ספק\" נבדקים עכשיו גם מול ניווט-רכב אובייקטיבי (הדרך הקצרה בכביש בין אותן שתי תחנות) — אם הקו נוסע פי 1.5+ מהאופטימום זה עיקוף אמיתי, ואם הוא כבר קרוב-לאופטימלי אין עיקוף בפועל. פותר את רוב מקרי ה\"ספק\" באופן דטרמיניסטי במקום להשאיר אותם פתוחים.",
    "במפה: כשקיים חישוב-ניווט כזה מוצג קו סגול מקווקו נוסף — \"הדרך הקצרה בכביש\".",
  ] },
  { version: "4.2", date: "16.6.2026", items: [
    "במפה: קטעי הלוך-חזור (שהקו נוסע על אותו כביש פעמיים) מוצגים עכשיו כשני קווים מקבילים — כל כיוון בנתיב שלו (הסטה קלה ימינה) — כך קל לראות את הנסיעה הכפולה.",
    "חיפוש עיר ב\"כל הארץ\": מקלידים שם-עיר (בחיפוש הראשי או בתוך החלון) ומקבלים מיד את כל העיקופים של אותה עיר מהדוח המוכן — כולל הבזבוז היומי, ולחיצה להצגה על המפה — *בלי להעלות קובץ GTFS*. חיפוש-העיר זמין מיד עם פתיחת החלון. בלחיצה על עיקוף המפה עוברת אוטומטית לתצוגה מפורטת והקו מצויר מהמסלול המלא — פחות \"ריחוף\".",
    "פחות תקלות-שווא בדוח הארצי: כשוריאנט של הקו עוצר בתחנות-ביניים *בתוך* מקטע ה\"עיקוף\" (כיסוי-שכונה), הוא מסומן עכשיו כ\"כיסוי לגיטימי\" ולא כעיקוף מיותר — כי זו בחירת-מסלול שמשרתת נוסעים, לא בזבוז. הבדיקה לפי רצף-הנסיעה (לא רק קרבה למסלול), כדי לא לבלבל עם קו שעובר ליד תחנות ששירת קודם. סך הבזבוז היומי הארצי מחושב מעיקופים אמיתיים בלבד.",
    "דיוק בהשוואת מקטעים: כשקו-ההשוואה מגיע למקטע מציר-כניסה אחר לגמרי (התחנה-הקודמת שלו רחוקה מאות מטרים מזו של הקו הנבדק), הוא כבר לא נחשב \"ספק\" אלא \"לא ניתן להשוואה\" — כי שני הקווים לא באמת חולקים את אותו מקטע. כך נמנע גם זוג קווים מבלבל על המפה שנראה רץ במקומות שונים.",
    "במפה: כשרק חלק מהמקטע בזבזני — הקו עוקב אחרי המסלול ואז עושה הלוך-חזור או בליטה — מסומן בכתום *רק החלק המיותר*, לא כל הקטע מתחנה לתחנה. הזיהוי מאחד בליטה-צידית ונסיגה/הלוך-חזור, כך שגם הלוך-חזור ארוך על אותו כביש מסומן במלואו (לא רק הכיכר בקצה). כשכל המקטע הוא העיקוף (לולאה שלמה) הוא מסומן במלואו. חל *באותו אופן בשתי התצוגות* — העלאת GTFS ידנית וגם \"כל הארץ\".",
    "בתצוגת \"כל הארץ\": בלחיצה על קו, הפאנל הצדדי מציג עכשיו את פרטי-העיקוף — קו, מפעיל, מקטע, ההכרעה, ק\"מ מיותרים והבזבוז היומי, וקו-ההשוואה — במקום מסך \"בחרו עיר / העלו קובץ\" שלא היה רלוונטי. נוסף כפתור חזרה לרשימה.",
    "במפה: הקו הירוק (\"הדרך הקצרה\" שהקו היה יכול לנסוע) מוצג עכשיו *במלואו* ולא חתוך — כך רואים בבירור את החלופה הקצרה מול העיקוף הכתום. קודם, כשהקו הנבדק משוטט בשטח, החיתוך הסתיר את רוב הדרך הקצרה והשאיר רסיס מבלבל.",
    "במפה: תוקן סימון-כתום-שווא — כשגם הדרך-הקצרה (הירוק) עושה את אותה עקיפה (למשל עלייה לצומת וחזרה *לפני* כניסה לישוב), הקטע המשותף כבר לא נצבע ככתום. הנסיגה/הלוך-חזור נמדדת עכשיו לאורך הדרך-הקצרה, כך שמסומן רק מה שהקו הנבדק עושה *יותר* ממנה — לא מה ששניהם עושים יחד.",
  ] },
  { version: "4.1", date: "14.6.2026", items: [
    "תוקן: במצב \"דווח על תקלה\" שמות-תחנות ארוכים גלשו מחוץ למקומם (בעיקר במחשב) — עכשיו הם נשברים לשורה במקום לחרוג.",
  ] },
  { version: "4.0", date: "14.6.2026", items: [
    "תצוגת \"כל הארץ\" — דוח מוכן של כל העיקופים בכל קווי התחבורה בישראל, נטען מיד גם בטלפון (בלי להעלות קובץ). נסרק מראש ומתעדכן אוטומטית אחת לשבוע מהנתונים הרשמיים של משרד התחבורה. אפשר לסנן, לחפש, וללחוץ על כל שורה כדי לראות את הקו על המפה — כל מסלול הקו בכחול, המקטע הבעייתי בכתום, וקו-ההשוואה בירוק.",
    "חישוב בזבוז יומי: לכל עיקוף מוצג כמה ק\"מ הוא מבזבז ביום עמוס (העיקוף × מספר הנסיעות ביום), וגם סך-הכל ארצי. אפשר למיין לפי זה.",
  ] },
  { version: "3.17", date: "14.6.2026", items: [
    "תוקנה תקלת-שווא נדירה: כשמסלול הקו חוצה את עצמו, ההצמדה-לכביש עלולה הייתה \"להיתקע\" ולמדוד מקטע בין שתי תחנות סמוכות כאורך כל הלולאה — ולדווח עיקוף ענק שלא קיים. נוסף שומר שמזהה הצמדה לא-אמינה ומדלג על המקטע.",
  ] },
  { version: "3.16", date: "13.6.2026", items: [
    "גלאי הלולאה: קו-השוואה ישמש כהוכחה ל\"סיבוב מיותר\" רק אם הוא מגיע לתחנה הראשונה בקטע מאותה תחנה-קודמת כמו הקו הנבדק. אם הוא מגיע מתחנה אחרת — הוא הגיע לקטע בדרך אחרת, והסיבוב הוא תמרון-היפוך הנובע מכיוון-הנסיעה, לא בזבוז. כך נמנע סימון-שווא, וסיבובים מיותרים אמיתיים (שבהם ההשוואה מאותו כיוון) נשמרים.",
  ] },
  { version: "3.15", date: "13.6.2026", items: [
    "בוטל שינוי קודם בגלאי-הלולאה (סינון לפי זווית-הגעה) — הוא לא היה הפתרון הנכון ועלול היה לפסול קווים בטעות. חוזרים למצב הקודם עד שיוגדר קריטריון מתאים.",
  ] },
  { version: "3.13", date: "13.6.2026", items: [
    "תוקנה רגרסיה: סינון שהוסף קודם לגלאי-הלולאה מחק בטעות לולאות אמיתיות — הוחזר. הקו-הירוק (מסלול קו-ההשוואה) ממשיך להופיע גם עבור לולאות.",
  ] },
  { version: "3.12", date: "13.6.2026", items: [
    "עכשיו אפשר לעצור גם את *עיבוד הקובץ* באמצע (לא רק את איתור-העיר): לחיצה על ה-✕ או על \"✕ בטל עיבוד\" בזמן הסריקה הארוכה עוצרת מיד את העיבוד ומחזירה את החלון. קודם ה-✕ היה מושבת בזמן טעינה.",
  ] },
  { version: "3.11", date: "13.6.2026", items: [
    "אפשר עכשיו לעצור את איתור-העיר באמצע: בטעות-כתיב או רשת איטית, לחיצה על \"✕ עצור את האיתור\" (או על ה-✕ לסגירה) מבטלת את החיפוש מיד — בלי לחכות שייגמר.",
    "מספור הגרסאות עבר למבנה דו-ספרתי פשוט (גדולה.קטנה) — הגרסה הקודמת 1.3.11 היא כעת 3.11. ההיסטוריה הישנה ביומן נשמרה כפי שהייתה.",
  ] },
  { version: "1.3.10", date: "13.6.2026", items: [
    "הקו הירוק (מסלול קו-ההשוואה) מצויר עכשיו גם עבור לולאות/כיכרות — קודם הוא לא הופיע במפה עבור תקלות מסוג \"סיבוב מיותר\".",
  ] },
  { version: "1.3.9", date: "13.6.2026", items: [
    "תוקן: קו-השוואה שנוסע בין שתי התחנות בכיוון הפוך לא ישמש יותר להוכחת עיקוף — ייתכן שהוא על רחובות חד-סטריים אחרים, ואורכו אינו מעיד על מסלול קצר בכיוון הנבדק. המקטע מסומן \"לא ניתן להשוואה\".",
    "תוקן: \"לולאה\" מזוהה עכשיו רק כשהמסלול חוזר לאחור וממשיך קדימה (הלוך-חזור ממשי). נסיגה בקצה המקטע בעת גישה לתחנה/מסוף אינה נספרת יותר כלולאה — מנע סימון-שווא של עיקוף.",
  ] },
  { version: "1.3.8", date: "13.6.2026", items: [
    "תוקן: עיקוף שבו הקו חוזר לאחור על צירו (לולאה/הלוך-חזור) מסומן עכשיו \"אמיתי\" גם כשקו-ההשוואה מגיע מכיוון אחר — המדידה מתחילה מתחנת-התקלה עצמה ולא מהתחנה הקודמת.",
    "כשההשוואה נקייה (אותו זוג-תחנות עוקב, אותו ציר-כניסה) ויחס המרחקים גבוה מספיק — המקטע מסומן \"אמיתי\" גם אם הבליטה-הצידית דומה לקו-ההשוואה. \"מבנה כביש משותף\" חל רק כשהאורכים קרובים.",
    "גרסאות חדשות נטענות עכשיו מיד בכל מכשיר (כולל נייד) — נוסף חותם-גרסה לקבצים, כך שאין יותר צורך לנקות cache או לרענן בכוח כדי לראות את העדכון.",
  ] },
  { version: "1.3.7", date: "10.6.2026", items: [
    "קווים שהמנוע פסל כ\"לא ניתן להשוואה\" (קו-ייחוס מכיוון/ענף שונה, כמו קו 159 מול 152) הועברו לטאב נפרד \"לא רלוונטי\" — הם אינם מזהמים יותר את \"אמיתי\" ולא את \"ספק\".",
  ] },
  { version: "1.3.6", date: "10.6.2026", items: [
    "תוקן: עיקוף עם בליטה/לולאה ייחודית גדולה מסומן עכשיו \"אמיתי\" גם כשקו-הייחוס עובר דרך תחנות-ביניים (קודם נדחה כ\"לא ניתן להשוואה\"). הגאומטריה גוברת על היריסטיקת-הרצף. (קו 882: בליטה 513 מ'.)",
  ] },
  { version: "1.3.5", date: "10.6.2026", items: [
    "גלאי הסיבוב מתעלם עכשיו מקו-ייחוס ש*מסיים את מסלולו* באחת התחנות (הוא עושה משם קפיצה קצרה למסוף, לא חוצה את הקטע) — כמו קו 50 מול קו 14א. כך לא מסומן סיבוב על בסיס השוואה לא-תקפה.",
  ] },
  { version: "1.3.4", date: "10.6.2026", items: [
    "תיקון חשוב: ההכרעה (כולל פסילת השוואות מכיוון מנוגד/שונה) מחושבת עכשיו תמיד — גם בלי AI. קודם, באתר ללא שרת-AI, קווים שהמנוע פסל (כמו קו 126, כיוון מנוגד 161°) הוצגו בטעות כתקלות; עכשיו הם מסוננים אוטומטית לקבוצת \"בספק\".",
  ] },
  { version: "1.3.3", date: "10.6.2026", items: [
    "סיבוב בכיכר מסומן עכשיו רק כשקו אחר עובר את אותו קטע בדרך *קצרה יותר* (הוכחה שהסיבוב מיותר). כיכר לבדה — לא תקלה. הכרטיס מציין מול איזה קו ההשוואה.",
  ] },
  { version: "1.3.1", date: "10.6.2026", items: [
    "גלאי הסיבוב מוגבל למקטעים עירוניים קצרים בלבד (מנע התראת-שווא של 27 ק\"מ על מקטע בין-עירוני).",
  ] },
  { version: "1.3.0", date: "10.6.2026", items: [
    "גלאי \"סיבוב מיותר\" חדש: מזהה קווים שמקיפים כיכר (≥1.15 סיבובים) באמצע המסלול — תקלה שהגלאי הקודם פספס. מבדיל סיבוב-מיותר מתמרון-היפוך לגיטימי בקצה הקו ומ\"זרוע\" שמשרתת תחנה.",
  ] },
  { version: "1.2.0", date: "10.6.2026", items: [
    "כל עיר בארץ: אפשר להקליד שם של כל עיר בחלון ההעלאה — המערכת מאתרת את גבולותיה אוטומטית (OpenStreetMap). נשלח רק שם-העיר; קובץ ה-GTFS נשאר במכשיר.",
  ] },
  { version: "1.1.3", date: "10.6.2026", items: [
    "תיקון: קווים שבהם הנציג שנבחר היה חסר מסלול (shape) הוצגו כקווים ישרים בין תחנות בלבד (במצב דיווח) ולא נותחו. ה-worker מעדיף עכשיו נציג עם מסלול — כך מסלול הקו האמיתי מוצג ומנותח. (נדרשת העלאה מחדש של קובץ ה-GTFS.)",
  ] },
  { version: "1.1.2", date: "10.6.2026", items: [
    "קו-ייחוס בתחנת-קצה: כשהקו שמשמש להשוואה מתחיל/מסיים את מסלולו באחת התחנות, הוא אינו מסדרון-מעבר תקף — והמקטע מסומן \"לא ניתן להשוואה\" (כמו קו 174 שמבצע לולאת-שירות לשכונה, מול קו 171 שמוצאו שם).",
  ] },
  { version: "1.1.1", date: "10.6.2026", items: [
    "צמצום התראות-שווא נוסף: קו שנוסע כמעט בדיוק את המרחק האווירי בין שתי תחנות (מסלול ישר) מסומן כ\"רעש\" — גם כשמדידת קו-הייחוס יצאה קצרה מהרגיל (ארטיפקט).",
  ] },
  { version: "1.1.0", date: "10.6.2026", items: [
    "מנוע אבחון מקומי חכם: ההכרעה קוראת עכשיו את צורת המסלול עצמו (קואורדינטות) ולא רק יחס-מרחקים — מבדיל לולאה/בליטה ייחודית (\"אמיתי\") מהתפתלות של מבנה-כביש משותף (\"כיסוי לגיטימי\"). פועל בדפדפן, ללא שרת.",
  ] },
  { version: "1.0.1", date: "10.6.2026", items: [
    "תיקון התראות-שווא: קו שמגיע למקטע משותף מכיוון/ענף-רשת שונה (תחנה-קודמת רחוקה ואין קו שחולק את ציר-הכניסה) מסומן כעת \"לא ניתן להשוואה\" — ולא כעיקוף.",
  ] },
  { version: "1.0.0", date: "10.6.2026", items: [
    "השקה ראשונה — איתור עיקופים ופערים בקווי תחבורה ציבורית.",
    "העלאת קובץ GTFS של משרד התחבורה ועיבוד מקומי בדפדפן בלבד.",
    "אימות תקלות באמצעות AI (🤖 ניתוח AI) עם נפילה ל\"⚡ אבחון מהיר\" דטרמיניסטי.",
  ] },
];

// תיבות גאוגרפיות מוכנות לערים נפוצות [minLat, minLng, maxLat, maxLng]
const CITY_PRESETS = [
  { name: "באר שבע", bbox: [31.18, 34.74, 31.31, 34.86] },
  { name: "תל אביב-יפו", bbox: [32.02, 34.74, 32.13, 34.82] },
  { name: "ירושלים", bbox: [31.74, 35.16, 31.83, 35.25] },
  { name: "חיפה", bbox: [32.76, 34.94, 32.84, 35.06] },
  { name: "ראשון לציון", bbox: [31.94, 34.74, 32.02, 34.83] },
  { name: "פתח תקווה", bbox: [32.07, 34.85, 32.13, 34.92] },
  { name: "אשדוד", bbox: [31.76, 34.61, 31.84, 34.69] },
  { name: "נתניה", bbox: [32.28, 34.83, 32.36, 34.89] },
];

// ממיר שם-עיר ל-bbox דרך OpenStreetMap/Nominatim. נשלח *רק שם-העיר* — קובץ ה-GTFS
// נשאר מקומי. מחזיר { bbox:[minLat,minLng,maxLat,maxLng], display }.
async function geocodeCityBBox(name, signal) {
  const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=he&countrycodes=il&q=" +
    encodeURIComponent(name);
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal });
  if (!res.ok) throw new Error("geocode-" + res.status);
  const arr = await res.json();
  if (!arr || !arr.length || !arr[0].boundingbox) throw new Error("not-found");
  const bb = arr[0].boundingbox.map(Number); // [minLat, maxLat, minLng, maxLng]
  return { bbox: [bb[0], bb[2], bb[1], bb[3]], display: arr[0].display_name };
}

function UploadModal({ open, onClose, onProcess, onCancel, job }) {
  const [cityText, setCityText] = React.useState(CITY_PRESETS[0].name);
  const [geo, setGeo] = React.useState({ status: "idle" });
  const [file, setFile] = React.useState(null);
  const [drag, setDrag] = React.useState(false);
  const inputRef = React.useRef(null);
  const abortRef = React.useRef(null);
  if (!open) return null;

  const busy = job && job.status === "running";
  const locating = geo.status === "locating";

  const pick = (f) => { if (f) setFile(f); };

  // ביטול האיתור באמצע (טעות-כתיב / רשת איטית) — עוצר את בקשת ה-OSM ומחזיר ל-idle.
  const cancelLocate = () => { if (abortRef.current) abortRef.current.abort(); };
  // סגירת החלון: בזמן עיבוד GTFS פעיל — מבטל את העיבוד (עוצר את ה-worker); אחרת
  // מבטל איתור-עיר תלוי וסוגר. כך ה-✕ עוצר טעינה גם באמצע סריקה ארוכה.
  const handleClose = () => {
    if (busy) { if (onCancel) onCancel(); onClose(); return; }
    cancelLocate();
    onClose();
  };

  // סורק: אם השם תואם עיר מוכרת — bbox מיידי (ללא רשת); אחרת מאתר דרך OSM.
  const onScan = async () => {
    const name = cityText.trim();
    if (!file || !name) return;
    const p = CITY_PRESETS.find((x) => x.name === name);
    if (p) { onProcess(file, p.bbox, p.name); return; }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setGeo({ status: "locating" });
    try {
      const r = await geocodeCityBBox(name, ctrl.signal);
      setGeo({ status: "idle" });
      onProcess(file, r.bbox, name);
    } catch (e) {
      if (e && e.name === "AbortError") { setGeo({ status: "idle" }); return; } // בוטל ע"י המשתמש
      setGeo({ status: "error", msg: `לא הצלחתי לאתר את "${name}". בדקו את האיות, או בחרו עיר מהרשימה.` });
    } finally {
      abortRef.current = null;
    }
  };

  return (
    <div className="modal-overlay" onClick={() => { if (!busy) handleClose(); }}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>העלאת קובץ GTFS</h2>
          <button className="x" onClick={handleClose} title={busy ? "בטל עיבוד" : "סגור"}>×</button>
        </div>

        <p className="modal-note">
          הורידו פעם אחת את <b>israel-public-transportation.zip</b> מאתר משרד התחבורה
          (<a className="mot-link" href="https://gtfs.mot.gov.il/gtfsfiles/" target="_blank" rel="noopener noreferrer">https://gtfs.mot.gov.il/gtfsfiles/</a>),
          ואז גררו אותו לכאן (או לחצו לבחירה). העיבוד מתבצע <b>במכשיר שלכם בלבד</b> — הקובץ לא נשלח לשום מקום.
        </p>

        <label className="field-label">עיר לסריקה</label>
        <input
          className="select"
          list="kavbug-city-presets"
          value={cityText}
          disabled={busy || locating}
          placeholder="הקלידו שם עיר (למשל: כפר סבא)"
          onChange={(e) => { setCityText(e.target.value); if (geo.status !== "idle") setGeo({ status: "idle" }); }}
        />
        <datalist id="kavbug-city-presets">
          {CITY_PRESETS.map((p) => <option key={p.name} value={p.name} />)}
        </datalist>
        <p className="modal-hint">כל עיר בארץ — מאתר את גבולותיה אוטומטית. (רק שם-העיר נשלח לאיתור; הקובץ נשאר במכשירכם.)</p>

        <div
          className={"drop " + (drag ? "over " : "") + (file ? "has " : "")}
          onClick={() => !busy && inputRef.current.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream,multipart/x-zip"
            style={{ display: "none" }}
            onChange={(e) => pick(e.target.files[0])}
          />
          {file ? (
            <div className="drop-file">
              <span className="zip">ZIP</span>
              <div>
                <div className="fn">{file.name}</div>
                <div className="fs num">{(file.size / 1048576).toFixed(0)} MB</div>
              </div>
            </div>
          ) : (
            <div className="drop-empty">
              <div className="up">⬆</div>
              <div>גררו לכאן את ה-ZIP, או לחצו לבחירה</div>
            </div>
          )}
        </div>

        {busy ? (
          <div className="progress">
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: Math.round((job.pct || 0) * 100) + "%" }}></div>
            </div>
            <div className="progress-text">
              <span>{job.phase || "מעבד…"}</span>
              <span className="num">{Math.round((job.pct || 0) * 100)}%</span>
            </div>
            <button className="btn-secondary" onClick={handleClose} style={{ marginTop: "0.6rem" }}>
              ✕ בטל עיבוד
            </button>
          </div>
        ) : locating ? (
          <button className="btn-primary" onClick={cancelLocate}>
            ✕ עצור את האיתור…
          </button>
        ) : (
          <button
            className="btn-primary"
            disabled={!file || !cityText.trim()}
            onClick={onScan}
          >
            {file ? `סרוק את ${cityText.trim() || "העיר"}` : "בחרו קובץ כדי להתחיל"}
          </button>
        )}

        {geo.status === "error" && (
          <div className="job-error">{geo.msg}</div>
        )}
        {job && job.status === "error" && (
          <div className="job-error">{job.message}</div>
        )}
        {busy && (
          <p className="modal-hint">הניתוח עשוי לקחת 1–4 דקות לקובץ המלא. אפשר להשאיר את החלון פתוח.</p>
        )}
      </div>
    </div>
  );
}

function TopBar({ query, setQuery, onSelect, cityNames, onUpload, onInfo, onReport, onCountry }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const q = query.trim();
  // אותו נירמול כמו בחיפוש הראשי: גרשיים עבריים ורווחים כפולים
  const nrm = (t) => String(t || "").replace(/[\u05F3']/g, "'").replace(/[\u05F4"]/g, '"').replace(/\s+/g, " ");
  const matches = cityNames.filter((c) => nrm(c).includes(nrm(q)));
  return (
    <header className="topbar">
      <div className="brand">
        <span className="glyph" aria-hidden="true">
          <svg viewBox="0 0 140 90" width="22" height="22" aria-hidden="true">
            <line x1="18" y1="64" x2="122" y2="64" stroke="#1f9d57" strokeWidth="9" strokeLinecap="round" />
            <polyline points="18,64 44,18 70,64 96,18 122,64" fill="none" stroke="#ef8a17" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="18" cy="64" r="9" fill="#fff" />
            <circle cx="122" cy="64" r="9" fill="#fff" />
          </svg>
        </span>
        <div>
          <h1>קו באג</h1>
          <p className="tag">איתור קטעים מיותרים בקווי תחבורה</p>
        </div>
      </div>
      <div className="spacer"></div>
      <button className="icon-btn" onClick={onInfo} title="איך זה עובד">?</button>
      <button className="report-btn" onClick={onReport} title="דווח על קו עם תקלה שלא זוהתה">
        <span className="u-ico">⚑</span>דווח על תקלה
      </button>
      <button className="upload-btn" onClick={onUpload}>
        <span className="u-ico">⬆</span>העלאת GTFS
      </button>
      <div className="search" ref={ref}>
        <input
          value={query}
          placeholder="הקלידו עיר לסינון הדוח (למשל: ירושלים)…"
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !q || !onCountry) return;
            setOpen(false);
            // כל עיר → ישר מהדוח הארצי (בלי העלאה). "כל הארץ"/"הארץ" → כל הארץ.
            onCountry(/^(כל ?הארץ|הארץ|הכל)$/.test(q) ? undefined : q);
          }}
        />
        <span className="icon"></span>
        {open && (matches.length > 0 || q) && (
          <div className="suggest">
            {/* ראשי: כל עיר ישר מהדוח הארצי — בלי העלאה */}
            {q && onCountry && (
              <a className="suggest-country" href={/^(כל ?הארץ|הארץ|הכל)$/.test(q) ? homeHref() : "#עיר/" + encodeURIComponent(q)}
                onClick={(e) => { if (!plainClick(e)) return; setOpen(false); onCountry(q); }}>
                <span className="plus">🌍</span>
                <span>הצג עיקופים ב“{q}” — מיד מהדוח הארצי, בלי להעלות קובץ</span>
              </a>
            )}
            {/* ערים-הדגמה מובְנות (דמו) */}
            {matches.map((c) => (
              <button key={c} onClick={() => { onSelect(c); setOpen(false); }}>
                <span className="dot"></span>{c} <span className="demo-tag">· הדגמה</span>
              </button>
            ))}
            {/* העמקה אופציונלית */}
            {q && (
              <button className="suggest-upload" onClick={() => { setOpen(false); onUpload(); }}>
                <span className="plus">+</span>
                <span>או: העלו GTFS כדי לחקור את “{q}” לעומק</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

// חלון דיווח על עיקוף ספציפי (🚩) — שונה מ-ReportPanel (שם המשתמש מדווח על
// *תקלה שלא זוהתה*; כאן המשתמש מדווח על *הכרעה קיימת* — למשל זיהוי-שגוי,
// תקלה שכבר תוקנה, וכו'). שולח ל-Formspree; בכשל — נופל ל-mailto.
function IssueReportModal({ issue, onClose }) {
  const REASONS = [
    "הזיהוי שגוי — זה לא עיקוף מיותר",
    "התקלה כבר תוקנה / הקו שונה",
    "התחנות או המסלול לא מדויקים בנתונים",
    "יש לי מידע נוסף על הקו הזה",
    "אחר",
  ];
  const [reason, setReason] = React.useState(REASONS[0]);
  const [message, setMessage] = React.useState("");
  const [status, setStatus] = React.useState("idle"); // idle | sending | sent | mailfallback
  if (!issue) return null;

  const mailtoLink = () => {
    const subject = encodeURIComponent("דיווח על עיקוף — קו " + issue.line);
    const body = encodeURIComponent(
      "קו: " + issue.line + "\n" +
      "מפעיל: " + (issue.operator || "") + "\n" +
      "מקטע: " + (issue.from || "") + " → " + (issue.to || "") + "\n" +
      "הכרעה: " + (issue.verdict || "") + "\n" +
      "סיבת-הדיווח: " + reason + "\n" +
      "הודעה: " + (message || "(אין)")
    );
    return "mailto:shlomihartman@gmail.com?subject=" + subject + "&body=" + body;
  };

  const submit = async () => {
    setStatus("sending");
    try {
      const r = await fetch("https://formspree.io/f/xlgyoryn", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          line: issue.line, operator: issue.operator, from: issue.from, to: issue.to,
          verdict: issue.verdict, reason, message,
          pageUrl: (typeof window !== "undefined" && window.location) ? window.location.href : "",
        }),
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      setStatus("sent");
    } catch (e) {
      if (typeof window !== "undefined") window.location.href = mailtoLink();
      setStatus("mailfallback");
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal report-issue-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🚩 דיווח על קו {issue.line}</h2>
          <button className="x" onClick={onClose}>×</button>
        </div>
        <p className="modal-note"><b>{issue.from}</b> → <b>{issue.to}</b>{issue.operator ? " · " + issue.operator : ""}</p>
        {status === "sent" ? (
          <p className="modal-note">תודה! הדיווח נשלח בהצלחה. ✅</p>
        ) : status === "mailfallback" ? (
          <p className="modal-note">לא הצלחנו לשלוח ישירות — נפתח לך אימייל מוכן לשליחה. אם לא נפתח אצלכם, אפשר לשלוח ידנית ל-shlomihartman@gmail.com.</p>
        ) : (
          <>
            <label className="report-field">
              <span>סיבת הדיווח</span>
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            <label className="report-field">
              <span>הודעה (רשות)</span>
              <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="פרטים נוספים…" />
            </label>
            <button className="btn-primary report-submit" disabled={status === "sending"} onClick={submit}>
              {status === "sending" ? "שולח…" : "שליחת דיווח"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// חלון "כל הארץ" — טוען דוח ארצי מוכן (country-scan.json) שנסרק מראש ע"י
// scan-country.js (ומתעדכן אוטומטית ע"י GitHub Action). מאפשר לראות את כל
// העיקופים בארץ מהטלפון בלי לעבד GTFS — פשוט קורא תוצאה מוכנה.
// בעיה שנמצאה מול הדרך הקצרה ברכב (OSRM) ולא מול קו אחר
function isNavIssue(i) { return !!(i && (i._nav || i.type === "ניווט")); }
function isGpsIssue(i) { return !!(i && i.type === "gps"); }
// כמה חזקה הראיה לממצא GPS (gps-scan.js, שדה evidence)
const GPS_EVIDENCE = { strong: "ראיה חזקה: האוטובוסים נראו ב-GPS מחוץ למסלול המתוכנן", near: "ראיה בינונית: נקודות ה-GPS בקטע קרובות למסלול המתוכנן" };
// הלשונית הפעילה: "lines" (ברירת מחדל) | "nav" (#nav) | "gps" (#gps)
// ההגדרות מהאזור האישי של הקו הבוחן (kavbochan.app/account → קו באג, my-place.js): מצב הפתיחה של הדוח הארצי.
// המפתחות vtab/vf/vfg/vsort/vcity; המפתחות on/sc/ty/real/km/day/seen שייכים להתראות של האזור האישי
const KB_TP = (() => { try { return window.KBToolPrefs ? (window.KBToolPrefs("kavbug") || {}) : {}; } catch (e) { return {}; } })();
// מסנן ההכרעה ההתחלתי של כל לשונית
function tabFilter(t) {
  if (t === "lines") return ["אמיתי", "חשד שרטוט/מפה", "כיסוי לגיטימי", "ספק", "לא ניתן להשוואה", "רעש", "תחנה ראשונה / אחרונה", "הכל"].includes(KB_TP.vf) ? KB_TP.vf : "אמיתי";
  if (t === "gps") return ["חשד לקידוד מיותר", "דילוג על תחנות", "כנראה עבודות תשתית", "הכל"].includes(KB_TP.vfg) ? KB_TP.vfg : "הכל";
  return "אמיתי";
}
function countryHashTab() {
  if (window.__kbCountryTab) return window.__kbCountryTab;
  try {
    const h = decodeURIComponent((window.location.hash || "").slice(1));
    if (h === "nav" || h === "gps") return h;
    // בלי לשונית בכתובת (ובלי קישור עמוק אחר) — הלשונית שנבחרה באזור האישי
    if (!h && (KB_TP.vtab === "nav" || KB_TP.vtab === "gps")) return KB_TP.vtab;
    return "lines";
  } catch (e) { return "lines"; }
}
function isNavHash() { return countryHashTab() === "nav"; }
// לשוניות, שורות וחיפוש-עיר הם קישורים אמיתיים (נפתחים בלשונית חדשה ב-Ctrl/גלגלת/לחיצה ארוכה).
// לחיצה רגילה נשארת בתוך הדף: plainClick(e) — האם לטפל בלחיצה כאן ולבטל את הניווט
function plainClick(e) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return false;
  e.preventDefault(); return true;
}
const homeHref = () => window.location.pathname + window.location.search;
// אותו מבנה כמו קישור השיתוף 🔗 (‎#עיקוף/קו~מפעיל~מ~עד‎), שנקרא בטעינה
const issueHref = (i) => "#עיקוף/" + [i.line, i.operator, i.from, i.to].map(encodeURIComponent).join("~");
// שתי ההכרעות של בדיקת ה-GPS
const GPS_CODING = "חשד לקידוד מיותר", GPS_WORKS = "כנראה עבודות תשתית", GPS_SKIP = "דילוג על תחנות";
function CountryModal({ open, onClose, onPick, initialCity, inline }) {
  const [data, setData] = React.useState(null);
  const [err, setErr] = React.useState(null);
  const [history, setHistory] = React.useState(null); // מגמות: [{date,totalLines,realCount,totalWasteDayKm}]
  const [reportIssue, setReportIssue] = React.useState(null); // עיקוף שנבחר לדיווח (🚩) | null
  const [filter, setFilter] = React.useState(() => tabFilter(countryHashTab()));
  const [gpsData, setGpsData] = React.useState(null); // gps-scan.json — לשונית "לפי GPS בפועל"
  // שתי לשוניות באותה כתובת: "lines" = השוואה לקווים אחרים (ברירת המחדל, כמו תמיד),
  // "nav" = השוואה לניווט ברכב (type "ניווט"). הלשונית נשמרת ב-#nav בלבד — לא נוגעים
  // בפורמטים הקיימים (#עיר/…, #עיקוף/…), כך שקישורים ישנים מתנהגים בדיוק כמו קודם.
  // לשונית שלישית "gps" = לפי GPS בפועל (#gps), מקובץ נפרד gps-scan.json — לא משנה את מספרי שתי האחרות.
  const [tab, setTabRaw] = React.useState(() => countryHashTab());
  const setTab = React.useCallback((t, keepFilter) => {
    setTabRaw(t); window.__kbCountryTab = t; // נשמר גם כשהרשימה מתחלפת בפאנל-עיקוף וחוזרת
    if (!keepFilter) setFilter(tabFilter(t));
    try {
      const cur = decodeURIComponent((window.location.hash || "").slice(1));
      const base = window.location.pathname + window.location.search;
      const tabHash = cur === "nav" || cur === "gps";
      if (t !== "lines" && (!cur || tabHash)) window.history.replaceState(null, "", base + "#" + t);
      else if (t === "lines" && tabHash) window.history.replaceState(null, "", base);
    } catch (e) { /* ignore */ }
  }, []);
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState(KB_TP.vsort === "excess" ? "excess" : "waste"); // "waste" = מבזבז/יום | "excess" = ק"מ מיותרים
  const [cityText, setCityText] = React.useState("");
  const [city, setCity] = React.useState(null); // { name, bbox:[minLat,minLng,maxLat,maxLng] } | null
  const [cityGeo, setCityGeo] = React.useState({ status: "idle" }); // idle|locating|error
  // איתור עיר → תיבה גאוגרפית (presets מיידי, אחרת OSM). מסנן את הדוח לאזור העיר.
  const lookupCity = React.useCallback((name) => {
    name = (typeof name === "string" ? name : "").trim();
    if (!name) { setCity(null); setCityGeo({ status: "idle" }); return; }
    const p = (typeof CITY_PRESETS !== "undefined" ? CITY_PRESETS : []).find((x) => x.name === name);
    if (p) { setCity({ name, bbox: p.bbox }); setCityGeo({ status: "idle" }); return; }
    setCityGeo({ status: "locating" });
    geocodeCityBBox(name)
      .then((r) => { setCity({ name, bbox: r.bbox }); setCityGeo({ status: "idle" }); })
      .catch(() => setCityGeo({ status: "error" }));
  }, []);
  // גאומטריות — מובאות פעם אחת, בפעם הראשונה שמבקשים מפה
  const geoRef = React.useRef(null);
  const withGeo = React.useCallback(async (i) => {
    if (i._g == null) return i;                      // קובץ מלא — הכול כבר בפנים
    if (!geoRef.current) {
      geoRef.current = fetch(KB_DATA + "country-geo.json?v=" + (window.KAVBUG_BUILD || ""))
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
    }
    const geo = await geoRef.current;
    return { ...i, ...(geo[i._g] || {}) };
  }, []);
  // קישור עמוק: נקרא פעם אחת אחרי שהנתונים נטענו
  const deepDone = React.useRef(false);
  React.useEffect(() => {
    if (deepDone.current || !data || !gpsData) return;
    deepDone.current = true;
    const h = decodeURIComponent((window.location.hash || "").slice(1));
    let m = h.match(/^עיר\/(.+)$/);
    if (m) { setCityText(m[1]); lookupCity(m[1]); return; }
    // "לפתוח על העיר שלי" (האזור האישי) — רק בלי קישור עמוק לעיר או לעיקוף
    if (KB_TP.vcity === "mine" && !/^עיקוף\//.test(h) && window.KBMyCity) {
      const mc = window.KBMyCity("kavbug");
      if (mc) { setCityText(mc); lookupCity(mc); return; }
    }
    m = h.match(/^עיקוף\/(.+)$/);
    if (m) {
      const [ln, op, from, to] = m[1].split("~").map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } });
      const hit = ((data && data.issues) || []).concat((gpsData && gpsData.issues) || []).find((i) => String(i.line) === ln && i.operator === op && i.from === from && i.to === to);
      const hg = hit && (hit.hasGeo != null ? hit.hasGeo : ((hit.seg && hit.seg.length > 1) || (hit.refGeom && hit.refGeom.length > 1)));
      if (hit) { setQ(ln); if (isNavIssue(hit)) setTab("nav"); else if (isGpsIssue(hit)) setTab("gps"); if (onPick && hg) withGeo(hit).then(onPick); }
    }
  }, [data, gpsData, onPick, lookupCity, withGeo, setTab]);
  React.useEffect(() => {
    if ((!open && !inline) || data || err) return;
    // קודם הקובץ הרזה (~100KB — טבלה בלי גאומטריות); אם עוד לא קיים
    // בסנכרון, נסיגה לקובץ המלא. הגאומטריה נטענת בנפרד רק כשפותחים מפה.
    const v = "?v=" + (window.KAVBUG_BUILD || "");
    fetch(KB_DATA + "country-scan-lite.json" + v)
      .then((r) => { if (!r.ok) throw new Error("no-lite"); return r.json(); })
      .catch(() => fetch(KB_DATA + "country-scan.json" + v)
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }))
      .then(setData)
      .catch((e) => setErr(e.message || String(e)));
  }, [open, inline, data, err]);
  // בדיקת ה-GPS (gps-scan.json) — נכשלת בשקט: בלי קובץ הלשונית פשוט ריקה
  React.useEffect(() => {
    if ((!open && !inline) || gpsData) return;
    fetch(KB_DATA + "gps-scan.json?v=" + (window.KAVBUG_BUILD || ""))
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((g) => setGpsData(g && Array.isArray(g.issues) ? g : { issues: [] }))
      .catch(() => setGpsData({ issues: [] }));
  }, [open, inline, gpsData]);
  // מגמות (history.json) — נכשל בשקט (אין שורת-מגמה אם אין קובץ, לא שגיאה).
  React.useEffect(() => {
    if ((!open && !inline) || history) return;
    fetch(KB_DATA + "history.json?v=" + (window.KAVBUG_BUILD || ""))
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((h) => setHistory(Array.isArray(h) ? h : []))
      .catch(() => setHistory([]));
  }, [open, inline, history]);
  // עיר התחלתית (מחיפוש-העיר הראשי). null מנקה את הסינון (חזרה לכל הארץ).
  React.useEffect(() => {
    if (!open && !inline) return;
    if (typeof initialCity === "string" && initialCity) { setCityText(initialCity); lookupCity(initialCity); }
    else if (initialCity === null) { setCity(null); setCityText(""); setCityGeo({ status: "idle" }); }
  }, [open, inline, initialCity, lookupCity]);
  const allIssues = React.useMemo(() => {
    const seen = new Set(); const out = [];
    for (const i of (data && data.issues) || []) {
      const k = [i.line, i.operator, i.from, i.to, i.excessKm].join("|");
      if (seen.has(k)) continue;
      seen.add(k); out.push(i);
    }
    return out;
  }, [data]);
  // בלי "תחנה ראשונה / אחרונה" — קטגוריה נפרדת שמוצגת בסוף הרשימה
  const navCount = React.useMemo(() => allIssues.filter((i) => isNavIssue(i) && !i.edge).length, [allIssues]);
  const linesCount = React.useMemo(() => allIssues.filter((i) => !isNavIssue(i) && !i.edge).length, [allIssues]);
  const isNav = tab === "nav", isGps = tab === "gps";
  const navVerified = data && data.navigationScan && data.navigationScan.status === "completed";
  const gpsIssues = (gpsData && gpsData.issues) || [];
  // כל הספירות/סינונים/סטטיסטיקות מחושבים רק על הלשונית הפעילה
  const issues = React.useMemo(() => isGps ? gpsIssues : allIssues.filter((i) => isNavIssue(i) === isNav), [allIssues, isNav, isGps, gpsIssues]);
  // ה-return המותנה חייב לבוא אחרי כל קריאות ה-hooks — כשהוא היה לפני
  // ה-useMemo, מספר ה-hooks השתנה בין רינדורים וזו קריסה שמחכה לקרות
  if (!open && !inline) return null;
  // נירמול: גרש עברי (׳) וגרש מקלדת (') זהים, וכך גם גרשיים (״/"),
  // ורווחים כפולים מתכווצים — בלי זה "בית ש'ן" לא מצא את "בית ש׳ן"
  const norm = (t) => String(t || "").replace(/[׳']/g, "'").replace(/[״"]/g, '"').replace(/\s+/g, " ").toLowerCase();
  const qn = norm(q.trim());
  const bb = city && city.bbox;
  const inCity = (i) => !bb || (i.lat != null && i.lat >= bb[0] && i.lat <= bb[2] && i.lng >= bb[1] && i.lng <= bb[3]);
  const cityIssues = issues.filter(inCity);
  const shown = cityIssues.filter((i) =>
    (filter === "הכל" || dispVerdict(i) === filter) &&
    (!qn || norm((i.line || "") + " " + (i.operator || "") + " " + (i.from || "") + " " + (i.to || "") + " " + (i.dir || "") + " " + (i.rd || "")).includes(qn))
  ).sort((a, b) => ((a.edge ? 1 : 0) - (b.edge ? 1 : 0)) || (sort === "excess" ? (b.excessKm - a.excessKm) : ((b.wasteDayKm || 0) - (a.wasteDayKm || 0))));
  const count = (v) => v === "הכל" ? cityIssues.length : cityIssues.filter((i) => dispVerdict(i) === v).length;
  const cityReal = cityIssues.filter((i) => dispVerdict(i) === "אמיתי").length;
  const cityWaste = Math.round(cityIssues.filter((i) => dispVerdict(i) === "אמיתי").reduce((s, i) => s + (i.wasteDayKm || 0), 0));
  const vClass = (v) => v === GPS_CODING ? "real" : v === GPS_WORKS || v === GPS_SKIP ? "doubt" : v === "אמיתי" ? "real" : v === "רעש" ? "noise" : v === "ספק" ? "doubt" : v === "כיסוי לגיטימי" ? "cover" : v === MAP_DOUBT ? "mapdbt" : v === EDGE_CAT ? "edge" : "incomp";
  // מגמה ארצית: משווה את הרשומה האחרונה ב-history.json לזו שלפניה. רק בתצוגת
  // "כל הארץ" (לא כשמסוננים לעיר — history הוא סיכום ארצי בלבד).
  // רשומה פגומה ב-history.json (null או בלי תאריך) לא מפילה את דף הבית — כמו בגרף שליד
  const histOk = Array.isArray(history) ? history.filter((h) => h && h.date) : [];
  const trend = (tab === "lines" && !city && histOk.length >= 2) ? (() => {
    const last = histOk[histOk.length - 1], prev = histOk[histOk.length - 2];
    return { last, prev, dReal: last.realCount - prev.realCount, dWaste: Math.round((last.totalWasteDayKm || 0) - (prev.totalWasteDayKm || 0)) };
  })() : null;
  const trendArrow = (d) => d > 0 ? "▲" : d < 0 ? "▼" : "–";
  // גרף מגמה: history.json צובר נקודה ליום, וה-UI הציג רק הפרש בין שתי
  // הריצות האחרונות. "כמה ק"מ מבוזבזים בארץ, ומה הכיוון" הוא הנתון החזק
  // ביותר שיש כאן — SVG ידני, בלי ספרייה, בהתאם לגישת ה-no-build של האתר.
  const spark = (tab === "lines" && !city && history && history.length >= 3) ? (() => {
    const pts = history.filter((h) => h && h.totalWasteDayKm != null).slice(-60);
    if (pts.length < 3) return null;
    const vals = pts.map((h) => h.totalWasteDayKm);
    const min = Math.min(...vals), max = Math.max(...vals), rng = (max - min) || 1;
    const W = 280, H = 44;
    const xy = vals.map((v, i) => [
      (i / (vals.length - 1)) * W,
      H - 4 - ((v - min) / rng) * (H - 10),
    ]);
    return {
      d: xy.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" "),
      area: "M0 " + H + " " + xy.map((p) => "L" + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ") + " L" + W + " " + H + " Z",
      last: xy[xy.length - 1], W, H, min, max,
      from: pts[0].date, to: pts[pts.length - 1].date, n: pts.length,
    };
  })() : null;
  const content = (
    <>
        <div className="country-city">
          {/* בדף הראשי העיר נבחרת בשדה החיפוש שלמעלה (שדה אחד); בחלון נפרד — כאן */}
          {!inline && <><input
            className="country-cityinput" value={cityText}
            placeholder="הקלידו עיר (למשל: באר שבע) — או השאירו ריק לכל הארץ"
            onChange={(e) => setCityText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") lookupCity(cityText); }}
          />
          <button className="btn-secondary country-citybtn" onClick={() => lookupCity(cityText)}>אתר</button></>}
          {city && <button className="chip chip-city on" onClick={() => { setCity(null); setCityText(""); setCityGeo({ status: "idle" }); }}>✕ {city.name}</button>}
          {cityGeo.status === "locating" && <span className="modal-hint" style={{ margin: 0 }}>מאתר…</span>}
          {cityGeo.status === "error" && <span className="modal-hint" style={{ margin: 0, color: "var(--high)" }}>העיר לא נמצאה</span>}
        </div>
        {!data && !err && <p className="modal-hint">טוען דוח ארצי…</p>}
        {err && <div className="job-error">לא הצלחתי לטעון את הדוח הארצי ({err}). ייתכן שהוא טרם נוצר.</div>}
        {data && (
          <>
            <div className="country-tabs" role="tablist" aria-label="סוג הבדיקה">
              <a role="tab" aria-selected={tab === "lines"} className={"country-tab" + (tab === "lines" ? " on" : "")} href={homeHref()} onClick={(e) => { if (plainClick(e)) setTab("lines"); }}>
                🚌 השוואה לקווים אחרים <span className="chip-n">{linesCount}</span>
              </a>
              <a role="tab" aria-selected={isNav} className={"country-tab" + (isNav ? " on" : "")} href="#nav" onClick={(e) => { if (plainClick(e)) setTab("nav"); }}>
                🚗 השוואה לניווט ברכב <span className="chip-n">{navVerified ? navCount : "לא הושלמה"}</span>
              </a>
              <a role="tab" aria-selected={isGps} className={"country-tab" + (isGps ? " on" : "")} href="#gps" onClick={(e) => { if (plainClick(e)) setTab("gps"); }}>
                🛰️ לפי GPS בפועל <span className="chip-n">{gpsIssues.length}</span>
              </a>
            </div>
            {isGps ? (
            <p className="modal-hint">
              מקטעים במסלול המתוכנן שהאוטובוסים כמעט לא נוסעים בהם בפועל לפי ה-GPS (פחות מ-20% מהנסיעות, לפחות 15 נסיעות בשבועיים), ועוקפים אותם בדרך קצרה יותר. בכתום המקטע המתוכנן, בירוק הדרך בפועל. פערי דיווח אינם נחשבים דילוג. נדרשת דרך חלופית שנצפתה בשלושה ימים לפחות. סטייה קצרה ללא ראיות נוספות מסומנת "סיבה לא ידועה".
              {" · "}{city ? city.name + " · " : ""}<b>{cityIssues.length}</b> מקטעים
              {gpsData && gpsData.linesChecked ? " · " + Number(gpsData.linesChecked).toLocaleString("he-IL") + " קווים עם GPS · " + Number(gpsData.ridesChecked || 0).toLocaleString("he-IL") + " נסיעות" : ""}
              {gpsData && gpsData.totalLines ? " · כיסוי " + Math.round(100 * gpsData.linesChecked / gpsData.totalLines) + "% מהחלופות" : ""}
              {gpsData && gpsData.ambiguousLines ? " · " + gpsData.ambiguousLines + " חלופות עם כמה מסלולים ממתינות להתאמה" : ""}
              {gpsData && gpsData.generatedAt ? " · עודכן " + new Date(gpsData.generatedAt).toLocaleDateString("he-IL") : ""}
              {onPick ? " · לחצו על שורה כדי להציג על המפה 🗺️" : ""}
            </p>
            ) : isNav ? (
            <p className="modal-hint">
              {!navVerified && <><strong>הבדיקה המלאה לא הושלמה. אפס תוצאות אינו אומר שאין בעיות.</strong><br /></>}
              כל מקטע בין שתי תחנות מושווה לדרך הקצרה ברכב, מאותו כביש ובאותו כיוון נסיעה, בלי פרסות ובלי דרכים לא סלולות. לרוב ההבדל נובע מכביש חסום או נתיב תח"צ — לבדיקה.
              {" · "}{city ? city.name + " · " : ""}<b>{cityIssues.filter((i) => !i.edge).length}</b> מקטעים
              {cityIssues.some((i) => i.edge) ? " · ועוד " + cityIssues.filter((i) => i.edge).length + " בתחנה ראשונה / אחרונה" : ""}
              {data.generatedAt ? " · עודכן " + new Date(data.generatedAt).toLocaleDateString("he-IL") : ""}
              {onPick ? " · לחצו על שורה כדי להציג על המפה 🗺️" : ""}
            </p>
            ) : (
            <p className="modal-hint">
              {city
                ? <>{city.name} · <b>{cityReal}</b> עיקופים אמיתיים{cityWaste ? <> · <b>{cityWaste.toLocaleString("he-IL")} ק"מ מבוזבזים ביום עמוס</b></> : null}</>
                : <>{Number(data.totalLines).toLocaleString("he-IL")} קווים נסרקו · <b>{issues.filter((i) => dispVerdict(i) === "אמיתי").length}</b> עיקופים אמיתיים · <b>{Math.round(issues.filter((i) => dispVerdict(i) === "אמיתי").reduce((s2, i) => s2 + (i.wasteDayKm || 0), 0)).toLocaleString("he-IL")} ק"מ מבוזבזים ביום עמוס</b></>}
              {" · "}<b>{cityIssues.filter((i) => !i.edge).length}</b> מקטעים
              {cityIssues.some((i) => i.edge) ? " · ועוד " + cityIssues.filter((i) => i.edge).length + " בתחנה ראשונה / אחרונה" : ""}
              {data.generatedAt ? " · עודכן " + new Date(data.generatedAt).toLocaleDateString("he-IL") : ""}
              {onPick ? " · לחצו על שורה כדי להציג על המפה 🗺️" : ""}
            </p>
            )}
            <p className="modal-hint next-run">
              🕐 {nextRunText(data.generatedAt)}
            </p>
            {spark && (
              <div className="kb-spark" style={{ margin: "6px 0 10px" }}>
                <svg width={spark.W} height={spark.H} viewBox={"0 0 " + spark.W + " " + spark.H}
                  role="img" aria-label={"מגמת הק\"מ המבוזבזים ביום עמוס לאורך " + spark.n + " מדידות"}
                  style={{ maxWidth: "100%", overflow: "visible" }}>
                  <path d={spark.area} fill="rgba(239,138,23,.14)" />
                  <path d={spark.d} fill="none" stroke="#ef8a17" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  <circle cx={spark.last[0]} cy={spark.last[1]} r="3.5" fill="#ef8a17" />
                </svg>
                <div className="modal-hint" style={{ margin: 0 }}>
                  מגמת הק&quot;מ המבוזבזים ביום עמוס · {spark.n} מדידות מ-{new Date(spark.from).toLocaleDateString("he-IL")} ·
                  טווח {Math.round(spark.min).toLocaleString("he-IL")}–{Math.round(spark.max).toLocaleString("he-IL")} ק&quot;מ
                </div>
              </div>
            )}
            {trend && (trend.dReal !== 0 || trend.dWaste !== 0) && (
              <p className="trend-line">
                מאז הריצה הקודמת ({new Date(trend.prev.date).toLocaleDateString("he-IL")}):{" "}
                <span className={"trend-val " + (trend.dReal > 0 ? "up" : trend.dReal < 0 ? "down" : "")}>
                  {trendArrow(trend.dReal)} {Math.abs(trend.dReal)} עיקופים
                </span>
                {" · "}
                <span className={"trend-val " + (trend.dWaste > 0 ? "up" : trend.dWaste < 0 ? "down" : "")}>
                  {trendArrow(trend.dWaste)} {Math.abs(trend.dWaste).toLocaleString("he-IL")} ק"מ ביום
                </span>
              </p>
            )}
            <div className="country-controls">
              {(isGps ? [GPS_CODING, GPS_SKIP, GPS_WORKS, "הכל"] : isNav ? [...new Set(issues.map(dispVerdict).filter((v) => v && v !== EDGE_CAT))].concat([EDGE_CAT, "הכל"]) : ["אמיתי", MAP_DOUBT, "כיסוי לגיטימי", "ספק", "לא ניתן להשוואה", "רעש", EDGE_CAT, "הכל"]).map((v) => (
                <button key={v} className={"chip chip-" + vClass(v) + (filter === v ? " on" : "")} onClick={() => setFilter(v)}>
                  {v} <span className="chip-n">{count(v)}</span>
                </button>
              ))}
              <button className={"chip chip-sort" + (sort === "waste" ? " on" : "")} onClick={() => setSort(sort === "waste" ? "excess" : "waste")}>
                {sort === "waste" ? "↓ מיון: מבזבז/יום" : "↓ מיון: ק\"מ מיותרים"}
              </button>
              <input className="country-search" value={q} placeholder="חיפוש קו / מק״ט / יעד / מפעיל / תחנה…" onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="country-table">
              <table>
                <thead><tr>
                  <th scope="col">קו</th><th scope="col">מפעיל</th><th scope="col">מקטע</th>
                  <th scope="col" aria-sort={sort === "excess" ? "descending" : "none"}>מיותר</th>
                  <th scope="col" aria-sort={sort === "waste" ? "descending" : "none"}>מבזבז/יום</th>
                  <th scope="col">{isGps ? "נסעו בו" : isNav ? "ברכב" : "מול"}</th><th scope="col">הכרעה</th><th scope="col"><span className="sr-only">פעולות</span></th>
                </tr></thead>
                <tbody>
                  {shown.map((i, k) => {
                    const hasGeo = i.hasGeo != null ? i.hasGeo : ((i.seg && i.seg.length > 1) || (i.refGeom && i.refGeom.length > 1));
                    return (
                      <tr key={k} className={onPick && hasGeo ? "clickable" : ""}
                        onClick={onPick && hasGeo ? (e) => {
                          // Ctrl/גלגלת על מספר הקו (קישור) — לשונית חדשה; לחיצה רגילה — מציגים כאן
                          if (e.target.closest && e.target.closest("a[href]")) { if (!plainClick(e)) return; }
                          withGeo(i).then(onPick);
                        } : undefined}
                        tabIndex={onPick && hasGeo ? 0 : undefined}
                        onKeyDown={onPick && hasGeo ? ((e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); withGeo(i).then(onPick); } }) : undefined}
                        aria-label={onPick && hasGeo ? ("הצגת קו " + i.line + " " + i.from + " עד " + i.to + " על המפה") : undefined}
                        title={onPick && hasGeo ? "הצג על המפה" : ""}>
                        <td className="num">{onPick && hasGeo ? <a className="row-link" href={issueHref(i)} tabIndex={-1}>{i.line}</a> : i.line}{i.rd ? <div className="line-mkt" title="מק״ט — מספר הרישוי של הקו במשרד התחבורה">{String(i.rd).split("-")[0].replace(/^0+/, "")}</div> : null}</td>
                        <td>{i.operator}</td>
                        <td className="seg">{i.rd || i.dir ? <div className="seg-dir" title="כיוון הנסיעה של הקו שבו נמצא המקטע">🧭 {i.rd ? fmtRd(i.rd) : null}{i.rd && i.dir ? <> · </> : null}{i.dir ? fmtDir(i.dir) : null}</div> : null}{i.from} → {i.to}{i.city ? <span className="seg-city" title="העיר של המקטע השגוי"> · 📍 {i.city}</span> : null}{onPick && hasGeo ? <span className="map-ico"> 🗺️</span> : null}
                          {isNav && i.optKm != null ? <div className="nav-km">האוטובוס {fmt(i.optKm + (i.excessKm || 0))} ק"מ · הדרך הקצרה ברכב {fmt(i.optKm)} ק"מ</div> : null}
                          {isNav && navTimeText(i) ? <div className="nav-km">{navTimeText(i)}</div> : null}
                          {isGps && i.segKm != null ? <div className="nav-km">מתוכנן {fmt(i.segKm)} ק"מ · בפועל {fmt(i.gpsKm)} ק"מ</div> : null}
                          {isGps && GPS_EVIDENCE[i.evidence] ? <div className="nav-km">{GPS_EVIDENCE[i.evidence]}</div> : null}
                          {(isNav || isGps) && i.reason ? <div className="nav-reason">{i.reason}</div> : null}</td>
                        <td className="num">{i.excessKm} ק"מ</td>
                        <td className="num waste" title={i.tripsDay ? i.tripsDay + " נסיעות ביום עמוס" : ""}>{i.wasteDayKm != null ? i.wasteDayKm + " ק\"מ" : "—"}</td>
                        <td className="num" title={isGps ? (i.ridesChecked + " נסיעות נבדקו" + (i.evidenceDays ? " · דרך חלופית ב-" + i.evidenceDays + " ימים · ביטחון " + i.confidence : "") + (i.since ? " · לא עוברים כאן מ-" + new Date(i.since).toLocaleDateString("he-IL") : "")) : isNav && i.optRatio ? "האוטובוס נוסע פי " + i.optRatio + " מהדרך הקצרה ברכב" : ""}>{isGps ? Math.round((i.share || 0) * 100) + "% מ-" + i.ridesChecked : isNav ? (i.optKm != null ? fmt(i.optKm) + " ק\"מ" : "—") : i.ref}</td>
                        <td>
                          <span className={"vd vd-" + vClass(dispVerdict(i))}
                            title={dispVerdict(i) === MAP_DOUBT ? mapDoubtTitle(i) : ""}>
                            {dispVerdict(i) === MAP_DOUBT ? "🗺️ " : ""}{dispVerdict(i)}
                          </span>
                        </td>
                        <td className="report-cell">
                          <button className="report-flag" title="דיווח על הקו הזה" aria-label={"דיווח על קו " + i.line} onClick={(e) => { e.stopPropagation(); setReportIssue(i); }}>🚩</button>
                          <button className="report-flag" title="העתקת קישור ישיר לעיקוף הזה" aria-label={"שיתוף העיקוף של קו " + i.line}
                            onClick={(e) => {
                              e.stopPropagation();
                              const key = [i.line, i.operator, i.from, i.to].map(encodeURIComponent).join("~");
                              const url = window.location.origin + window.location.pathname + "#עיקוף/" + key;
                              try { navigator.share ? navigator.share({ title: "קו באג — קו " + i.line, url }) : navigator.clipboard.writeText(url); } catch (err) { /* ignore */ }
                              const b = e.currentTarget; const t = b.textContent; b.textContent = "✓";
                              setTimeout(() => { b.textContent = t; }, 1200);
                            }}>🔗</button>
                        </td>
                      </tr>
                    );
                  })}
                  {shown.length === 0 && <tr><td className="empty" colSpan={8}>אין תוצאות</td></tr>}
                </tbody>
              </table>
              {reportIssue && <IssueReportModal issue={reportIssue} onClose={() => setReportIssue(null)} />}
            </div>
          </>
        )}
    </>
  );
  if (inline) {
    return (
      <aside className="panel country-panel">
        <div className="modal-head"><h2>{city ? city.name : (isGps ? "כל הארץ — לפי GPS בפועל" : isNav ? "כל הארץ — מול ניווט ברכב" : "כל הארץ — עיקופים")}</h2></div>
        {content}
      </aside>
    );
  }
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal country-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{city ? city.name : "כל הארץ"}</h2>
          <button className="x" onClick={onClose}>×</button>
        </div>
        {content}
      </div>
    </div>
  );
}

// ----- מצב "דווח על תקלה" -----
// המשתמש בוחר קו לפי מספר, רואה את כל התחנות בסדר הנסיעה, מסמן קטע בעייתי
// (תחנת התחלה→תחנת סיום), כותב הסבר — ומקבל דוח שאפשר לשלוח ל-AI לאבחון או לייצא.
function ReportPanel({
  city, lineNum, setLineNum, variantIdx, setVariantIdx,
  markFrom, markTo, setMarkFrom, setMarkTo,
  text, setText, onAnalyze, analysis, onExport, onEmail, onExit,
}) {
  const [q, setQ] = React.useState(lineNum || "");
  // כל המספרים הקיימים בעיר
  const allNums = React.useMemo(() => {
    const seen = [];
    city.lines.forEach((l) => { if (!seen.includes(String(l.number))) seen.push(String(l.number)); });
    return seen;
  }, [city]);
  const matches = q.trim()
    ? allNums.filter((n) => n.startsWith(q.trim())).sort((a, b) => {
        const qa = q.trim();
        // התאמה מדויקת קודם (חיפוש "2" → "2" בראש), אחר כך סדר מספרי עולה
        // (2, 20, 29, 200, 250…), עם שובר-שוויון אלפביתי לסיומות לא-מספריות (218א).
        if (a === qa && b !== qa) return -1;
        if (b === qa && a !== qa) return 1;
        const na = parseInt(a, 10), nb = parseInt(b, 10);
        if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
        return a.localeCompare(b, "he");
      })
    : [];
  const variants = lineNum ? city.lines.filter((l) => String(l.number) === String(lineNum)) : [];
  const line = variants[variantIdx] || null;
  const pick = (n) => { setLineNum(n); setQ(n); setVariantIdx(0); setMarkFrom(null); setMarkTo(null); };
  // נקודות הקואורדינטה של הקו (shape) + אינדקס הנקודה הקרובה לכל תחנה
  const verts = React.useMemo(
    () => line ? (line.shape && line.shape.length > 1 ? line.shape : line.stops.map((s) => [s.lat, s.lng])) : [],
    [line]
  );
  const stopVtx = React.useMemo(() => {
    if (!line) return [];
    return line.stops.map((st) => {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < verts.length; i++) { const dy = verts[i][0] - st.lat, dx = verts[i][1] - st.lng; const d = dy * dy + dx * dx; if (d < bd) { bd = d; bi = i; } }
      return bi;
    });
  }, [line, verts]);
  const lo = markFrom != null && markTo != null ? Math.min(markFrom, markTo) : markFrom;
  const hi = markFrom != null && markTo != null ? Math.max(markFrom, markTo) : markFrom;
  // האם נקודת-הקואורדינטה של תחנה i נמצאת בטווח המסומן
  const inRange = (i) => lo != null && hi != null && stopVtx[i] >= lo && stopVtx[i] <= hi;
  // לחיצה על תחנה → מסמנת את נקודת-הקואורדינטה הקרובה אליה
  const clickStop = (i) => {
    const v = stopVtx[i];
    if (markFrom == null) { setMarkFrom(v); }
    else if (markTo == null) { setMarkTo(v); }
    else { setMarkFrom(v); setMarkTo(null); }
  };
  const markedPts = lo != null && hi != null ? hi - lo + 1 : 0;
  return (
    <aside className="panel report-panel">
      <div className="panel-head report-head">
        <button className="report-back" onClick={onExit}>← חזרה</button>
        <h2 className="city">דיווח על תקלה</h2>
        <p className="sub">בחרו קו, סמנו את הקטע הבעייתי על המפה או ברשימה, והוסיפו הסבר.</p>
      </div>

      <div className="report-step">
        <label className="report-label">1 · מספר הקו</label>
        <div className="report-search">
          <input
            value={q}
            placeholder="הקלידו מספר קו…"
            inputMode="numeric"
            onChange={(e) => { setQ(e.target.value); }}
            onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) pick(matches[0]); }}
          />
          {q.trim() && matches.length > 0 && String(lineNum) !== q.trim() && (
            <div className="report-suggest">
              {matches.slice(0, 8).map((n) => (
                <button key={n} onClick={() => pick(n)}>קו {n}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {variants.length > 1 && (
        <div className="report-step">
          <label className="report-label">2 · כיוון הנסיעה</label>
          <div className="report-dirs">
            {variants.map((v, i) => (
              <button
                key={i}
                className={"report-dir " + (variantIdx === i ? "on" : "")}
                onClick={() => { setVariantIdx(i); setMarkFrom(null); setMarkTo(null); }}
              >
                {dirLabel(v.name)}
              </button>
            ))}
          </div>
        </div>
      )}

      {line && (
        <React.Fragment>
          <div className="report-step">
            <label className="report-label">{variants.length > 1 ? "3" : "2"} · סמנו את הקטע הבעייתי</label>
            <p className="report-hint">
              {markFrom == null
                ? "לחצו על נקודת ההתחלה — על המפה (כל נקודה כחולה היא קואורדינטה) או על תחנה ברשימה."
                : markTo == null
                  ? "עכשיו לחצו על נקודת הסיום של הקטע."
                  : `סומן קטע של ${markedPts} נקודות קואורדינטה. לחיצה נוספת מתחילה סימון חדש.`}
              {markFrom != null && (
                <button className="report-clear" onClick={() => { setMarkFrom(null); setMarkTo(null); }}>נקה</button>
              )}
            </p>
            <p className="report-tip">💡 לחצו בכל מקום על המסלול במפה — הלחיצה נצמדת אוטומטית לנקודת הקואורדינטה הקרובה. הרשימה למטה מסמנת לפי תחנות.</p>
            <div className="report-stops">
              {line.stops.map((s, i) => (
                <button
                  key={s.id + "_" + i}
                  className={"report-stop " + (inRange(i) ? "marked " : "") + (stopVtx[i] === markFrom ? "anchor " : "")}
                  onClick={() => clickStop(i)}
                >
                  <span className="rs-idx">{i + 1}</span>
                  <span className="rs-name">{s.name}</span>
                  <span className="rs-id">{s.id}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="report-step">
            <label className="report-label">{variants.length > 1 ? "4" : "3"} · מה הבעיה?</label>
            <textarea
              className="report-text"
              value={text}
              placeholder="לדוגמה: הקו עושה סיבוב שלם בתוך הצומת בעוד קווים 61 ו-64 ממשיכים ישר."
              onChange={(e) => setText(e.target.value)}
              rows={4}
            ></textarea>
          </div>

          <div className="report-actions">
            <button
              className="report-analyze"
              disabled={lo == null || hi == null || analysis.status === "loading"}
              onClick={onAnalyze}
            >
              {analysis.status === "loading" ? "🤖 מנתח…" : "🤖 נתח עם AI"}
            </button>
            <button
              className="report-export"
              disabled={lo == null || hi == null}
              onClick={onExport}
            >
              ⬇ ייצוא דוח
            </button>
          </div>

          {analysis.status === "done" && (
            <div className={"report-result " + aiVerdictClass(analysis.verdict)}>
              <div className="rr-verd">
                {analysis.verdict}
                <span className={"rr-src " + (analysis.source === "ai" ? "ai" : "quick")}>
                  {analysis.source === "ai" ? "🤖 ניתוח AI" : "⚡ אבחון מהיר"}
                </span>
              </div>
              <div className="rr-reason">{analysis.reason}</div>
              {typeof analysis.engineFlagged === "boolean" && (
                <div className={"rr-engine " + (analysis.engineFlagged ? "caught" : "missed")}>
                  {analysis.engineFlagged
                    ? "✓ האתר כבר סימן את הקטע הזה"
                    : "✗ האתר לא סימן את הקטע הזה"}
                </div>
              )}
              {analysis.engineMissReason && (
                <div className="rr-miss">
                  <b>למה האתר פספס:</b> {analysis.engineMissReason}
                </div>
              )}
              {analysis.verdict === "אמיתי" && (
                <button className="report-email" onClick={onEmail}>
                  ✉ שלחו את התקלה למפתח לבדיקה
                  <span className="re-sub">מוריד קובץ מפורט ופותח מייל מוכן ל-shlomihartman@gmail.com</span>
                </button>
              )}
            </div>
          )}
          {analysis.status === "error" && (
            <div className="report-result doubt"><div className="rr-reason">{analysis.msg}</div></div>
          )}
        </React.Fragment>
      )}
    </aside>
  );
}

// תווית כיוון מתוך שם הקו "מוצא<->יעד-עיר-idx"
function dirLabel(name) {
  if (!name) return "כיוון";
  const parts = String(name).split("<->");
  if (parts.length < 2) return name;
  return "אל " + parts[1].replace(/-\d+#?$/, "").trim();
}

function InfoModal({ open, onClose }) {
  if (!open) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal info-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>איך “קו באג” עובד?</h2>
          <button className="x" onClick={onClose}>×</button>
        </div>
        <p className="modal-note">
          המערכת סורקת כל יום את כל קווי האוטובוס בארץ ומאתרת קטעים שבהם קו נוסע דרך ארוכה מהנדרש — בשתי שיטות, כל אחת בלשונית משלה:
        </p>
        <div className="how">
          <div className="how-row">
            <span className="how-step">1</span>
            <div>
              <b>קריאת נתוני ה-GTFS</b>
              <p>הקובץ הרשמי של משרד התחבורה מפורק לקווים, תחנות ומסלולים. המסלול המדויק של כל קו נלקח מ-shapes.txt — רצף נקודות הקואורדינטה לאורך הכביש.</p>
            </div>
          </div>
          <div className="how-row">
            <span className="how-step">2</span>
            <div>
              <b>הצמדת תחנות למסלול</b>
              <p>כל תחנה מוצמדת למיקומה המדויק לאורך מסלול הכביש, כך שאפשר למדוד את המרחק האמיתי שהקו נוסע בין כל שתי תחנות עוקבות — ולא מרחק אווירי.</p>
            </div>
          </div>
          <div className="how-row">
            <span className="how-dot detour"></span>
            <div>
              <b>3 · מול קווים אחרים</b>
              <p>כששני קווים עוצרים באותן שתי תחנות ואחד מהם עושה ביניהן דרך ארוכה יותר, יש דרך קצרה יותר שאוטובוס כבר נוסע בה. הקטע העודף מסומן בכתום, והדרך של הקו האחר בירוק.</p>
            </div>
          </div>
          <div className="how-row">
            <span className="how-dot detour"></span>
            <div>
              <b>4 · השוואה לניווט באוטובוס</b>
              <p>כל מקטע בין שתי תחנות עוקבות, בכל הקווים, מושווה לדרך הקצרה ביותר באוטובוס לפי OpenStreetMap: מאותו כביש ובאותו כיוון, בלי פרסות ובלי דרכים לא סלולות, עם נתיבי תח"צ ובלי כבישים שסגורים לאוטובוסים. מקטע ארוך מהדרך הקצרה ב-50 מ' או יותר מופיע בלשונית "השוואה לניווט ברכב".</p>
              <p>לכל ממצא נבדק גם זמן הנסיעה: כמה דקות לוקח המסלול של הקו וכמה הדרך הקצרה. כשהדרך הקצרה חוסכת פחות מ-10% מהזמן וגם פחות מ-2 דקות, כתוב "כמעט לא חוסכת זמן". דרך קצרה יותר בק"מ יכולה להיות איטית יותר, למשל בכביש עירוני במקום כביש מהיר.</p>
              <p>כשאף קו לא נוסע בדרך הקצרה, זה כתוב בהסבר, כי לפעמים יש שם חסימה שהמפה לא מכירה. מקטע ראשון או אחרון בנסיעה, או ליד מסוף, מופיע בנפרד בסוף הרשימה תחת "תחנה ראשונה / אחרונה", כי שם יש הרבה תמרוני כניסה ויציאה.</p>
            </div>
          </div>
          <div className="how-row">
            <span className="how-dot detour"></span>
            <div>
              <b>5 · לפי GPS בפועל</b>
              <p>כל לילה נדגמות נסיעות של קבוצה מתחלפת של קווים, מנתוני ה-GPS שהסדנא לידע ציבורי שומרת (Open Bus Stride). לכל מקטע נבדק איזה חלק מהנסיעות עבר בו בפועל (עד 40 מ'). מקטע שפחות מ-20% מהנסיעות עוברות בו, לפחות 15 נסיעות על פני שבועיים, והנסיעות עוקפות אותו בדרך קצרה יותר, מופיע בלשונית "לפי GPS בפועל".</p>
              <p>"כנראה עבודות תשתית" כשההימנעות נמשכת פחות מ-4 שבועות, כשכמה קווים הפסיקו לעבור שם באותם ימים, או כשבהיסטוריית הקו יש שינוי זמני באותו זמן. רק מקטע שלא נסעו בו בכל התקופה, 4 שבועות לפחות, מסומן "חשד לקידוד מיותר".</p>
            </div>
          </div>
          <div className="how-row">
            <span className="how-dot ok"></span>
            <div>
              <b>6 · מה לא נחשב טעות</b>
              <p>לפני שמקטע מסומן נבדק איך התחנות יושבות על המסלול, ונפסלים מצבים שנראים כמו עיקוף אבל אינם: תמרון יציאה ממסוף, היפוך בתחנת קצה, תחנות צפופות ושגיאות שרטוט בנתונים.</p>
              <p>לולאה או פרסה (נסיעה לנקודה וחזרה באותה דרך) מסומנות "ספק", חוץ משני מקרים: כשאף קו לא עוצר בקצה הפרסה ובמפה יש דרך קצרה יותר בין התחנות, או כשהלולאה סוגרת מעגל ויוצאת לאותו כיוון שנכנסה.</p>
            </div>
          </div>
          <div className="how-row">
            <span className="how-dot ai"></span>
            <div>
              <b>7 · הכרעה: אמיתי או ספק</b>
              <p>כל ממצא מקבל הכרעה. <b>אמיתי</b>: יש דרך קצרה יותר שאפשר לנסוע בה, והנתונים מראים שהקו לא חייב להאריך. <b>ספק</b>: ייתכן שיש סיבה לדרך הארוכה (כביש חסום, תחנה בדרך, תמרון), וכדאי לבדוק במפה. כשמודל ה-AI זמין הוא מנמק (🤖 ניתוח AI), ואחרת מכריעים כללים קבועים (⚡ אבחון מהיר).</p>
            </div>
          </div>
        </div>
        <p className="modal-hint">מומלץ לאמת כל התראה על המפה לפני הסקת מסקנות. המסלול והמרחקים נלקחים מ-shapes.txt של משרד התחבורה; מפת הניווט — © OpenStreetMap.</p>
        <p className="modal-credit">
          נוצר על ידי <b>שלמה הרטמן</b> בעזרת קלוד · ליצירת קשר: <a href="mailto:shlomihartman@gmail.com">shlomihartman@gmail.com</a>
        </p>
      </div>
    </div>
  );
}

// בונה את הפרומפט לבוררות — קואורדינטות הקו הנבדק מול כמה קווים אחרים.
function buildVerdictPrompt(d) {
  const kindHe = d.kind === "spur" ? "פרסה (יציאה וחזרה לאותה נקודה כדי לשרת תחנה)"
    : d.kind === "repeat" ? "נסיעה חוזרת על דרך שהקו כבר עבר בה"
    : d.kind === "loop" ? "סטייה קצרה מהנתיב הישר"
    : d.kind === "selfloop" ? "לולאת תקיפול-עצמי (הקו מתפתל וחוזר אחורה לאותו אזור)"
    : "עיקוף בין שתי תחנות";
  const fmtPath = (poly) => poly && poly.length
    ? poly.map((p) => `[${p[0]},${p[1]}]`).join(" ") : "(אין נתוני מסלול)";
  // קנה-מידה של המקטע והסטייה — לשער ציר-הכניסה תלוי-קנה-המידה.
  const extra = d.excessKm != null ? d.excessKm : ((d.lineRoadKm || 0) - (d.refRoadKm || 0));
  const segScaleKm = d.refRoadKm != null ? d.refRoadKm : (d.crowKm != null ? d.crowKm : (d.lineRoadKm || 0));
  // פער-רצף של קו-הייחוס (כמה תחנות-ביניים שונות הוא עובר בין A ל-B).
  const refGap = (d.referenceSequence && d.referenceSequence.gap != null) ? d.referenceSequence.gap : null;
  const refGapTxt = (refGap != null && refGap > 1) ? `, כאן ${refGap - 1} תחנת/ות ביניים` : "";
  const stopsList = (d.stopsInTravelOrder || [])
    .map((s, i) => `  ${i + 1}. ${s.name} (${s.lat},${s.lng})${s.servedByOtherLines && s.servedByOtherLines.length ? `  ← גם קווים: ${s.servedByOtherLines.join(", ")}` : "  ← רק הקו הנבדק עוצר כאן"}`)
    .join("\n");
  const refsBlock = (d.refLines || []).length
    ? d.refLines.map((r) => {
        const tag = r.loops ? "מתפתל גם הוא באזור" : "עובר ישר";
        const skip = (r.skipsStops && r.skipsStops.length)
          ? `  — מדלג על התחנות: ${r.skipsStops.join(", ")}`
          : ((r.servesStops && r.servesStops.length) ? "  — עוצר בכל תחנות הקטע" : "");
        return `קו ${r.number} (${tag})${skip}:\n  ${fmtPath(r.geometry)}`;
      }).join("\n\n")
    : "(אין קווים אחרים שעוברים באזור)";
  const refsHeading = d.refsAreGeographic
    ? "מסלולי קווים אחרים שעוברים גיאוגרפית באותו אזור (ייתכן מזהי-תחנות שונים) — השווה אם הם עוברים ישר בעוד הקו הנבדק מתפתל:"
    : "מסלולי הקווים האחרים בין אותן שתי תחנות:";
  // עובדות-עזר: ספירת הקווים האחרים שיש באזור (השוואת הישר/לולאה נעשית ע"י
  // ה-AI מהקואורדינטות עצמן — מדויק יותר מהיריסטיקה גסה של המנוע).
  const computedFacts = d.refsAreGeographic && d.refLines && d.refLines.length
    ? `\nיש ${d.refLines.length} קווים אחרים שעוברים באזור (מסלוליהם למעלה) — בדוק בעצמך מהקואורדינטות מי מהם עובר ישר ומי מתפתל.`
    : "";
  // ההכרעה מבוססת *גודל גיאומטרי* בראש ובראשונה. הקו סומן רק משום שקו-ייחוס
  // אחר מחבר את אותן שתי תחנות בדרך קצרה בהרבה — הוכחה מהשטח שהכביש פתוח וישר.
  // לולאה שמוסיפה מרחק רב = עיקוף אמיתי, *גם אם יש בה תחנות*. רק סטייה מתונה
  // שמשרתת תחנה ממש מחוץ-למסדרון עשויה להיחשב "כיסוי לגיטימי".
  // הכרעה לפי *יחס מרחקים בלבד* — אין שום סף מטרים אבסולוטי. אם הקו
  // הנבדק נוסע פי 1.4 ומעלה מקו-הייחוס בין אותן תחנות — עיקוף אמיתי,
  // גם אם יש בו תחנות וגם אם העודף במטרים קטן. מה שקו 9 עושה קצר — קו 16
  // חייב לעשות אותו דבר. רק אם כל הקווים מתפתלים שם זהה = מבנה כביש.
  const ratioVal = d.ratio || (d.refRoadKm > 0 ? d.lineRoadKm / d.refRoadKm : 0);
  const realByRatio = ratioVal >= 1.35;
  const decisiveFact = (d.refLines && d.refLines.length)
    ? (realByRatio
        ? `\n⚠️ עובדה מכריעה (יחס מרחקים): הקו הנבדק נוסע פי ${ratioVal.toFixed(2)} מקו ${d.refNumber} בין אותן שתי התחנות. ${d.approachAngleDiff != null && d.approachAngleDiff <= 90 ? `הפרש זווית-ההגעה ${d.approachAngleDiff}° (≤90°, אותו ציר) — קו-הייחוס תקף. ` : ""}**חוק יחס מוחלט: הפרש זווית ≤90° + יחס ≥1.35 ← "עיקוף אמיתי" באופן מוחלט.** חל איסור מוחלט לברוח דרך "מבנה כביש", "כביש מתפתל טבעי" או "רעש" — אלא אם קו-הייחוס עצמו עושה את אותה לולאה בדיוק (וקו ${d.refNumber} נוסע ישר, ולכן לא). **אל תמציא** שקווים אחרים "עוקבים את אותה צורה מתפתלת" — אם היו, הם לא היו קצרים יותר. קו ${d.refNumber} מוכיח שהכביש פתוח וישר.`
        : `\nℹ️ יחס מתון (פי ${ratioVal.toFixed(2)}) מול קו ${d.refNumber}. הכרע לפי יחס בלבד: אם כל הקווים באזור מתפתלים שם באותו אופן (מבנה כביש) → "כיסוי לגיטימי"; אם היחס קרוב ל-1.0 והקווים כמעט זהים → "רעש".`)
    : "";
  // חיווי סדר-תחנות כרונולוגי מפורש (מ-adjacentStopPair) — כדי שה-AI יבדיל
  // בוודאות בין תחנות *עוקבות* (מקטע אמיתי להשוואה) לבין קצוות-מסלול רחוקים.
  const ts = d.testedSequence, rs = d.referenceSequence;
  const arrow = (prev, a, b, next) =>
    `${prev ? `[${prev}] → ` : ""}"${a}" → "${b}"${next ? ` → [${next}]` : ""}`;
  const seqBlock = (ts && rs)
    ? `\nסדר תחנות (אינדקסים כרונולוגיים מאומתים):\n` +
      `  • הקו הנבדק ${d.lineNumber}: ${arrow(d.testedPrev, ts.fromName, ts.toName, d.testedNext)} — תחנות עוקבות ישירות (מקטע בודד).\n` +
      `  • קו הייחוס ${d.refNumber}: ${arrow(d.refPrev, rs.fromName || d.fromName, rs.toName || d.toName, d.refNext)} — פער ${rs.gap} בסדר הנסיעה (${rs.gap === 1 ? "עוקבות ישירות" : "עם " + (rs.gap - 1) + " תחנות-ביניים"}).\n` +
      (d.uTurnRevisit
        ? `  🔁 הלוך-חזור: התחנה "${d.uTurnRevisit}" חוזרת פעמיים ברצף הנסיעה של הקו הנבדק (א'→ב'→א') — פרסה מיותרת על אותו כביש. **זהו "עיקוף אמיתי" מיידי, ואסור לפסול בשל הפרש זווית-ההגעה של קו-הייחוס.**\n`
        : d.differentApproach
        ? `  ⚠️ כיווני הגעה שונים: הקו הנבדק מגיע למקטע מתחנה קודמת (${d.testedPrev || "—"}) שונה מזו של קו-הייחוס (${d.refPrev || "—"})${d.approachAngleDiff != null ? `, והפרש זווית-ההגעה הוא ${d.approachAngleDiff}°` : ""}. **${d.approachAngleDiff != null && d.approachAngleDiff > 90 ? `הפרש >90° = הקו-הייחוס מגיע מציר אחר/כיוון הפוך ברשת — הוא אינו חלופה תקפה להשוואה. העודף בקו הנבדק הוא תולדה ישירה של כיוון הגישה הפיזי שלו ⇒ "כיסוי לגיטימי עקב כיוון הגעה שונה", לא "אמיתי".` : `הפרש ≤90° = שני הקווים מגיעים מאותו ציר כללי — קו-הייחוס תקף, וההכרעה לפי יחס-מרחקים בלבד (יחס ≥1.4 ⇒ אמיתי, גם אם הכניסה מעט שונה).`}**\n`
        : `  שני הקווים מגיעים מאותו כיוון (תחנה קודמת זהה) — ההשוואה ישירה ותקפה.\n`) +
      `  המשמעות: שני הקווים מחברים את *אותן שתי תחנות* כמקטע מקומי רציף — ההשוואה אינה בין קצוות-מסלול רחוקים.\n`
    : "";
  return (
`אתה מנתח גאומטריית קווי תחבורה ציבורית. נתונות לך הקואורדינטות האמיתיות (lat,lng) של מסלול הקו הנבדק, ושל כמה קווים אחרים שמחברים את אותן שתי תחנות. השווה את הקואורדינטות בעצמך והכרע אם המסלול של הקו הנבדק באמת שונה (סטייה אמיתית), כמעט זהה (רעש-מדידה), או שהסטייה היא כדי לשרת תחנה שאחרים מדלגים עליה (כיסוי לגיטימי).

סוג חשוד: ${kindHe}
קו נבדק: ${d.lineNumber} — כיוון נסיעה: ${d.headsign || d.lineName}
מקטע נבדק: "${d.fromName}" → "${d.toName}"${d.apexName ? ` (דרך "${d.apexName}")` : ""}
${seqBlock}
תחנות הקו הנבדק בקטע, בסדר הנסיעה:
${stopsList}

מסלול הקו הנבדק (${d.lineNumber}) — קואורדינטות בסדר נסיעה:
  ${fmtPath(d.lineGeometry)}

${refsHeading}
${refsBlock}
${computedFacts}${decisiveFact}

מדד מכריע — יחס המרחקים: הקו הנבדק נוסע פי ${ratioVal.toFixed(2)} מקו-הייחוס הקצר (${d.refNumber}) בין אותן שתי התחנות. (המרחקים המוחלטים הם רק להקשר — אסור להכריע לפיהם.)

נתח בעצמך לפי הקואורדינטות:
1. עקוב אחרי הקואורדינטות של הקו הנבדק לפי סדר הנסיעה. האם הן יוצרות **לולאה / טיפה / יציאה-וחזרה** (הקו מתרחק ואז חוזר כמעט לאותה נקודה), או נתיב רציף וחלק? קו ${d.refNumber} מחבר את אותן שתי תחנות — השווה את אורכו ואת צורתו לקו הנבדק.

2. **שער עליון — חוק הלוך-חזור ותחנה כפולה (Absolute U-Turn Bypass) — קודם לכל השאר.** בדוק את רצף התחנות של הקו הנבדק בתוך המקטע (כולל תחנה קודמת ובאה). **אם תחנה כלשהי חוזרת פעמיים ברצף (מצב א'→ב'→א') — הקו מבצע נסיעת הלוך-חזור/פרסה מיותרת על אותו כביש. זהו "עיקוף אמיתי" (באג מסלול) באופן מיידי ומוחלט.** ${d.uTurnRevisit ? `**במקרה זה התחנה "${d.uTurnRevisit}" אכן חוזרת פעמיים ברצף — קבע "אמיתי".**` : ""} חל **איסור מוחלט** לפסול את הדיווח בשל הפרש זווית-הגעה (approachAngleDiff) של קו-הייחוס — שער זה גובר על שער פסילת-הכיוון.

3. **שער פסילת קו-ייחוס עקב כיווני הגעה שונים (Incompatible Approach Disqualification) — רק אם אין הלוך-חזור.** אם מופיעה אזהרת כיווני הגעה (תחנה קודמת שונה), בחן את הפרש זווית-ההגעה: **אם קו-הייחוס מגיע מציר אחר או מכיוון הפוך (הפרש זווית >90°) — הוא אינו חלופה לגיטימית להשוואה**, כי הוא נכנס לרשת ממקום אחר לגמרי. במצב כזה העודף או הלולאה בקו הנבדק הם תולדה ישירה של כיוון הגישה הפיזי שלו לרשת הרחובות ⇒ **"כיסוי לגיטימי עקב כיוון הגעה שונה"** — לא "עיקוף אמיתי", גם אם היחס גבוה. רק אם קו-הייחוס מגיע מאותו ציר כללי (הפרש ≤90°) — הוא תקף, והמשך לשער היחס.

4. **שער היחס (Ratio Only) — כשקו-הייחוס תקף (הפרש זווית ≤90°).** הקו סומן משום שקו ${d.refNumber} מחבר את אותן שתי התחנות — הוכחה מהשטח שהכביש פתוח. **חוק יחס מוחלט (Absolute Ratio Enforcement): אם הפרש הזווית ≤90° והיחס ≥1.4 — זוהי קביעה מוחלטת של "עיקוף אמיתי" (באג רישוי).** חל **איסור מוחלט** להשתמש בשערי "מבנה כביש", "כביש מתפתל טבעי" או "רעש" כדי להפוך זאת ל"כיסוי לגיטימי" — אלא אם כן קו-הייחוס עצמו מבצע **בדיוק את אותה לולאה גיאומטרית**. וזה לא יכול לקרות כאן: קו-הייחוס קצר יותר *דווקא משום שהוא נוסע ישר* — אם הוא נוסע ישר והיחס חורג, זה באג. אסור להמציא שקווים אחרים "עוקבים את אותה צורה" — אם היו עושים זאת, הם לא היו קצרים יותר. מה שקו 60 עושה ישר — קו 36 חייב לעשות אותו דבר.

5. **כיסוי לגיטימי — מבנה כביש (חל רק כשהיחס נמוך):** מותר **רק** אם קו-הייחוס עצמו מתפתל באותו אופן והיחס קרוב ל-1.0 (כלומר אין באמת קו ישר קצר באזור). אם קיים ולו קו-ייחוס אחד שעובר ישר עם יחס ≥1.4 — שער זה **פסול**.

6. חריג — רעש: רק אם היחס קרוב מאוד ל-1.0 (המסלולים כמעט זהים) והקואורדינטות מתנדנדות סביב אותו ציר בלי לולאה ממשית. אסור להשתמש ברעש כשהיחס ≥1.4.

הכלל המכריע (לפי סדר): (0א) בזבוז נטו אפס או זניח (פחות מ-60 מ' / 0.0 ק"מ) ← "כיסוי לגיטימי" מיידי, רעש דגימה — אסור בתכלית לקבוע "אמיתי". (0ב) קו-ייחוס שיוצא מנקודת מוצא רחוקה (מעל 10 ק"מ מנקודת המוצא של הקו הנבדק${d.originDistanceKm != null ? `, כאן ${d.originDistanceKm.toFixed(1)} ק"מ` : ""}) ← קו ייחוס לא תקין, "כיסוי לגיטימי". **(0ג1) אימות סדר-תחנות — פילטר כניסה לפני כל מדידת מרחק:** עיקוף יוכרז אך ורק אם רצף התחנות זהה — הקו הנבדק עובר A→B עוקבות, וגם קו-הייחוס עובר את אותן A→B *ישירות* (ללא תחנות-ביניים שונות). אם קו-הייחוס עובר A→C→B (רצף שונה${refGapTxt}) ← "כיסוי לגיטימי / לא ניתן להשוואה" — זו בחירת תכנון מסלול, לא עיקוף; אל תמדוד מרחק ואל תחשב יחס. **(0ג2) כיווניות מנוגדת — בכל אורך-מקטע:** אם וקטור-ההגעה הפוך (הפרש > 90°${d.approachAngleDiff != null ? `, כאן ${Math.round(d.approachAngleDiff)}°` : ""}) — הקווים מגיעים מצדדים מנוגדים, על צירי-נסיעה הפוכים (כמו קו 74 מדרום מול קו 418 מצפון). "לא ניתן להשוואה" — חל איסור מוחלט "להלביש" את מסלול-הייחוס ולדווח עיקוף, גם במקטע ארוך וגם בסטייה גדולה. (א) תחנה חוזרת ברצף *בתוך המקטע* סביב תחנת GTFS אמיתית (א'→ב'→א', מתחנת A בלבד) ← "אמיתי". לולאה ריקה (בלי תחנת GTFS חוזרת) היא רק כיוון ההגעה — לא באג. (ב) שער ציר-כניסה **תלוי קנה-מידה** (הסטייה במקטע ${extra != null ? extra.toFixed(1) : "?"} ק"מ, אורך המקטע ${segScaleKm != null ? segScaleKm.toFixed(1) : "?"} ק"מ): רק אם המקטע **קצר מ-1 ק"מ וגם הסטייה ≤0.5 ק"מ** — בדוק ציר-כניסה: אם המרחק בין התחנות-הקודמות > 300 מ'${d.prevApproachGapKm != null ? ` (כאן ${Math.round(d.prevApproachGapKm * 1000)} מ')` : ""} או הסטייה בוקטור-הכניסה ≥30°${d.approachAngleDiff != null ? ` (כאן ${Math.round(d.approachAngleDiff)}°)` : ""} או אין קו שחולק וקטור-כניסה ← "כיסוי לגיטימי" (תמרון גישה לצומת, כמו קו 5 מול קו 7). **חשוב:** במקטע ארוך (≥1 ק"מ, כמו קו 36 — 3.1 ק"מ) או כשהסטייה > 0.5 ק"מ — הפרשי התחנה-הקודמת **משניים**, אל תפסול בגללם. (ג) כלל אצבע: סטייה > 0.5 ק"מ במקטע אחד ← "אמיתי" (מסלול עוקף, לא כניסה לצומת). (ד) מקטע ארוך (≥1 ק"מ) ויחס ≥1.3 ← "אמיתי" גם אם נקודות-המוצא שונות. (ה) מקטע קצר עם ציר-כניסה זהה ויחס ≥1.35 ← "אמיתי". **(ה2) מקטע קצר (<1 ק"מ) שבו התחנה הקודמת שונה בין הקווים (כיוון הגעה שונה, גם אם הזווית ≤90°)${d.differentApproach ? " — כך במקרה זה" : ""} ← "ספק" (השוואה לא נקייה, נדרשת בדיקה אנושית; אסור "אמיתי" מוחלט). מקטע ארוך (≥1 ק"מ) פטור מכלל זה.** (ו) יחס נמוך מ-1.35 ← "רעש". (ז) העדר קו-ייחוס ← "ספק".

חשוב — חיתוך מקטע (Clip), חובה מוחלטת: נתח אך ורק את הקואורדינטות מ*נקודת העגינה של תחנה A* ועד תחנת היעד B. כל מה שקורה *לפני* שהקו הגיע לתחנה A (תמרון/פנייה/גישה לצומת/לולאה בכניסה) הוא "שטח מת" — חל איסור מוחלט לכלול אותו בחישוב המרחק, ביחס, או בזיהוי לולאות. אם ה"לולאה" קרתה לפני תחנה A — היא אינה קיימת לצורך הניתוח.
אסור להשתמש במילה "GPS" בתשובה.
חוק שפה מחמיר: כל הניתוח, ה-reason וה-verdict ייכתבו בעברית תקנית ורהוטה בלבד. חל איסור מוחלט לשלב ולו מילה, אות, תו או ביטוי בערבית (כולל מילות-קישור כגון مما يعني) — עברית בלבד.

החזר JSON בלבד: {"verdict":"אמיתי"|"רעש"|"כיסוי לגיטימי"|"לא ניתן להשוואה"|"ספק","reason":"משפט קצר בעברית — אם רצף-התחנות שונה (קו-הייחוס עובר A→C→B דרך תחנות-ביניים נוספות) או הכיוון מנוגד (הפרש זווית הגעה >90°, כמו קו 74 מול קו 418) או התחנות-הקודמות שונות ← 'לא ניתן להשוואה' (ציין את הסיבה: רצף/כיוון/תחנה קודמת שונה); אסור לסווג עיקוף על בסיס יחס-מרחק כשאין מסלול סדרתי משותף. אחרת ציין את יחס המרחקים (פי כמה); אם ≥1.4 ← אמיתי (ציין מול איזה קו); אם כל הקווים מתפתלים זהה ← כיסוי לגיטימי. אל תשתמש במילה GPS"}`
  );
}

// ── שכבת AI עצמאית (Production-Ready) ──────────────────────────────────────
// קריאת ה-AI אינה תלויה בחשבון המשתמש: אם הוגדר endpoint ייעודי בצד-שרת
// (window.KAVBUG_AI_ENDPOINT) — פונים אליו עם מפתח השרת; אחרת נופלים למנגנון
// המובנה. כל כשל תקשורת/זמינות נתפס וממיר לחישוב גיבוי דטרמיניסטי (לא קריסה).
// זמינות AI — תנאי אחיד לכל ה-flows (סקירה אוטומטית ראשית + דיווח על תקלה):
// קיים אם הוגדר endpoint ייעודי *או* מנגנון claude מובנה. כך שני המסלולים
// מפעילים AI בדיוק באותם תנאים (קודם נבדק רק claude, והסקירה דילגה כשהיה endpoint בלבד).
function aiAvailable() {
  return !!(window.KAVBUG_AI_ENDPOINT || (window.claude && window.claude.complete));
}

async function aiComplete(prompt) {
  const ep = window.KAVBUG_AI_ENDPOINT;
  if (ep) {
    const res = await fetch(ep, {
      method: "POST",
      headers: Object.assign(
        { "Content-Type": "application/json" },
        window.KAVBUG_AI_KEY ? { Authorization: "Bearer " + window.KAVBUG_AI_KEY } : {}
      ),
      body: JSON.stringify({ prompt }),
    });
    if (!res.ok) throw new Error("AI endpoint " + res.status);
    const j = await res.json();
    return j.completion || j.text || j.content || (typeof j === "string" ? j : "");
  }
  if (window.claude && window.claude.complete) {
    return window.claude.complete({ messages: [{ role: "user", content: prompt }] });
  }
  throw new Error("no-ai-backend");
}

// ניקוי שפה (חוק שפה מחמיר): מסיר כל תו/מילה בערבית מהתשובה, משאיר עברית בלבד.
function stripArabic(s) {
  if (!s) return s;
  return String(s)
    .replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,—–])/g, "$1")
    .trim();
}

// ── פסילה קשיחה לפי ציר-כניסה (Entry-Axis Hard Disqualifier) — תלוית-קנה-מידה ──
// השוואת יחס-מרחקים תקפה אך ורק כששני הקווים מגיעים לתחנה הראשונה במקטע (A)
// מאותו ציר-כניסה. אבל ההחמרה הזו מתאימה *רק למקטעים קצרים* (<1 ק"מ), שבהם
// "תחנה קודמת שונה" כמעט תמיד מעידה על תמרון גישה לצומת. במקטעים ארוכים — או
// כשהסטייה גדולה — הפרשי התחנה-הקודמת משניים, ועיקוף אמיתי גובר.
//   • סטייה > 0.5 ק"מ במקטע אחד  → מסלול עוקף, לא כניסה לצומת: דרישת זהות
//     התחנה-הקודמת מתבטלת לחלוטין (לא פוסל).
//   • מקטע ≥ 1 ק"מ               → הפרשי תחנה-קודמת משניים: לא פוסל.
//   • מקטע < 1 ק"מ והסטייה ≤0.5  → כאן בלבד פוסלים על ציר-כניסה שונה.
// מחזיר {bad, reason} או {bad:false}.
function entryAxisDisqualified(d) {
  if (!d) return { bad: false };
  const extra = d.excessKm != null ? d.excessKm : ((d.lineRoadKm || 0) - (d.refRoadKm || 0));
  // קנה-מידה של המקטע = המרחק הלגיטימי (קו-הייחוס), עם נפילה לקו-אווירי/הנבדק.
  const segKm = d.refRoadKm != null ? d.refRoadKm : (d.crowKm != null ? d.crowKm : (d.lineRoadKm || 0));
  // ── אימות סדר-תחנות (Sequence Validation) — פילטר-כניסה לפני כל מדידת מרחק ──
  // עיקוף יוכרז אך ורק כשרצף התחנות זהה: הקו הנבדק עובר A→B כשתי תחנות עוקבות,
  // וגם קו-הייחוס עובר את אותן A→B עוקבות *ישירות* (gap=1). אם קו-הייחוס עובר
  // דרך תחנות-ביניים שונות (A→C→B, gap>1) — זו בחירת תכנון מסלול, לא עיקוף, ואין
  // שום משמעות ליחס-מרחקים. עוצר לפני חישוב ה-1.4. (חל גם על מקרים כמו 74/418
  // שבהם הרצף/הסדר אינו זהה.)
  const refGap = (d.referenceSequence && d.referenceSequence.gap != null) ? d.referenceSequence.gap : null;
  if (refGap != null && refGap > 1) {
    // *אבל* — אם הגאומטריה מראה עיקוף ייחודי ודאי (בליטה/לולאה גדולה שקו-הייחוס
    // אינו עושה), זו תקלה אמיתית למרות שקו-הייחוס עובר דרך תחנות-ביניים: הקו הנבדק
    // נוסע *ארוך יותר* בעוד קו-הייחוס *קצר* גם כשהוא משרת יותר תחנות. הגאומטריה
    // גוברת על היריסטיקת-הרצף. (קו 882: בליטה 513 מ' מול 120 מ' בקו 231.)
    const gc = geoClassify(d);
    if (!(gc && gc.verdict === "אמיתי")) {
      const mid = refGap - 1;
      return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — סדר תחנות שונה: קו ${d.refNumber} עובר דרך ${mid} תחנת/ות ביניים נוספת/ות בין "${d.fromName}" ל-"${d.toName}" (A→…→B), בעוד הקו הנבדק עובר ישירות. זו בחירת תכנון מסלול, לא עיקוף — אין משמעות ליחס-מרחקים.` };
    }
  }
  // ── קו-ייחוס בתחנת-קצה (Terminus Reference) — פסילה קשיחה בכל קנה-מידה ────────
  // אם קו-הייחוס *מתחיל או מסיים* את מסלולו באחת משתי התחנות (refIsTerminus), הוא
  // אינו "מסדרון מעבר" תקף: קו שיוצא מתחנת-המוצא שלו עושה קפיצה ישירה קצרה, בעוד
  // הקו הנבדק עשוי לבצע לולאת-שירות לגיטימית באמצע מסלולו. השוואת המרחקים פסולה.
  // (כמו קו 174 שמבצע לולאת-שירות לשכונה, מול קו 171 שתחנת-המוצא שלו שם.)
  if (d.refIsTerminus) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — קו ${d.refNumber} מתחיל/מסיים את מסלולו באחת התחנות (תחנת-קצה), ולכן אינו מסדרון-מעבר תקף: הוא עושה משם קפיצה ישירה קצרה, בעוד הקו הנבדק עשוי לבצע לולאת-שירות לגיטימית באמצע מסלולו. אין בסיס להשוואת מרחקים.` };
  }
  // ── כיווניות מנוגדת (Opposite-Direction) — פסילה קשיחה בכל קנה-מידה ──────────
  // אם וקטור-ההגעה של הקו הנבדק הפוך מזה של קו-הייחוס (הפרש > 90°), הקווים מגיעים
  // לתחנה המשותפת מצדדים מנוגדים — הם על צירי-נסיעה הפוכים (כמו קו 74 מדרום מול
  // קו 418 מצפון). זו אינה השוואה תקפה בשום אורך-מקטע: חל איסור מוחלט "להלביש" את
  // מסלול-הייחוס ולדווח עיקוף. גובר גם על מקטעים ארוכים וגם על סטייה גדולה.
  const OPPOSITE_DEG = 90;
  if (d.approachAngleDiff != null && d.approachAngleDiff > OPPOSITE_DEG) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — כיווניות מנוגדת: קו ${d.refNumber} מגיע לתחנה המשותפת מצד מנוגד (הפרש וקטור הגעה ${Math.round(d.approachAngleDiff)}° > 90°). הקווים על צירי נסיעה הפוכים — אין בסיס להשוואת מרחקים.` };
  }
  // ── כיוון-נסיעה הפוך בקו-הייחוס (Reversed Travel Order) — פסילה קשיחה ─────────
  // קו-הייחוס עובר את שתי התחנות בסדר-נסיעה *הפוך* (refBj < refBi): בעוד הקו הנבדק
  // נוסע A→B, קו-הייחוס נוסע B→A. זהו כיוון הפוך — ייתכן שהוא על רחובות חד-סטריים
  // אחרים, ואורכו אינו מוכיח שקיים מסלול קצר *בכיוון הנבדק*. שער זה תופס גם כש-
  // approachAngleDiff אינו ניתן לחישוב (קו-הייחוס בתחנת-מוצא, refPrev ריק) — בדיוק
  // המקרה שחמק קודם. (קו 106 מול קו 262 שנוסע ת.מרכזית→עליאש; קו 33 מול 99א.)
  if (d.oppositeDirection) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — כיוון נסיעה הפוך: קו ${d.refNumber} עובר בין "${d.fromName}" ל-"${d.toName}" בכיוון הפוך לזה של הקו הנבדק (B→A). ייתכן שהוא נוסע על רחובות חד-סטריים אחרים, ואורכו אינו מוכיח שקיים מסלול קצר יותר בכיוון הנבדק — אין בסיס להשוואת מרחקים.` };
  }
  // ── ציר-כניסה זר (Foreign Entry Axis) — פסילה קשיחה בכל קנה-מידה ──────────────
  // אם אין אף קו שחולק את ציר-הכניסה של הקו הנבדק (approachIncompatible) *וגם*
  // התחנה-הקודמת שלו רחוקה מאוד מזו של קו-הייחוס, שני הקווים נכנסים למקטע המשותף
  // משני חלקים שונים לגמרי של הרשת (כמו קו 159 שיורד מהכביש המהיר מכיוון גבעת
  // שאול אל מחלף הראל, מול קו 152 שכבר מקומי במחלף). אין ביניהם "מסלול סדרתי"
  // משותף — ההפרש נובע ממסלול-גישה שונה, לא מעיקוף. שער זה גובר על הסטייה הגדולה
  // ועל אורך-המקטע (חייב להיבדק *לפני* הקיצור-דרך של extra>0.5).
  const FOREIGN_PREV_GAP_KM = 2.0; // פער עצום בין התחנות-הקודמות = ענפי-רשת שונים
  if (d.approachIncompatible && d.prevApproachGapKm != null && d.prevApproachGapKm > FOREIGN_PREV_GAP_KM) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — ציר-כניסה זר: הקו הנבדק מגיע למקטע מכיוון אחר לגמרי. התחנה הקודמת שלו (${d.testedPrev || "—"}) רחוקה ${(d.prevApproachGapKm).toFixed(1)} ק"מ מזו של קו ${d.refNumber} (${d.refPrev || "—"}), ואין אף קו שחולק את ציר-הכניסה שלו. הקווים נכנסים מענפי-רשת שונים — ההפרש נובע ממסלול הגעה שונה, לא מעיקוף.` };
  }
  // כלל אצבע: סטייה גדולה = מסלול עוקף ממשי — בטל את דרישת התחנה-הקודמת.
  if (extra > 0.5) return { bad: false };
  // מקטע ארוך: הפרשי ציר-כניסה משניים — אל תפסול (כמו קו 36, מקטע 3.1 ק"מ).
  if (segKm >= 1.0) return { bad: false };
  // מקטע קצר (<1 ק"מ): "תחנה קודמת שונה" = ציר-כניסה שונה ⇒ לא ניתן להשוואה
  // (תחנות קודמות שונות, כמו קו 5 מול קו 7).
  const PREV_GAP_MAX_KM = 0.3;  // 300 מ' בין התחנות-הקודמות = ציר-כניסה שונה
  const APPROACH_MAX_DEG = 30;  // סטיית וקטור-כניסה
  if (d.approachIncompatible) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — מקטע קצר (${segKm.toFixed(1)} ק"מ) ואין קו שחולק את ציר-הכניסה; מסלולי הגעה שונים לצומת, ההשוואה אינה תקפה.` };
  }
  if (d.prevApproachGapKm != null && d.prevApproachGapKm > PREV_GAP_MAX_KM) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — מקטע קצר (${segKm.toFixed(1)} ק"מ) והתחנה הקודמת שלו (${d.testedPrev || "—"}) רחוקה ${Math.round(d.prevApproachGapKm * 1000)} מ' מזו של קו ${d.refNumber} (${d.refPrev || "—"}); תחנות קודמות שונות — אותו "מסלול סדרתי" אינו משותף.` };
  }
  if (d.approachAngleDiff != null && d.approachAngleDiff >= APPROACH_MAX_DEG) {
    return { bad: true, verdict: "לא ניתן להשוואה", reason: `לא ניתן להשוואה — מקטע קצר (${segKm.toFixed(1)} ק"מ) וסטיית וקטור הכניסה ${Math.round(d.approachAngleDiff)}° ≥ 30°; מסלולי הגעה שונים לצומת, ההשוואה אינה תקפה.` };
  }
  return { bad: false };
}

// ── תחנה קודמת שונה במקטע קצר ⇒ "ספק" (השוואה לא נקייה, בדיקה אנושית) ──────────
// אם הקו הנבדק וקו-הייחוס מגיעים לתחנת-המוצא של המקטע מ*תחנה קודמת שונה* (כיוון
// הגעה שונה) — אין ביניהם "מסלול סדרתי" משותף נקי, והסטייה הנמדדת עשויה לנבוע
// ממסלול-גישה שונה ולא מעיקוף ודאי. במקרה כזה אסור לקבוע "אמיתי" באופן מוחלט —
// הפסק הוא "ספק" (דורש בדיקה אנושית). זה מונע גם "המצאת תקלות" בערים צפופות
// (ירושלים) שבהן קווים רבים חולקים תחנות אך מגיעים מצירים שונים.
//   • מקטע ארוך (≥1 ק"מ) פטור — שם הפרש התחנה-הקודמת משני (קו 36 נשאר "אמיתי").
//   • כיוון מנוגד (>90°) כבר טופל קודם כ"לא ניתן להשוואה".
function differentApproachDoubt(d) {
  if (!d || !d.differentApproach) return false;
  const segKm = d.refRoadKm != null ? d.refRoadKm : (d.crowKm != null ? d.crowKm : (d.lineRoadKm || 0));
  if (segKm >= 1.0) return false;                                  // מקטע ארוך — פטור
  if (d.approachAngleDiff != null && d.approachAngleDiff > 90) return false; // מנוגד — טופל
  return true;
}
function differentApproachReason(d) {
  return `הקו הנבדק מגיע לתחנה "${d.fromName}" מתחנה קודמת (${d.testedPrev || "—"}) שונה מזו של קו ${d.refNumber} (${d.refPrev || "—"}). במקטע קצר זו אינה השוואה נקייה — ייתכן שהסטייה נובעת ממסלול גישה שונה ולא מעיקוף ודאי. נדרשת בדיקה אנושית.`;
}
// פער (ק"מ) בין התחנה-הקודמת של הקו הנבדק לזו של קו-הייחוס שמעליו "תחנה קודמת
// שונה" אינה רק רציף-סמוך אלא *ציר-כניסה אחר לגמרי* — אז הקווים אינם חולקים את
// אותו מקטע, וזו אינה "ספק" אלא פסולה ("לא ניתן להשוואה"). מתחת לסף = רציף סמוך,
// נשאר "ספק" (בדיקה אנושית). (קו 97: קו-הייחוס מגיע מ"שחף/נשר" במקום "דרך
// השלום/שקנאי" — צירים שונים; הירוק על המפה רץ ~200 מ' בצד, לא אותו מקטע.)
const DIFF_APPROACH_FAR_KM = 0.15; // 150 מ'
function differentApproachReasonIncomp(d) {
  const m = d.prevApproachGapKm != null ? Math.round(d.prevApproachGapKm * 1000) : null;
  return `לא ניתן להשוואה — הקו הנבדק מגיע לתחנה "${d.fromName}" מתחנה קודמת (${d.testedPrev || "—"})${m != null ? ` הרחוקה ${m} מ'` : ""} מזו של קו ${d.refNumber} (${d.refPrev || "—"}). צירי-הכניסה שונים לגמרי — הקווים אינם חולקים את אותו מקטע, אין בסיס להשוואת מרחקים.`;
}
// בורר את התוצאה של "תחנה קודמת שונה": פער גדול ⇒ "לא ניתן להשוואה"; פער קטן
// (רציף סמוך) ⇒ "ספק". משמש את שני שערי-ה-differentApproachDoubt (גיבוי + רשת AI).
function differentApproachOutcome(d) {
  if (d.prevApproachGapKm != null && d.prevApproachGapKm > DIFF_APPROACH_FAR_KM)
    return { verdict: "לא ניתן להשוואה", reason: differentApproachReasonIncomp(d), fallback: true };
  return { verdict: "ספק", reason: differentApproachReason(d), fallback: true };
}
// ── מנוע גאומטרי מקומי — קריאת צורת המסלול עצמו ──────────────────────────────
// מחשב מאפייני-צורה מפוליגון הקואורדינטות (קירוב מישורי, ק"מ ביחס לנקודה ראשונה):
//   chord   — אורך הקו הישר בין קצות המקטע.
//   maxLat  — הסטייה-הצידית המרבית של המסלול מהקו הישר (כמה הוא "בולט" הצידה).
//   backKm  — הנסיגה-לאחור המרבית על ציר-הנסיעה אחרי התקדמות (לולאה/טיפה/הלוך-חזור).
//   pathLen — אורך הפוליגון בפועל.
function geoFeatures(pts) {
  if (!pts || pts.length < 2) return null;
  const lat0 = pts[0][0], lng0 = pts[0][1];
  const kx = 111.32 * Math.cos(lat0 * Math.PI / 180), ky = 110.57;
  const xy = pts.map((p) => [(p[1] - lng0) * kx, (p[0] - lat0) * ky]);
  const A = xy[0], B = xy[xy.length - 1];
  const ux = B[0] - A[0], uy = B[1] - A[1];
  const uu = ux * ux + uy * uy;
  const chord = Math.sqrt(uu);
  let maxLat = 0, frontier = 0, backKm = 0, pathLen = 0, dipIdx = 0, dipT = 0;
  const ts = [];
  for (let i = 0; i < xy.length; i++) {
    if (i > 0) pathLen += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
    if (uu < 1e-9) { ts.push(0); continue; }
    const px = xy[i][0] - A[0], py = xy[i][1] - A[1];
    const t = (px * ux + py * uy) / uu;
    ts.push(t);
    const lat = Math.hypot(px - t * ux, py - t * uy);
    if (lat > maxLat) maxLat = lat;
    if (t > frontier) frontier = t;
    if (t > 0) { const drop = (frontier - t) * chord; if (drop > backKm) { backKm = drop; dipIdx = i; dipT = t; } }
  }
  // התאוששות-קדימה אחרי נקודת-הנסיגה העמוקה ביותר. לולאה אמיתית חוזרת לאחור על
  // הכביש ואז *ממשיכה קדימה* (הלוך-חזור-המשך). נסיגה שמתרחשת בקצה המקטע — גישה
  // למסוף/תחנה, שבה ההטלה על המיתר האלכסוני "נסוגה" אך אין לולאה ממשית — אינה
  // מתאוששת קדימה. recoveryKm מבדיל בין השניים (קו 110: לולאה, התאוששות 236 מ';
  // קו 106: ארטיפקט-קצה בגישה לתחנה המרכזית, התאוששות 0).
  let recoveryKm = 0;
  for (let j = dipIdx + 1; j < ts.length; j++) {
    const fwd = (ts[j] - dipT) * chord;
    if (fwd > recoveryKm) recoveryKm = fwd;
  }
  return { chord, maxLat, backKm, recoveryKm, pathLen, n: xy.length };
}

// לולאה גאומטרית *אמיתית*: נסיגה משמעותית על הציר שאחריה התאוששות-קדימה ממשית
// (המסלול חזר לאחור ואז המשיך). נסיגה ללא התאוששות = ארטיפקט-קצה (גישה למסוף),
// לא לולאה. כך קו 110 (נסיגה 162 מ', התאוששות 236 מ') נחשב לולאה, וקו 106
// (נסיגה 241 מ' בקצה, התאוששות 0) אינו.
function isRealLoop(f) {
  return !!f && f.backKm >= 0.15 && f.recoveryKm >= 0.08 && f.recoveryKm >= 0.4 * f.backKm;
}

// מסווג גאומטרי: מבדיל "עיקוף אמיתי" (לולאה/בליטה-צידית ייחודית) מ"מבנה-כביש"
// (הקו מתפתל בדיוק כמו קו-הייחוס — האורך העודף הוא הכביש, לא סטייה ייחודית).
// מחזיר {verdict, reason} בביטחון גבוה בלבד, או null כדי להעביר את ההכרעה
// לשערים הסקלריים כשהצורה אינה חד-משמעית. רץ *אחרי* שערי-הברזל (ציר-כניסה,
// מוצא, הלוך-חזור-לפי-תחנות, תמרון-צומת) — כך שאינו יכול לעקוף אותם.
function geoClassify(d) {
  const tf = geoFeatures(d.lineGeometry);
  if (!tf || tf.n < 3) return null;                 // אין מספיק נקודות-מסלול
  const ratio = d.ratio || (d.refRoadKm > 0 ? d.lineRoadKm / d.refRoadKm : 0);
  // (1) לולאה/טיפה ממשית — המסלול מתקדם ואז חוזר לאחור על צירו: עיקוף ודאי,
  //     גם אם הבליטה הצידית קטנה (הלוך-חזור על אותו כביש).
  if (isRealLoop(tf)) { // נסיגה ≥150 מ' *עם* התאוששות-קדימה — לולאה אמיתית, לא ארטיפקט-קצה
    return { verdict: "אמיתי", reason: `המסלול מתקדם ואז חוזר לאחור כ-${Math.round(tf.backKm * 1000)} מ' על צירו (לולאה/טיפה) — נסיעה כפולה על אותו כביש, עיקוף אמיתי.`, fallback: true };
  }
  // קו-הייחוס (לפי מספר) בעל גאומטריה לא-מנוונת — להשוואת צורה. נפילה: הקצר ביותר.
  const baseNum = (n) => String(n).replace(/[^0-9].*$/, "");
  let ref = null;
  for (const r of (d.refLines || [])) {
    const rf = geoFeatures(r.geometry);
    if (!rf) continue;
    if (baseNum(r.number) === baseNum(d.refNumber)) { ref = rf; break; }
    if (!ref || rf.pathLen < ref.pathLen) ref = rf;
  }
  // (2) בליטה-צידית גדולה והרבה יותר מקו-הייחוס: סטייה ייחודית אמיתית.
  if (tf.maxLat >= 0.30 && (!ref || tf.maxLat >= ref.maxLat * 1.8)) {
    return { verdict: "אמיתי", reason: `הקו סוטה הצידה עד ${Math.round(tf.maxLat * 1000)} מ' מהקו הישר${ref && ref.n >= 3 ? ` (מול ~${Math.round(ref.maxLat * 1000)} מ' בקו ${d.refNumber})` : ""} — בליטה ייחודית, עיקוף אמיתי.`, fallback: true };
  }
  // (3) מבנה-כביש: לקו-הייחוס גאומטריה ממשית, והקו הנבדק אינו בולט הצידה יותר
  //     ממנו ואין בו לולאה — האורך העודף נובע מהכביש עצמו, לא מסטייה ייחודית.
  //     מוריד "אמיתי-שווא" כשהיחס מתון. ביחס גבוה (≥1.5) — לשערים הסקלריים.
  //     חל רק כשהיחס קרוב ל-1.0 (≤1.35 — אותו אורך). אם הקו נוסע ≥1.35 מקו-הייחוס
  //     על אותו זוג-תחנות, האורך העודף הוא נסיעה שהייחוס חוסך — עיקוף, לא "מבנה".
  if (ref && ref.n >= 3 && tf.backKm < 0.10 && tf.maxLat <= ref.maxLat * 1.25 + 0.03 && ratio < 1.35) {
    return { verdict: "כיסוי לגיטימי", reason: `הקו הנבדק מתפתל באותה מידה כמו קו ${d.refNumber} (בליטה צידית ${Math.round(tf.maxLat * 1000)} מ' מול ${Math.round(ref.maxLat * 1000)} מ') — מבנה כביש משותף, לא סטייה ייחודית.`, fallback: true };
  }
  return null; // לא חד-משמעי — השערים הסקלריים יכריעו
}

// לולאה גאומטרית ודאית במקטע: הקו מתקדם ואז חוזר ≥150 מ' לאחור על צירו (נסיעה
// כפולה על אותו כביש). זהו עיקוף אמיתי שאינו תלוי בכיוון-ההגעה הקודם — המדידה
// מתחילה מתחנת-התקלה עצמה. כיוון-הגעה שונה (תחנה-קודמת רחוקה) אינו יכול לייצר
// נסיגה-עצמית כזו, ולכן שער זה גובר על פסילת-הכיוון. מחזיר {verdict} או null.
// (קו 110: נסיגה 162 מ' בין ת.רכבת מודיעין לקניון עזריאלי, מול קו 217 שעובר ישר.)
function selfBacktrackLoop(d) {
  if (!d || d.kind === "selfloop" || d.kind === "spur" || d.kind === "repeat" || d.kind === "sibling") return null; // מטופלות בנפרד
  const lf = geoFeatures(d.lineGeometry);
  if (!isRealLoop(lf)) return null; // נסיגה בלי התאוששות = ארטיפקט-קצה, לא לולאה
  const ref = d.refNumber != null ? `, בעוד קו ${d.refNumber} עובר ישר` : "";
  return { verdict: "אמיתי", reason: `המסלול מתקדם ואז חוזר ${Math.round(lf.backKm * 1000)} מ' לאחור על צירו (לולאה/הלוך-חזור) בין "${d.fromName}" ל-"${d.toName}"${ref} — נסיעה כפולה על אותו כביש, עיקוף אמיתי. המדידה מתחילה מתחנת-התקלה, ללא תלות בכיוון-ההגעה הקודם.`, fallback: true };
}

// ── גיבוי דטרמיניסטי: אכיפת שערי הברזל לפי הסדר המחייב ──────────────────────
// שער שמתקיים חותם את ההחלטה מיד. משמש גם כשה-API לא נגיש, וגם כברירת-מחדל
// כשהמודל מחזיר תשובה לא תקינה. מחזיר {verdict, reason, fallback:true}.
// אישור מ-GPS: נסיעות הקו בפועל כמעט אף פעם לא עוברות במקטע כמו בתכנון (d.gps — מהמטמון של gps-scan.js,
// רק בסריקה הארצית). אז המסלול המתוכנן שגוי, בלי קשר לסוג הממצא.
function gpsVerdict(d) {
  const g = d && d.gps;
  if (!g || g.known < 20 || g.days < 7 || g.drove > 0.05 * g.known) return null;
  return { verdict: "אמיתי", gps: true, reason: `לפי GPS, רק ${g.drove} מתוך ${g.known} נסיעות של הקו עברו בין "${d.fromName}" ל-"${d.toName}" בדרך שבתכנון — האוטובוסים נוסעים בדרך אחרת, כך שהמסלול המתוכנן שגוי.`, fallback: true };
}
function fallbackVerdict(d) {
  const gv = gpsVerdict(d);
  if (gv) return gv;
  // לולאה-עצמית (סיבוב מיותר): גאומטריה ודאית — הקו מקיף ≥1.15 סיבובים בכיכר.
  // אין קו-ייחוס ואין מה להשוות; ההכרעה "אמיתי" מיידית (לא לפול לשער "אין ייחוס").
  if (d.kind === "selfloop") {
    const ref = d.refNumber != null ? `, בעוד קו ${d.refNumber} עובר אותו ב-${(d.refRoadKm || 0).toFixed(1)} ק"מ` : "";
    return { verdict: "אמיתי", reason: `הקו מקיף ~${d.turns} סיבובים (כיכר/לולאה) בין "${d.fromName}" ל-"${d.toName}"${ref} — סיבוב מיותר, עיקוף אמיתי.`, fallback: true };
  }
  // שלוחה לתחנה שהקו לא עוצר בה / נסיעה חוזרת על דרך שהקו כבר עבר בה — לפי צורת המסלול עצמו
  if (d.kind === "spur") {
    const m = Math.round((d.excessKm || 0) * 1000);
    // פרסה (נכנסים ויוצאים באותה דרך): "ספק" — אלא אם אף קו בקובץ לא עוצר בתחנה שבקצה
    if (d.turnaround && d.apexServed) {
      return { verdict: "ספק", reason: `בין "${d.fromName}" ל-"${d.toName}" הקו מסתובב בשלוחה של ${m} מ' הלוך-חזור, עד התחנה "${d.apexName}" שהוא לא עוצר בה בכיוון הזה (קווים אחרים עוצרים בה). ייתכן שזה המקום הקרוב להסתובב — לבדוק במפה.`, fallback: true };
    }
    // אף קו לא עוצר בקצה: "אמיתי" רק אם הניווט (עם כיוון הנסיעה) מצא דרך קצרה יותר מהתחנה לתחנה
    if (d.turnaround && d.spurVerified) {
      return { verdict: "אמיתי", reason: `בין "${d.fromName}" ל-"${d.toName}" הקו מסתובב בשלוחה של ${m} מ' הלוך-חזור, עד התחנה "${d.apexName}" שאף קו לא עוצר בה, ובניווט יש דרך קצרה יותר בין התחנות (${d.spurOsrmM} מ' במקום ${Math.round((d.lineRoadKm || 0) * 1000)} מ') — כנראה שארית מתחנה שירדה מהקו.`, fallback: true };
    }
    if (d.turnaround) {
      const nav = d.spurOsrmM != null ? `לפי הניווט זו הדרך הקצרה בין התחנות (${d.spurOsrmM} מ')` : "לא נבדק בניווט";
      return { verdict: "ספק", reason: `בין "${d.fromName}" ל-"${d.toName}" הקו מסתובב בשלוחה של ${m} מ' הלוך-חזור, עד התחנה "${d.apexName}" שאף קו לא עוצר בה. ${nav} — ייתכן שזה המקום הקרוב להסתובב.`, fallback: true };
    }
    return { verdict: "אמיתי", reason: `בין "${d.fromName}" ל-"${d.toName}" המסלול יוצא לשלוחה וחוזר בה לאותה נקודה (${m} מ' הלוך-חזור), עד התחנה "${d.apexName}" שהקו לא עוצר בה, וממשיך באותו כיוון — נסיעה מיותרת.`, fallback: true };
  }
  if (d.kind === "sibling") {
    return { verdict: "אמיתי", reason: `בין "${d.fromName}" ל-"${d.toName}", בלי תחנות בדרך, החלופה הזו נוסעת ${Math.round(d.lineRoadKm * 1000)} מ', וחלופה אחרת של אותו קו (${d.refName || d.refNumber}) מחברת את אותן תחנות ב-${Math.round(d.refRoadKm * 1000)} מ'.`, fallback: true };
  }
  if (d.kind === "repeat" && d.ring) {
    // סיבוב סגור: נבדק מול ניווט (OSRM) מהכניסה ליציאה. בלי בדיקה — ספק (יכול להיות רמפה במחלף בלי חלופה)
    const m = Math.round((d.excessKm || 0) * 1000);
    if (d.ringVerified) return { verdict: "אמיתי", reason: `בין "${d.fromName}" ל-"${d.toName}", בלי תחנות בדרך, המסלול מקיף סיבוב סגור של ${m} מ' וחוזר לאותה נקודה, ובניווט אפשר להמשיך משם בלי הסיבוב (${Math.round(d.ringOsrmM || 0)} מ') — נסיעה מיותרת.`, fallback: true };
    return { verdict: "ספק", reason: `בין "${d.fromName}" ל-"${d.toName}", בלי תחנות בדרך, המסלול מקיף סיבוב סגור של ${m} מ' וחוזר לאותה נקודה. לא נבדק בניווט — ייתכן שזו רמפה במחלף בלי דרך אחרת.`, fallback: true };
  }
  if (d.kind === "repeat") {
    return { verdict: "אמיתי", reason: `בין "${d.fromName}" ל-"${d.toName}", בלי תחנות בדרך, המסלול נוסע שוב ${Math.round((d.excessKm || 0) * 1000)} מ' באותו כיוון על דרך שהקו כבר עבר בה (לולאה כפולה או סיבוב נוסף) — נסיעה מיותרת.`, fallback: true };
  }
  const extra = d.excessKm != null ? d.excessKm : ((d.lineRoadKm || 0) - (d.refRoadKm || 0));
  const ratio = d.ratio || (d.refRoadKm > 0 ? d.lineRoadKm / d.refRoadKm : 0);
  const NOISE_FLOOR_KM = 0.06; // 60 מ' — מתחת לזה: רעש דגימה, לא עיקוף
  const ORIGIN_MAX_KM = 10;    // טווח קרבה מרבי בין נקודות המוצא של שני הקווים
  // שער 1 — בזבוז אפס/רעש (קדימות עליונה): אם הבזבוז נטו אפס או מתחת לרצפת-הרעש,
  // עצור מיד — אסור בתכלית האיסור לקבוע 'עיקוף אמיתי' או להמשיך בחישובים.
  if (extra == null || Math.abs(extra) < NOISE_FLOOR_KM) {
    return { verdict: "כיסוי לגיטימי", reason: "אין בזבוז מרחק נטו (0.0 ק\"מ) — כיסוי לגיטימי עקב רעש דגימה גיאומטרי / מיקום רציפים.", fallback: true };
  }
  // שער 1.5 — וטו רצף-תחנות + כיווניות (קדימות עליונה, גובר גם על הלוך-חזור):
  // לפני כל השוואת יחס-מרחקים — אם רצף-התחנות שונה (A→C→B) או הכיוון מנוגד, או
  // (במקטע קצר) התחנה-הקודמת שונה — אין "מסלול סדרתי" משותף. ההשוואה פסולה,
  // והסטטוס הוא "לא ניתן להשוואה" — לא עיקוף, לא נספר כבאג אמיתי.
  const eax = entryAxisDisqualified(d);
  if (eax.bad) {
    return { verdict: eax.verdict || "לא ניתן להשוואה", reason: eax.reason, fallback: true };
  }
  // שער 1.6 — לולאה גאומטרית ודאית: נסיגה-עצמית ≥150 מ' היא נסיעה כפולה על אותו כביש. נבדקת
  // אחרי הפסילות (ציר כניסה, כיוון הפוך, קו-ייחוס במסוף) ולא במקטע הראשון/האחרון.
  const loop = selfBacktrackLoop(d);
  if (loop) return loop;
  // שער 1.65 — לפי shape_dist_traveled של משרד התחבורה שני הקווים נוסעים בין התחנות כמעט אותו
  // מרחק: ההפרש שנמדד נובע מהשרטוט או מההצמדה, לא מעיקוף.
  // (רק כשה-shape עצמו מתאים למרחק של משרד התחבורה — shape ארוך מהמרחק הרשמי הוא הבאג עצמו)
  if (d.gtfsKm != null && d.refGtfsKm != null && d.gtfsKm - d.refGtfsKm < Math.max(NOISE_FLOOR_KM, 0.05 * d.refGtfsKm)) {
    if (Math.abs((d.lineRoadKm || 0) - d.gtfsKm) <= Math.max(NOISE_FLOOR_KM, 0.05 * d.gtfsKm)) {
      return { verdict: "רעש", reason: `לפי משרד התחבורה הקו נוסע בין התחנות ${Math.round(d.gtfsKm * 1000)} מ' וקו ${d.refNumber} ${Math.round(d.refGtfsKm * 1000)} מ' — כמעט אותו מרחק. ההפרש שנמדד על המפה נובע מהשרטוט, לא מעיקוף.`, fallback: true };
    }
    // ה-shape ארוך מהמרחק הרשמי: אם התחנות מוקמו לפי המרחק הרשמי — זו הטעות עצמה. אם לא — אולי רק ההצמדה
    if (d.placed === false) {
      return { verdict: "ספק", reason: `לפי משרד התחבורה הקו נוסע בין התחנות ${Math.round(d.gtfsKm * 1000)} מ' וקו ${d.refNumber} ${Math.round(d.refGtfsKm * 1000)} מ' — כמעט אותו מרחק. ה-shape בין התחנות ארוך מהמרחק הרשמי, או שהתחנה לא מוקמה נכון.`, fallback: true };
    }
  }
  // שער 1.7 — מסלול כמעט ישיר: אם הקו הנבדק נוסע כמעט בדיוק את המרחק האווירי בין
  // שתי התחנות (אורך-כביש ≤ ~1.12× האווירי), הוא הולך *ישר* — לא ייתכן עיקוף.
  // ה"עודף" מול קו-הייחוס נובע ממדידת-ייחוס קצרה מדי (לעיתים אף קצרה מהאווירי) —
  // ארטיפקט-מדידה, לא נסיעה מסביב. (כמו קו 124 ב"דרך חברון": 363מ' מול 357מ' אווירי.)
  if (d.crowKm != null && d.crowKm > 0 && d.lineRoadKm != null && d.lineRoadKm <= d.crowKm * 1.12) {
    return { verdict: "רעש", reason: `הקו הנבדק נוסע ${Math.round(d.lineRoadKm * 1000)} מ' — כמעט בדיוק המרחק האווירי (${Math.round(d.crowKm * 1000)} מ') בין התחנות, כלומר מסלול ישיר. אין עיקוף; ה"עודף" נובע ממדידת קו-הייחוס קצרה מהרגיל.`, fallback: true };
  }
  // שער 0 — נקודת מוצא משותפת: אם נקודות-המוצא של הקו הנבדק וקו-הייחוס רחוקות
  // מדי, הקווים אינם על אותו ציר — קו-ייחוס לא תקין, אין להשוות (כמו 35↔333).
  if (d.originDistanceKm != null && d.originDistanceKm > ORIGIN_MAX_KM) {
    return { verdict: "כיסוי לגיטימי", reason: `קו ${d.refNumber || "הייחוס"} יוצא מנקודת מוצא רחוקה (${d.originDistanceKm.toFixed(1)} ק"מ) — קו ייחוס לא תקין, אין בסיס להשוואה.`, fallback: true };
  }
  // שער 2 — הלוך-חזור: תחנה חוזרת ברצף (א'→ב'→א'). מבטל את שער הזוויות.
  if (d.uTurnRevisit) {
    return { verdict: "אמיתי", reason: `התחנה "${d.uTurnRevisit}" חוזרת פעמיים ברצף הנסיעה (א'→ב'→א') — פרסה מיותרת על אותו כביש, עיקוף אמיתי.`, fallback: true };
  }
  // אין קו-ייחוס תקף — אי אפשר להכריע בשערים 3–4.
  if (!d.refNumber) {
    return { verdict: "ספק", reason: "אין קו ייחוס שמחבר את אותן שתי התחנות — לא ניתן להכריע.", fallback: true };
  }
  // שער 3 — תמרון כניסה לצומת (רדיוס ≤50 מ'): אם ה"לולאה" כולה מתרחשת בטווח
  // של כ-50 מ' מתחנת המוצא A (פנייה/כניסה לצומת ולא נסיעה מסביב), זהו תמרון
  // גישה לגיטימי ולא עיקוף — גם אם היחס נראה גבוה על מקטע קצרצר.
  if (d.junctionApproach) {
    return { verdict: "כיסוי לגיטימי", reason: `תמרון כניסה לצומת ברדיוס ~50 מ' מתחנת "${d.fromName}" — פנייה/גישה לצומת, לא עיקוף.`, fallback: true };
  }
  // שער 3.5 — תחנה קודמת שונה במקטע קצר ⇒ "ספק". כיוון הגעה שונה (תחנה קודמת
  // שונה) על מקטע קצר אינו השוואה נקייה — בדיקה אנושית, לא "אמיתי" אוטומטי.
  // (גובר על כלל-האצבע extra>0.5 שבא אחריו; מקטע ארוך פטור — קו 36 נשאר "אמיתי".)
  if (differentApproachDoubt(d)) {
    return differentApproachOutcome(d);
  }
  // שער 3.7 — מנוע גאומטרי מקומי: קורא את צורת המסלול עצמו (לולאה/בליטה מול
  // מבנה-כביש). מכריע רק בביטחון גבוה; אחרת מחזיר null וההכרעה עוברת לשערים
  // הסקלריים שמתחתיו. רץ אחרי כל שערי-הברזל, ולכן אינו יכול לעקוף אותם.
  const geo = geoClassify(d);
  if (geo) return geo;
  // שער 4 — סיווג עיקוף לפי קנה-מידה. ציר-הכניסה כבר אומת (שער 1.5), כעת מכריעים:
  const segKm = d.refRoadKm != null ? d.refRoadKm : (d.crowKm != null ? d.crowKm : (d.lineRoadKm || 0));
  // (4א) כלל אצבע — סטייה > 0.5 ק"מ במקטע אחד: מסלול עוקף ודאי, עיקוף אמיתי.
  if (extra > 0.5) {
    return { verdict: "אמיתי", reason: `סטייה של ${extra.toFixed(1)} ק"מ במקטע אחד מול קו ${d.refNumber} (יחס פי ${ratio.toFixed(2)}) — מסלול עוקף ממשי, עיקוף אמיתי.`, fallback: true };
  }
  // (4ב) מקטע ארוך (≥1 ק"מ, כמו קו 36 — 3.1 ק"מ): יחס ≥1.3 ← עיקוף אמיתי, גם
  //      אם נקודות-המוצא שונות (הפרשי תחנה-קודמת משניים במקטע ארוך).
  if (segKm >= 1.0 && ratio >= 1.3) {
    return { verdict: "אמיתי", reason: `מקטע ארוך (${segKm.toFixed(1)} ק"מ) והקו נוסע פי ${ratio.toFixed(2)} מקו ${d.refNumber} — עיקוף אמיתי.`, fallback: true };
  }
  // (4ג) מקטע קצר עם ציר-כניסה זהה: יחס ≥1.35 ← עיקוף אמיתי. הסף תואם לסף הגלאי
  //      (XREF_RATIO=1.35) כדי שמסלול-הגיבוי יסכים עם ה-AI: כל מה שעבר את שער
  //      ציר-הכניסה (אותה תחנה קודמת, זווית ~0°) ויש בו בזבוז מעל רצפת-הרעש —
  //      הוא עיקוף אמיתי, לא "רעש" (כמו קו 70: יחס 1.38, אותו ציר, לולאה ברורה).
  if (ratio >= 1.35) {
    return { verdict: "אמיתי", reason: `הקו נוסע פי ${ratio.toFixed(2)} מקו ${d.refNumber} בין אותן שתי התחנות (אותו ציר כניסה${d.approachAngleDiff != null ? `, סטייה ${Math.round(d.approachAngleDiff)}°` : ""}) — עיקוף אמיתי.`, fallback: true };
  }
  // יחס נמוך מ-1.35 (מתחת לסף הגלאי) — תנודה זעירה סביב הציר.
  return { verdict: "רעש", reason: `יחס מרחקים פי ${ratio.toFixed(2)} בלבד מול קו ${d.refNumber} — תנודה זעירה סביב אותו ציר.`, fallback: true };
}

// מריץ בוררות אחת. חסין-קריסות: כל שגיאה/תשובה לא תקינה → גיבוי 4 השערים.
// לעולם אינו זורק — תמיד מחזיר {verdict, reason[, fallback]}.
async function runAIVerdict(d) {
  // לולאה-עצמית, שלוחה ונסיעה חוזרת — הכרעה גאומטרית ודאית, ללא צורך ב-AI.
  if (d.kind === "selfloop" || d.kind === "spur" || d.kind === "repeat" || d.kind === "sibling") return fallbackVerdict(d);
  // פסילה קשיחה לפי ציר-כניסה — מוכרעת דטרמיניסטית *לפני* פניית ה-AI ולפני זיהוי הלולאה,
  // כך שאף אחד מהם לא יסווג "עיקוף" על קווים מצירי-מוצא שונים.
  const eax = entryAxisDisqualified(d);
  if (eax.bad) return { verdict: eax.verdict || "לא ניתן להשוואה", reason: eax.reason, fallback: true };
  const loop = selfBacktrackLoop(d);
  if (loop) return loop;
  try {
    const txt = await aiComplete(buildVerdictPrompt(d));
    let v = null;
    try { v = JSON.parse(txt.match(/\{[\s\S]*\}/)[0]); } catch (_e) { v = null; }
    if (!v || !v.verdict) return fallbackVerdict(d);
    // רשת-ביטחון: גם אם המודל החזיר "אמיתי" בניגוד לכללים — אם ציר-הכניסה פסול,
    // כופים "כיסוי לגיטימי" (אסור עיקוף בנקודות-מוצא שונות).
    if (v.verdict === "אמיתי" && entryAxisDisqualified(d).bad) return fallbackVerdict(d);
    // רשת-ביטחון: תחנה קודמת שונה במקטע קצר — אסור "אמיתי" מוחלט. מורידים ל"ספק"
    // (השוואה לא נקייה, בדיקה אנושית) כדי למנוע "המצאת תקלות" בערים צפופות.
    if (v.verdict === "אמיתי" && differentApproachDoubt(d)) {
      return differentApproachOutcome(d);
    }
    return { verdict: v.verdict, reason: stripArabic(v.reason || "") };
  } catch (_err) {
    return fallbackVerdict(d); // שגיאת תקשורת / API לא נגיש → גיבוי נקי, בלי שגיאה אדומה
  }
}

const aiVerdictClass = (vd) => vd === "אמיתי" ? "real" : vd === "רעש" ? "noise" : vd === "כיסוי לגיטימי" ? "cover" : vd === "לא ניתן להשוואה" ? "incomp" : "doubt";

// ייצוא נתוני קו בודד לקובץ JSON — לשליחה לבדיקת באג גאומטרי (כמו הירוק).
// כולל את כל מה שדרוש כדי לשחזר את הציר על המפה: תחנות, גאומטריית-הכביש לכל
// מקטע (_geom), ונתוני העיקוף (worst) עם הירוק כפי שחושב (refGeom) והאבחון.
// נבנה ישירות מאובייקט הקו שכבר יש לכרטיס — קובץ קטן וממוקד.
function exportLineDebug(line, cityName, members) {
  if (!line) return;
  const w = line.worst || null;
  const slim = (l) => l && {
    number: l.number, name: l.name, operator: l.operator,
    stops: (l.stops || []).map((s) => ({ id: s.id, name: s.name, lat: +(+s.lat).toFixed(6), lng: +(+s.lng).toFixed(6) })),
    geom: l._geom || null,   // גאומטריית-כביש לכל מקטע — מקור הקווים על המפה
    shape: l.shape || null,
  };
  const out = {
    kind: "kavbug-line-debug", version: 1, city: cityName || (line._city || ""),
    line: slim(line),
    worst: w ? {
      type: w.type, km: w.km, refNumber: w.refNumber, refKm: w.refKm,
      longKm: w.longKm,
      from: w.from && { id: w.from.id, name: w.from.name },
      to: w.to && { id: w.to.id, name: w.to.name },
      segIdx: w.segIdx, refSegIdx: w.refSegIdx,
      refGeom: w.refGeom,    // הירוק כפי שחושב בפועל
      diag: w.diag || null,
    } : null,
    // אם הכרטיס מאחד כמה קווים עם אותו עיקוף — מצרפים אותם גם כן
    mergedLines: (members && members.length > 1)
      ? members.map((m) => slim(m.line)).filter(Boolean)
      : null,
  };
  const blob = new Blob([JSON.stringify(out)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kavbug-קו-${line.number}-${cityName || "עיר"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// כרטיס תקלה — מציג הכרעת AI אוטומטית אם הגיעה, אחרת כפתור לבדיקה ידנית.
// members (אופציונלי) — רשימת קווים שאוחדו לאותו באג זהה, לפירוט per-line.
function AIVerdict({ w, auto, members }) {
  const [st, setSt] = React.useState(auto || { status: "idle" });
  React.useEffect(() => { if (auto) setSt(auto); }, [auto && auto.status, auto && auto.verdict]);
  const d = w && w.diag;
  const merged = members && members.length > 1;
  const ask = async (e) => {
    if (e) e.stopPropagation();
    if (!d) { setSt({ status: "error", msg: "אין נתוני מסלול" }); return; }
    setSt({ status: "loading" });
    // runAIVerdict חסין-קריסות: לעולם אינו זורק — נופל לגיבוי 4 השערים בעת כשל.
    const v = await runAIVerdict(d);
    setSt({ status: "done", verdict: v.verdict, reason: v.reason, fallback: v.fallback, source: v.fallback ? "quick" : "ai" });
  };
  // שרשרת תחנות-סמך (Flow Context) — נפרסת לרוחב הפאנל הנוכחי
  const chain = (prev, a, b, next) => [prev, a, b, next].filter(Boolean);
  const cls = aiVerdictClass(st.status === "done" ? st.verdict : "doubt");
  // הכרעה-לתצוגה לכל קו מאוחד: מ-auto אם הסתיים, אחרת חישוב גיבוי דטרמיניסטי.
  const memberVerdict = (m) => {
    if (m.auto && m.auto.status === "done") return { verdict: m.auto.verdict, reason: stripArabic(m.auto.reason || "") };
    return m.diag ? fallbackVerdict(m.diag) : { verdict: "ספק", reason: "" };
  };
  return (
    <div className="ai-verdict" onClick={(e) => e.stopPropagation()}>
      {st.status === "idle" && (
        <button className="ai-btn" onClick={ask}>🤖 בדיקת AI — ניתוח מסלול</button>
      )}
      {st.status === "loading" && <div className="ai-loading">מנתח קואורדינטות עם AI…</div>}
      {st.status === "error" && <div className="ai-err">{st.msg}</div>}
      {st.status === "done" && (
        <div className={"ai-analysis " + cls}>
          <div className="aa-head">
            <span className="ai-verd">{st.verdict}</span>
            <span className="aa-title">ניתוח מסלול AI{merged ? ` — קווים ${members.map((m) => m.number).join(", ")}` : (d ? ` — קו ${d.lineNumber}` : "")}</span>
            {(st.fallback || st.source === "quick") && <span className="aa-fallback" title="חושב במצב אבחון-מהיר לפי שערי ההחלטה (ה-AI לא היה נגיש כרגע)">⚡ אבחון מהיר</span>}
            <button className="ai-redo" onClick={ask} title="בדוק שוב">↻</button>
          </div>
          {merged && (
            <div className="aa-merged">
              <div className="aa-merged-lbl">פירוט לכל קו שאוחד</div>
              {members.map((m) => {
                const mv = memberVerdict(m);
                return (
                  <div key={m.number} className={"aa-merged-row " + aiVerdictClass(mv.verdict)}>
                    <span className="amr-num" style={{ background: m.color }}>{m.number}</span>
                    <span className="amr-verd">{mv.verdict}</span>
                    <span className="amr-reason">{mv.reason}</span>
                  </div>
                );
              })}
            </div>
          )}
          {!merged && d && (d.testedSequence || d.referenceSequence) && (
            <div className="aa-flow">
              <div className="aa-flow-lbl">רצף תחנות (סדר נסיעה)</div>
              {d.testedSequence && (
                <div className="seqrow">
                  <span className="seqlbl">קו {d.lineNumber} <span className="seqtag">נבדק</span></span>
                  <span className="seqchain">
                    {chain(d.testedPrev, d.testedSequence.fromName, d.testedSequence.toName, d.testedNext).map((nm, i, arr) => (
                      <React.Fragment key={i}>
                        <span className={"seqstop " + (nm === d.testedSequence.fromName || nm === d.testedSequence.toName ? "core" : "")}>{nm}</span>
                        {i < arr.length - 1 && <span className="seqarrow">←</span>}
                      </React.Fragment>
                    ))}
                  </span>
                </div>
              )}
              {d.referenceSequence && (
                <div className="seqrow">
                  <span className="seqlbl">קו {d.refNumber} <span className="seqtag ref">ייחוס</span></span>
                  <span className="seqchain">
                    {chain(d.refPrev, d.referenceSequence.fromName || d.fromName, d.referenceSequence.toName || d.toName, d.refNext).map((nm, i, arr) => (
                      <React.Fragment key={i}>
                        <span className={"seqstop " + (nm === (d.referenceSequence.fromName || d.fromName) || nm === (d.referenceSequence.toName || d.toName) ? "core" : "")}>{nm}</span>
                        {i < arr.length - 1 && <span className="seqarrow">←</span>}
                      </React.Fragment>
                    ))}
                  </span>
                </div>
              )}
              {d.differentApproach && st.verdict !== "אמיתי" && (
                <div className="aa-note">⚠️ הקווים מגיעים למקטע מתחנה קודמת שונה — ייתכן תמרון גישה/פנייה לצומת.</div>
              )}
            </div>
          )}
          <div className="aa-reason">{st.reason}</div>
        </div>
      )}
    </div>
  );
}

function ProblemCard({ line, active, onClick, auto, dim, members, cityName }) {
  const isOk = line.redundantCount === 0;
  const w = line.worst;
  const merged = members && members.length > 1;
  return (
    <div className={"card " + (active ? "active " : "") + (isOk ? "ok " : "") + (merged ? "merged " : "") + (dim ? "dim" : "")} onClick={onClick}>
      <div className="card-top">
        {merged ? (
          <div className="badge-stack">
            {members.map((m) => (
              <span key={m.number} className="badge-line" style={{ background: m.color }}>{m.number}</span>
            ))}
          </div>
        ) : (
          <span className="badge-line" style={{ background: line.color }}>{line.number}</span>
        )}
        <div className="card-route">
          <div className="name">{line.name}</div>
          <div className="op">{merged ? `${members.length} קווים — אותו עיקוף זהה` : line.operator}</div>
        </div>
        <span className={"sev " + line.severity}>{SEV_LABEL[line.severity]}</span>
      </div>
      {isOk ? (
        <div className="card-body ok-body">
          <span className="ok-text">✓ אין עיקופים מיותרים</span>
        </div>
      ) : w.type === "spur" ? (
        <React.Fragment>
          <div className="card-body detour">
            <div className="big orange">
              <span className="num">{fmt(w.km)}</span> <span className="un">ק"מ מיותרים</span>
            </div>
            <div className="why">
              <div className="why-row">
                <span className="why-lbl">הבעיה</span>
                <span>הקו עושה <b>פרסה</b> — יוצא מהנתיב כדי לעצור ב<b>{w.apex ? w.apex.name : w.to.name}</b> וחוזר כמעט לאותה נקודה.</span>
              </div>
              <div className="why-row">
                <span className="why-lbl">לעומת</span>
                <span>{w.refNumber != null
                  ? <React.Fragment>קו <b>{w.refNumber}</b> עובר באזור ישר, בלי הפרסה.</React.Fragment>
                  : <React.Fragment>קווים אחרים עוברים באזור <b>ישר</b>, בלי הפרסה.</React.Fragment>}</span>
              </div>
              <div className="why-row fix">
                <span className="why-lbl">המלצה</span>
                <span>לוותר על הפרסה — חיסכון של <b>{fmt(w.km)}</b> ק"מ בכל נסיעה.</span>
              </div>
            </div>
          </div>
          <div className="issue-tags">
            {line.spurCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.spurCount} פרסה</span>
            )}
            {line.detourCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.detourCount} עיקוף</span>
            )}
          </div>
        </React.Fragment>
      ) : w.type === "loop" ? (
        <React.Fragment>
          <div className="card-body detour">
            <div className="big orange">
              <span className="num">{fmt(w.km)}</span> <span className="un">ק"מ מיותרים</span>
            </div>
            <div className="why">
              <div className="why-row">
                <span className="why-lbl">הבעיה</span>
                <span>הקו עושה <b>סטייה קצרה מהנתיב הישר</b> בין <b>{w.from.name}</b> ל-<b>{w.to.name}</b>.</span>
              </div>
              <div className="why-row">
                <span className="why-lbl">לעומת</span>
                <span>{w.refNumber != null
                  ? <React.Fragment>קו <b>{w.refNumber}</b> עובר בין אותן תחנות ישר, ב-<b>{fmt(w.refKm)}</b> ק"מ.</React.Fragment>
                  : <React.Fragment>קווים אחרים עוברים באותו מקום <b>ישר</b>, בלי הסטייה.</React.Fragment>}</span>
              </div>
              <div className="why-row fix">
                <span className="why-lbl">המלצה</span>
                <span>לעבור ישר במקום לעקוף — חיסכון של <b>{fmt(w.km)}</b> ק"מ בכל נסיעה.</span>
              </div>
            </div>
          </div>
          <div className="issue-tags">
            {line.detourCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.detourCount} עיקוף</span>
            )}
            {line.loopCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.loopCount} סטייה</span>
            )}
          </div>
        </React.Fragment>
      ) : w.type === "repeat" ? (
        <React.Fragment>
          <div className="card-body detour">
            <div className="big orange">
              <span className="num">{fmt(w.km)}</span> <span className="un">ק"מ מיותרים</span>
            </div>
            <div className="why">
              <div className="why-row">
                <span className="why-lbl">הבעיה</span>
                <span>בין <b>{w.from.name}</b> ל-<b>{w.to.name}</b>, בלי תחנות בדרך, הקו <b>נוסע שוב</b> באותו כיוון על דרך שכבר עבר בה.</span>
              </div>
              <div className="why-row fix">
                <span className="why-lbl">המלצה</span>
                <span>לוותר על הנסיעה החוזרת — חיסכון של <b>{fmt(w.km)}</b> ק"מ בכל נסיעה.</span>
              </div>
            </div>
          </div>
        </React.Fragment>
      ) : w.type === "selfloop" ? (
        <React.Fragment>
          <div className="card-body detour">
            <div className="big orange">
              <span className="num">{fmt(w.km)}</span> <span className="un">ק"מ מיותרים</span>
            </div>
            <div className="why">
              <div className="why-row">
                <span className="why-lbl">הבעיה</span>
                <span>הקו <b>מקיף כיכר/לולאה</b> בין <b>{w.from.name}</b> ל-<b>{w.to.name}</b> — נוסע <b>{fmt(w.diag ? w.diag.lineRoadKm : w.longKm)}</b> ק"מ במקטע.</span>
              </div>
              <div className="why-row">
                <span className="why-lbl">לעומת</span>
                <span>{w.refNumber != null
                  ? <React.Fragment>קו <b>{w.refNumber}</b> עובר את אותו קטע ישר, ב-<b>{fmt(w.refKm)}</b> ק"מ בלבד — בלי הסיבוב.</React.Fragment>
                  : <React.Fragment>קו אחר עובר את אותו קטע <b>ישר</b>, בלי הסיבוב.</React.Fragment>}</span>
              </div>
              <div className="why-row fix">
                <span className="why-lbl">המלצה</span>
                <span>לעבור ישר {w.refNumber != null ? <React.Fragment>כמו קו <b>{w.refNumber}</b></React.Fragment> : "כמו הקו האחר"} — חיסכון של <b>{fmt(w.km)}</b> ק"מ בכל נסיעה.</span>
              </div>
            </div>
          </div>
          <div className="issue-tags">
            {line.loopCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.loopCount} לולאה</span>
            )}
          </div>
        </React.Fragment>
      ) : (
        <React.Fragment>
          <div className="card-body detour">
            <div className="big orange">
              <span className="num">{fmt(w.km)}</span> <span className="un">ק"מ מיותרים</span>
            </div>
            <div className="why">
              <div className="why-row">
                <span className="why-lbl">הבעיה</span>
                <span>בין <b>{w.from.name}</b> ל-<b>{w.to.name}</b> הקו נוסע <b>{fmt(w.longKm)}</b> ק"מ דרך עוקפת.</span>
              </div>
              <div className="why-row">
                <span className="why-lbl">לעומת</span>
                <span>קו <b>{w.refNumber}</b> מחבר את אותן שתי תחנות ב-<b>{fmt(w.refKm)}</b> ק"מ בלבד.</span>
              </div>
              <div className="why-row fix">
                <span className="why-lbl">המלצה</span>
                <span>לקצר את הקטע לדרך של קו <b>{w.refNumber}</b> ולחסוך <b>{fmt(w.km)}</b> ק"מ בכל נסיעה.</span>
              </div>
            </div>
          </div>
          <div className="issue-tags">
            {line.detourCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.detourCount} עיקוף</span>
            )}
            {line.loopCount > 0 && (
              <span className="itag"><span className="idot detour"></span>{line.loopCount} סטייה</span>
            )}
          </div>
        </React.Fragment>
      )}
      {!isOk && w && <AIVerdict w={w} auto={auto} members={members} />}
      {!isOk && w && (
        <button
          className="card-export"
          onClick={(e) => { e.stopPropagation(); exportLineDebug(line, cityName, members); }}
          title="הורדת נתוני הקו (כולל אבחון העיקוף) לקובץ — לשליחה לבדיקה"
        >
          ⬇ הורדת נתוני הקו לבדיקה
        </button>
      )}
    </div>
  );
}

function Stats({ city }) {
  return (
    <div className="stats">
      <div className="stat">
        <div className="v">{city.totalLines}</div>
        <div className="k">קווים נסרקו</div>
      </div>
      <div className="stat">
        <div className={"v " + (city.flaggedCount ? "alert" : "")}>{city.flaggedCount}</div>
        <div className="k">קווים עם באג</div>
      </div>
      <div className="stat">
        <div className={"v " + (city.totalWasted ? "alert" : "")}>{fmt(city.totalWasted)}</div>
        <div className="k">ק"מ מיותרים</div>
      </div>
    </div>
  );
}

function Breakdown({ city }) {
  if (!city.flaggedCount) return null;
  return (
    <div className="breakdown">
      <div className="bd-item">
        <span className="idot detour"></span>
        <b>{city.detourTotal}</b> עיקופים בין תחנות
      </div>
      {city.spurTotal > 0 && (
        <div className="bd-item">
          <span className="idot detour"></span>
          <b>{city.spurTotal}</b> פרסות (יציאה וחזרה)
        </div>
      )}
      <div className="bd-item">
        <span className="idot loop"></span>
        <b>{city.loopTotal}</b> סטיות קצרות מהנתיב
      </div>
    </div>
  );
}

function Panel({ city, activeIdx, setActiveIdx, aiReview }) {
  const [filterMode, setFilterMode] = React.useState("real"); // real | doubt
  const rv = aiReview || { verdicts: {}, total: 0, done: 0, active: false };
  const keyOf = (line) => line.number + "|" + line.name;
  const flagged = city.lines.map((line, i) => ({ line, i })).filter((x) => x.line.redundantCount > 0);
  // קטגוריית הכרעה לכל קו. *לעולם לא מעלימים* — רק מתייגים וממיינים. קו שטרם
  // נבדק או שה-AI אישר כ"אמיתי" => קבוצת "אמיתי/לבדיקה"; רעש/כיסוי/ספק => "בספק".
  const verdictOf = (line) => {
    const v = rv.verdicts[keyOf(line)];
    return v && v.status === "done" ? v.verdict : null;
  };
  // "לא ניתן להשוואה" = השוואה לא-תקפה (קו-הייחוס מכיוון/ענף שונה, תחנת-קצה,
  // רצף שונה...) — *אינו ספק*, אלא לא-רלוונטי. מופרד לקבוצה משלו ואינו מזהם את
  // "אמיתי" ולא את "ספק". (קו 159 מול קו 152 שמגיע מ-4 ק"מ משם.)
  const isNotComp = (line) => verdictOf(line) === "לא ניתן להשוואה";
  const isDoubt = (line) => {
    const vd = verdictOf(line);
    return vd === "רעש" || vd === "כיסוי לגיטימי" || vd === "ספק";
  };
  const confirmedCount = flagged.filter((x) => verdictOf(x.line) === "אמיתי").length;
  const doubtCount = flagged.filter((x) => isDoubt(x.line)).length;
  const notCompCount = flagged.filter((x) => isNotComp(x.line)).length;
  const pendingCount = Math.max(0, flagged.length - confirmedCount - doubtCount - notCompCount);
  // תיאור סיכום דינמי — מציג אך ורק סטטוסים שערכם > 0 (אסור להציג ערך 0).
  // אם "בספק" = 0 → "אמיתיים ולבדיקה בלבד"; אם רק קטגוריה אחת → היא בלבד; וכו'.
  const statusSummary = () => {
    const present = [];
    if (confirmedCount > 0) present.push("אמיתיים");
    if (pendingCount > 0) present.push("לבדיקה");
    if (doubtCount > 0) present.push("בספק");
    if (!present.length) return "אין באגים פעילים";
    const joined = present.length === 1
      ? present[0]
      : present.slice(0, -1).join(", ") + " ו" + present[present.length - 1];
    return joined + (present.length < 3 ? " בלבד" : "");
  };
  // מיון: אמיתי תחילה, אחר כך ממתינים, ואז בספק (אך כולם נשארים ברשימה).
  const rank = (line) => {
    const vd = verdictOf(line);
    if (vd === "אמיתי") return 0;
    if (vd == null) return 1;          // טרם נבדק / ממתין
    return 2;                          // בספק (רעש/כיסוי/ספק)
  };
  const sorted = [...flagged].sort((a, b) => {
    const r = rank(a.line) - rank(b.line);
    return r !== 0 ? r : (b.line.wasted - a.line.wasted);
  });
  const visible = sorted.filter((x) => {
    if (filterMode === "real") return !isDoubt(x.line) && !isNotComp(x.line); // אמיתי + ממתינים
    if (filterMode === "doubt") return isDoubt(x.line);                       // רעש/כיסוי/ספק
    if (filterMode === "notcomp") return isNotComp(x.line);                   // לא ניתן להשוואה
    return true; // "all"
  });
  // ── איחוד באגים זהים (Identical Bug Consolidation) ──
  // אם אותו מקטע (מוצא→יעד) מול אותו קו-ייחוס מופיע בכמה קווים נבדקים (כמו 67/70),
  // מאחדים אותם לכרטיס אחד. החתימה מורכבת ממזהי תחנות-הקצה ומספר קו-הייחוס.
  const sigOf = (line) => {
    const ww = line.worst;
    if (!ww || !ww.from || !ww.to) return null;
    return `${ww.from.id}→${ww.to.id}@${ww.refNumber == null ? "-" : ww.refNumber}`;
  };
  const groups = [];
  const bySig = {};
  visible.forEach(({ line, i }) => {
    const s = sigOf(line);
    const member = {
      line, i, number: line.number, color: line.color,
      diag: line.worst && line.worst.diag,
      auto: rv.verdicts[keyOf(line)],
    };
    if (s && bySig[s]) {
      // איחוד באגים זהים — אך כל מספר-קו פעם אחת בלבד (דה-דופ, מונע "35, 35").
      if (!bySig[s].members.some((m) => String(m.number) === String(member.number))) {
        bySig[s].members.push(member);
      }
      return;
    }
    const g = { key: s || (line.number + "|" + line.name), members: [member] };
    if (s) bySig[s] = g;
    groups.push(g);
  });
  return (
    <aside className="panel">
      <Stats city={city} />
      <Breakdown city={city} />
      <div className="list-head">
        <h3 className="list-title">
          קווים עם באג
          <span className="lh-count">
            {rv.active
              ? `(ה-AI בודק… ${rv.done}/${rv.total})`
              : <bdi>{"— " + statusSummary()}</bdi>}
          </span>
        </h3>
      </div>
      {flagged.length > 0 && (rv.done > 0) && (
        <div className="seg-filter" role="tablist">
          <button className={"seg" + (filterMode === "real" ? " on" : "")} onClick={() => setFilterMode("real")}>אמיתי {confirmedCount + pendingCount}</button>
          <button className={"seg" + (filterMode === "doubt" ? " on" : "")} onClick={() => setFilterMode("doubt")}>ספק {doubtCount}</button>
          {notCompCount > 0 && (
            <button className={"seg" + (filterMode === "notcomp" ? " on" : "")} onClick={() => setFilterMode("notcomp")}>לא רלוונטי {notCompCount}</button>
          )}
        </div>
      )}
      <div className="cards">
        {city.flaggedCount === 0 && (
          <div className="all-ok">✓ לא זוהו תקלות בעיר זו</div>
        )}
        {groups.map((g) => {
          const primary = g.members[0];
          const isMerged = g.members.length > 1;
          const activeHere = g.members.some((m) => activeIdx === m.i);
          return (
            <ProblemCard
              key={g.key}
              line={primary.line}
              active={activeHere}
              onClick={() => setActiveIdx(primary.i)}
              auto={primary.auto}
              dim={isDoubt(primary.line) || isNotComp(primary.line)}
              members={isMerged ? g.members : null}
              cityName={city.name}
            />
          );
        })}
      </div>
    </aside>
  );
}

// רשת ביטחון לכל הדף (שלמה 18.10): שגיאה ברכיב אחד לא משאירה דף ריק
class RootSafe extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { console.error("RootSafe:", err, info && info.componentStack); }
  render() {
    if (!this.state.err) return this.props.children;
    return <div dir="rtl" style={{ maxWidth: 520, margin: "15vh auto", padding: "24px 20px", textAlign: "center", font: "16px/1.6 system-ui, sans-serif" }}>
      <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>משהו השתבש בדף</div>
      <div style={{ opacity: .75, marginBottom: 16 }}>רענון של הדף בדרך כלל פותר את זה.</div>
      <button type="button" onClick={() => location.reload()} style={{ font: "inherit", fontWeight: 700, padding: "10px 22px", borderRadius: 12, border: 0, background: "#0f172a", color: "#fff", cursor: "pointer" }}>רענון</button>
    </div>;
  }
}

Object.assign(window, { navTimeText, RootSafe, TopBar, Panel, ReportPanel, Stats, ProblemCard, UploadModal, InfoModal, CountryModal, IssueReportModal, CITY_PRESETS, fmt, SEV_LABEL, KAVBUG_VERSION, runAIVerdict, buildVerdictPrompt, dirLabel, aiComplete, aiAvailable, fallbackVerdict, stripArabic });
