import { useState } from "react";
import { Download, HardDrive, Monitor, Smartphone } from "lucide-react";
import { hasClaude, saveFile } from "../lib/platform";
import { toast } from "./ui";

export const IS_OFFLINE = import.meta.env.MODE === "offline";

/** "Where can I have Matzpen": phone home screen, desktop app, or a single file that works offline. */
export function AppDownload({ install }: { install?: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const res = await fetch(new URL("matzpen.html", location.href));
      if (!res.ok) throw new Error(String(res.status));
      const buf = await res.arrayBuffer();
      // the whole app is ~3.6MB; a small page here means the server answered with something else
      if (buf.byteLength < 500_000) throw new Error("not the app file");
      const blob = new Blob([buf], { type: "text/html" });
      const r = await saveFile("matzpen.html", blob);
      if (r === "saved") toast("מצפן ירד כקובץ. פתח את matzpen.html בדפדפן — והוא עובד גם בלי אינטרנט.");
      else if (r === "declined") toast("ההורדה בוטלה");
      else toast("ההורדה לא זמינה כאן");
    } catch {
      toast("לא הצלחתי להביא את הקובץ. נסה שוב בעוד רגע.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="app-card" id="download">
      <div className="row" style={{ gap: 14 }}>
        <svg width="54" height="54" viewBox="0 0 32 32" aria-hidden style={{ flexShrink: 0, filter: "drop-shadow(0 6px 14px rgba(0,0,0,.35))" }}>
          <rect width="32" height="32" rx="9" fill="#bdf563" />
          <path d="M16 5 L19.2 16 L16 27 L12.8 16 Z" fill="#0d3a2d" />
          <path d="M16 5 L19.2 16 L12.8 16 Z" fill="#fff" />
        </svg>
        <div>
          <h2 style={{ margin: 0, color: "#fff" }}>מצפן אצלך</h2>
          <p style={{ margin: "2px 0 0", color: "rgba(234,255,241,.75)" }}>{IS_OFFLINE ? "זו הגרסה המקומית — רצה מהקובץ, בלי שרת." : "שלוש דרכים להחזיק את מצפן קרוב."}</p>
        </div>
      </div>
      <div className="app-ways">
        <div>
          <Smartphone size={20} />
          <b>בטלפון</b>
          <span>
            iPhone: פתח את הקישור בספארי ← שיתוף ← <b>הוסף למסך הבית</b>.<br />
            Android: ב-Chrome ← ⋮ ← <b>הוסף למסך הבית</b>.
          </span>
        </div>
        <div>
          <Monitor size={20} />
          <b>במחשב</b>
          <span>{hasClaude() ? "באפליקציית Claude למחשב: התקן כאפליקציה — חלון ואייקון משלה, אותם נתונים." : "פתח את מצפן מתוך Claude כדי להתקין אותו כאפליקציה במחשב."}</span>
          {install}
        </div>
        <div>
          <HardDrive size={20} />
          <b>קובץ אחד, בלי אינטרנט</b>
          <span>כל האפליקציה בקובץ HTML אחד. הנתונים נשמרים בדפדפן שפותח אותו; לקריאת צילומים צריך מפתח API של Claude משלך.</span>
          {!IS_OFFLINE && (
            <button className="btn accent" onClick={download} disabled={busy} style={{ justifySelf: "start" }}>
              <Download size={17} /> {busy ? "מוריד…" : "הורד את מצפן (3.6MB)"}
            </button>
          )}
        </div>
      </div>
      <p className="small" style={{ margin: 0, color: "rgba(234,255,241,.7)" }}>
        מעבירים נתונים בין הגרסאות עם <b>ייצוא גיבוי</b> בצד אחד ו<b>ייבוא</b> בצד השני (למטה, תחת "גיבוי").
      </p>
    </div>
  );
}
