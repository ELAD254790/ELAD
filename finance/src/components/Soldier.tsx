import { CalendarClock, ExternalLink, Gift, Medal, PiggyBank, Receipt, Wallet } from "lucide-react";
import type { Service } from "../lib/types";
import { useData } from "../lib/store";
import { dischargeMoney, entitlements, isSoldier, RATES_AS_OF, SERVICE_RATES, type Entitlement } from "../lib/soldier";
import { ils, monthName } from "../lib/format";
import { Field, Seg } from "./ui";

/** Enlistment month, expected discharge month and track: enough to estimate the grant and the deposit. */
export function ServiceFields({ value, onChange }: { value: Service; onChange: (s: Service) => void }) {
  return (
    <div className="service-fields">
      <div className="grid-2">
        <Field label="התגייסות (חודש)">
          <input id="sv-start" className="input" type="month" value={value.start ?? ""} onChange={(e) => onChange({ ...value, start: e.target.value || undefined })} />
        </Field>
        <Field label="שחרור צפוי (חודש)">
          <input id="sv-end" className="input" type="month" value={value.end ?? ""} onChange={(e) => onChange({ ...value, end: e.target.value || undefined })} />
        </Field>
      </div>
      <Field label="מסלול" hint={`קובע את התעריף של המענק והפיקדון (${RATES_AS_OF})`}>
        <Seg<NonNullable<Service["track"]>>
          value={value.track ?? "rear"}
          onChange={(track) => onChange({ ...value, track })}
          options={(Object.keys(SERVICE_RATES) as NonNullable<Service["track"]>[]).map((k) => ({ v: k, l: SERVICE_RATES[k].label }))}
        />
      </Field>
    </div>
  );
}

const ICON: Record<Entitlement["id"], typeof Gift> = { "child-savings": PiggyBank, grant: Gift, deposit: Wallet, "tax-points": Receipt, "gemel-invest": Medal };
const WHEN: Record<Entitlement["when"], string> = { now: "עכשיו", "21": "גיל 21", discharge: "בשחרור", after: "אחרי השחרור" };

/** "Money waiting for you": the discharge grant and deposit in shekels, and what not to lose on the way. */
export function MoneyWaiting() {
  const d = useData();
  if (!isSoldier(d)) return null;
  const m = dischargeMoney(d.profile);
  const list = entitlements(d);
  return (
    <section className="section">
      <div className="money-waiting">
        <div className="mw-head">
          <span className="eyebrow">
            <Medal size={14} /> כסף שמחכה לך
          </span>
          {m ? (
            <>
              <h2 className="num">{ils(m.grant + m.deposit)}</h2>
              <p>
                מענק שחרור {ils(m.grant)} + פיקדון {ils(m.deposit)} · {m.months} חודשי שירות{m.complete ? "" : " עד היום (הגדר תאריך שחרור לסכום המלא)"}
                {m.grantBy ? ` · המענק עד ${monthName(m.grantBy)}` : ""}
              </p>
              <p className="small" style={{ opacity: 0.75 }}>
                הערכה לפי תעריפי {RATES_AS_OF}, צמודים למדד. הסכום המדויק — באזור האישי באתר האגף לחיילים משוחררים.
              </p>
            </>
          ) : (
            <>
              <h2>כמה יחכה לך בשחרור?</h2>
              <p>הגדר בהגדרות את חודש הגיוס, השחרור הצפוי והמסלול — ותראה את המענק והפיקדון בשקלים.</p>
            </>
          )}
        </div>
        <div className="mw-list">
          {list.map((e) => {
            const I = ICON[e.id] ?? CalendarClock;
            return (
              <div key={e.id} className="mw-item">
                <span className="mw-ico">
                  <I size={18} />
                </span>
                <div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <b>{e.title}</b>
                    <span className="chip">{WHEN[e.when]}</span>
                    {e.amount && <span className="small good">{e.amount}</span>}
                  </div>
                  <p className="small" style={{ margin: "4px 0" }}>
                    {e.body}
                  </p>
                  <p className="small" style={{ margin: 0 }}>
                    <b>מה לעשות: </b>
                    {e.action}
                  </p>
                  <a className="small muted" href={e.source.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={12} style={{ verticalAlign: "-1px" }} /> {e.source.label}
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
