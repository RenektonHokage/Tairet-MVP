import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import {
  getDayKeyFromOperationalIso,
  profileHours,
  getTodayScheduleLabel,
  type LocalInfo,
} from "@/lib/locals";
import { getAsuncionOperationalDayIso } from "@/lib/operationalDay";

function localDates() {
  const now = new Date();
  return {
    date: getAsuncionOperationalDayIso(now, 0),
    serviceDay: getAsuncionOperationalDayIso(now),
  };
}

export default function ProfileHours({ local }: { local: LocalInfo }) {
  const [{ date, serviceDay }, setDates] = useState(localDates);
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const next = localDates();
      setDates((old) =>
        old.date === next.date && old.serviceDay === next.serviceDay
          ? old
          : next,
      );
      timer = window.setTimeout(refresh, 60000 - (Date.now() % 60000) + 10);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const { weeks, dates } = profileHours(local);
  const serviceDate = local.operational_date || serviceDay;
  const isCurrent = serviceDate === date || serviceDate === serviceDay;
  const hasOverride =
    local.is_open_today === false ||
    (local.is_open_today === true && !!local.today_hours?.trim());
  const override =
    isCurrent && hasOverride ? getTodayScheduleLabel(local) : null;
  if (!dates.length && !weeks.length && !override) return null;
  const today = getDayKeyFromOperationalIso(date);
  const serviceKey = getDayKeyFromOperationalIso(serviceDate);
  const applies = (month: string) => !month || serviceDate.startsWith(month + "-");
  const overrideShown = dates.some(d => d.iso === serviceDate)
    || weeks.some(w => applies(w.month) && w.rows.some(r => r.dayKey === serviceKey));
  const replacement = override?.replace(/^Hoy:\s*/, "");
  return (
    <div>
      <Clock />
      <div>
        <strong>Horarios</strong>
        {override && !overrideShown && <p>{override}</p>}
        {weeks.map(({ month, label, rows, notes }) => (
          <div key={month}>
            {label && <p className="dis-hours-month">{label}</p>}
            {rows.length > 0 && (
              <dl className="dis-week-hours" aria-label={"Horario semanal de " + (label || local.name)}>
                {rows.map(row => (
                  <div key={row.dayKey} aria-current={(!month || date.startsWith(month + "-")) && row.dayKey === today ? "date" : undefined}>
                    <dt>{row.label}:</dt>
                    <dd>{replacement && applies(month) && row.dayKey === serviceKey ? replacement : row.hours}</dd>
                  </div>
                ))}
              </dl>
            )}
            {notes.map((note, index) => <p key={index}>{note}</p>)}
          </div>
        ))}
        {dates.length > 0 && (
          <dl className="dis-week-hours dis-calendar-hours" aria-label="Fechas confirmadas">
            {dates.map(entry => (
              <div key={entry.iso} aria-current={entry.iso === date ? "date" : undefined}>
                <dt><time dateTime={entry.iso}>{entry.label}</time></dt>
                <dd>{replacement && entry.iso === serviceDate ? replacement : entry.hours}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
