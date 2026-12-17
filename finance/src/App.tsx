import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Brain, ChartColumn, Compass, House, List, Plus, Settings as SettingsIcon, Shapes, Sparkles, Target, Wallet, Eye, EyeOff, Undo2 } from "lucide-react";
import { store, useStore } from "./lib/store";
import { go, useRoute, type Route } from "./lib/services";
import { Brand, Sheet, Toasts, toast } from "./components/ui";
import Home from "./pages/Home";
import Capture from "./pages/Capture";
import Activity from "./pages/Activity";
import Insights from "./pages/Insights";
import Advisor from "./pages/Advisor";
import Plan from "./pages/Plan";
import Wealth from "./pages/Wealth";
import Learn from "./pages/Learn";
import Settings from "./pages/Settings";
import Welcome from "./pages/Welcome";
import Categories from "./pages/Categories";
import Memory from "./pages/Memory";

const NAV: { r: Route; label: string; icon: ReactNode }[] = [
  { r: "home", label: "סקירה", icon: <House size={20} strokeWidth={1.9} /> },
  { r: "activity", label: "תנועות", icon: <List size={20} strokeWidth={1.9} /> },
  { r: "advisor", label: "ביקורת ויועץ", icon: <Sparkles size={20} strokeWidth={1.9} /> },
  { r: "categories", label: "קטגוריות", icon: <Shapes size={20} strokeWidth={1.9} /> },
  { r: "insights", label: "ניתוח ומדדים", icon: <ChartColumn size={20} strokeWidth={1.9} /> },
  { r: "plan", label: "תכנון ואתגרים", icon: <Target size={20} strokeWidth={1.9} /> },
  { r: "wealth", label: "הון והשקעות", icon: <Wallet size={20} strokeWidth={1.9} /> },
];
const NAV2: { r: Route; label: string; icon: ReactNode }[] = [
  { r: "memory", label: "הזיכרון", icon: <Brain size={20} strokeWidth={1.9} /> },
  { r: "learn", label: "עקרונות", icon: <BookOpen size={20} strokeWidth={1.9} /> },
  { r: "settings", label: "הגדרות והורדה", icon: <SettingsIcon size={20} strokeWidth={1.9} /> },
];
const TABS: { r: Route; label: string; icon: ReactNode }[] = [
  { r: "home", label: "סקירה", icon: <House size={22} strokeWidth={1.9} /> },
  { r: "activity", label: "תנועות", icon: <List size={22} strokeWidth={1.9} /> },
  { r: "add", label: "הוספה", icon: <Plus size={28} strokeWidth={2.4} /> },
  { r: "advisor", label: "ביקורת", icon: <Sparkles size={22} strokeWidth={1.9} /> },
  { r: "plan", label: "עוד", icon: <Compass size={22} strokeWidth={1.9} /> },
];

function Page({ route }: { route: Route }) {
  switch (route) {
    case "add":
      return <Capture />;
    case "activity":
      return <Activity />;
    case "insights":
      return <Insights />;
    case "advisor":
      return <Advisor />;
    case "plan":
      return <Plan />;
    case "wealth":
      return <Wealth />;
    case "learn":
      return <Learn />;
    case "settings":
      return <Settings />;
    case "categories":
      return <Categories />;
    case "memory":
      return <Memory />;
    default:
      return <Home />;
  }
}

function Loading({ slow }: { slow: boolean }) {
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <div style={{ display: "grid", gap: 14, justifyItems: "center", textAlign: "center" }}>
        <Brand size={48} />
        <b style={{ fontSize: 22 }}>מצפן</b>
        <p className="muted">{slow ? "האחסון מגיב לאט. הנתונים שלך בטוחים — עוד רגע." : "טוען את הנתונים שלך…"}</p>
      </div>
    </div>
  );
}

export default function App() {
  const s = useStore();
  const route = useRoute();
  const { data } = s;
  const [more, setMore] = useState(false);

  useEffect(() => {
    const off = store.onWriteError((msg) => toast(msg));
    return () => {
      off();
    };
  }, []);

  if (s.status === "connecting" || (!s.fresh && !s.slow && !data.profile)) return <Loading slow={s.slow} />;
  if (s.status === "error" && !s.fresh) {
    return (
      <div className="page">
        <div className="empty">
          <h2>לא הצלחתי להתחבר לאחסון</h2>
          <p>נסה לרענן את העמוד. אם זה חוזר, ייתכן שהגישה לאחסון לא מאושרת בתצוגה הזו.</p>
        </div>
      </div>
    );
  }
  if (!data.profile?.onboarded) return <Welcome />;

  const hidden = data.settings.hideAmounts;
  const nav = (items: typeof NAV) =>
    items.map((n) => (
      <a key={n.r} href={`#${n.r}`} className="nav-item" aria-current={route === n.r ? "page" : undefined}>
        {n.icon}
        {n.label}
      </a>
    ));

  return (
    <div className={`shell ${hidden ? "blur" : ""}`}>
      <aside className="rail">
        <div className="brand">
          <Brand />
          מצפן
        </div>
        <a href="#add" className="btn accent block rail-add">
          <Plus size={18} strokeWidth={2.6} /> הוספת הוצאות
        </a>
        {nav(NAV)}
        <div className="nav-sep" />
        {nav(NAV2)}
        <div className="rail-foot">
          <div className="row" style={{ gap: 4 }}>
            <button className="icon-btn" onClick={() => store.saveSettings({ hideAmounts: !hidden })} aria-label={hidden ? "הצג סכומים" : "הסתר סכומים"} title={hidden ? "הצג סכומים" : "הסתר סכומים"}>
              {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
            <button
              className="icon-btn"
              disabled={!s.canUndo}
              onClick={async () => {
                const l = await store.undo();
                if (l) toast(`בוטל: ${l}`);
              }}
              aria-label="בטל פעולה אחרונה"
              title="בטל פעולה אחרונה"
            >
              <Undo2 size={18} />
            </button>
          </div>
          {s.storeKind === "local" ? "נשמר בדפדפן הזה בלבד" : "נשמר בחשבון Claude שלך"}
        </div>
      </aside>

      <header className="topbar">
        <div className="brand">
          <Brand size={26} />
          מצפן
        </div>
        <div className="row" style={{ gap: 2 }}>
          <button className="icon-btn" onClick={() => store.saveSettings({ hideAmounts: !hidden })} aria-label={hidden ? "הצג סכומים" : "הסתר סכומים"}>
            {hidden ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
          <button className="icon-btn" onClick={() => go("insights")} aria-label="ניתוח">
            <ChartColumn size={20} />
          </button>
          <button className="icon-btn" onClick={() => go("settings")} aria-label="הגדרות">
            <SettingsIcon size={20} />
          </button>
        </div>
      </header>

      <main className="main">
        {s.slow && !s.fresh && <div className="banner" style={{ margin: 12 }}>האחסון עוד לא אישר את הנתונים העדכניים. אל תמחק דברים עד שזה יתעדכן.</div>}
        <Page route={route} />
      </main>

      <nav className="tabbar" aria-label="ניווט">
        {TABS.map((t) =>
          t.r === "add" ? (
            <a key={t.r} href="#add" className="tab" aria-label="הוספה" aria-current={route === "add" ? "page" : undefined}>
              <span className="tab-add">{t.icon}</span>
            </a>
          ) : t.r === "plan" ? (
            <button key={t.r} className="tab" onClick={() => setMore(true)} aria-current={["plan", "wealth", "learn", "insights", "settings", "categories", "memory"].includes(route) ? "page" : undefined}>
              {t.icon}
              {t.label}
            </button>
          ) : (
            <a key={t.r} href={`#${t.r}`} className="tab" aria-current={route === t.r ? "page" : undefined}>
              {t.icon}
              {t.label}
            </a>
          ),
        )}
      </nav>
      {more && (
        <Sheet title="עוד" onClose={() => setMore(false)}>
          <div className="more-grid">
            {[...NAV.filter((n) => !["home", "activity", "advisor"].includes(n.r)), ...NAV2].map((n) => (
              <a key={n.r} href={`#${n.r}`} className="more-tile" onClick={() => setMore(false)} aria-current={route === n.r ? "page" : undefined}>
                {n.icon}
                <span>{n.label}</span>
              </a>
            ))}
          </div>
        </Sheet>
      )}
      <Toasts />
    </div>
  );
}
