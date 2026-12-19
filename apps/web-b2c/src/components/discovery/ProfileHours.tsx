import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import {
  getDayKeyFromOperationalIso,
  displayBarHours,
  profileOpenNow,
  profileHours,
  getTodayScheduleLabel,
  type LocalInfo,
} from "@/lib/locals";
import { getAsuncionOperationalDayIso } from "@/lib/operationalDay";

function localDates(local: LocalInfo) {
  const now = new Date();
  const serviceDay = getAsuncionOperationalDayIso(now);
  return {
    date: getAsuncionOperationalDayIso(now, 0),
    serviceDay,
    open: profileOpenNow(local, now, serviceDay),
  };
}

export function useProfileDay(local: LocalInfo) {
  const [current, setDates] = useState(() => localDates(local));
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const next = localDates(local);
      setDates((old) =>
        old.date === next.date && old.serviceDay === next.serviceDay && old.open === next.open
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
  }, [local]);
  return current;
}

export default function ProfileHours({ local }: { local: LocalInfo }) {
  const { date, serviceDay, open } = useProfileDay(local);
  const { weeks, dates } = profileHours(local);
  const serviceDate = local.operational_date || serviceDay;
  const isCurrent = serviceDate === date || serviceDate === serviceDay;
  const hasOverride =
    local.is_open_today === false ||
    (local.is_open_today === true && !!local.today_hours?.trim());
  const override =
    isCurrent && hasOverride ? getTodayScheduleLabel(local) : null;
  if (!dates.length && !weeks.length && !override) return null;
  const today = getDayKeyFromOperationalIso(open ? serviceDay : date);
  const serviceKey = getDayKeyFromOperationalIso(serviceDate);
  const applies = (month: string) => !month || serviceDate.startsWith(month + "-");
  const overrideShown = dates.some(d => d.iso === serviceDate)
    || weeks.some(w => applies(w.month) && w.rows.some(r => r.dayKey === serviceKey));
  const replacement = override?.replace(/^Hoy:\s*/, "");
  return (
    <div>
      <Clock />
      <div>
        <strong>Horarios{open != null && (open ? " · Abierto" : " · Cerrado")}</strong>
        {override && !overrideShown && <p>{override}</p>}
        {weeks.map(({ month, label, rows, notes }) => (
          <div key={month}>
            {label && <p className="dis-hours-month">{label}</p>}
            {rows.length > 0 && (
              <dl className="dis-week-hours" aria-label={"Horario semanal de " + (label || local.name)}>
                {rows.map(row => (
                  <div key={row.dayKey} aria-current={(!month || date.startsWith(month + "-")) && row.dayKey === today ? "date" : undefined}>
                    <dt>{row.label}:</dt>
                    <dd>{displayBarHours(local, replacement && applies(month) && row.dayKey === serviceKey ? replacement : row.hours)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {notes.map((note, index) => <p key={index}>{note}</p>)}
          </div>
        ))}
        {dates.length > 0 && (
          <dl className="dis-week-hours dis-calendar-hours" aria-label="Fechas confirmadas">
            {dates.map(entry => {
              const hours = replacement && entry.iso === serviceDate ? replacement : entry.hours;
              return (
                <div key={entry.iso} aria-current={entry.iso === date ? "date" : undefined}>
                  <dt><time dateTime={entry.iso}>{entry.label}</time></dt>
                  <dd>{hours}</dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </div>
  );
}
