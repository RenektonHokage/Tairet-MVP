import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import {
  getDayKeyFromOperationalIso,
  datedHoursParts,
  profileOpenNow,
  profileHours,
  getTodayScheduleLabel,
  type LocalInfo,
} from "@/lib/locals";
import { getAsuncionOperationalDayIso } from "@/lib/operationalDay";
import { midnightNote } from "@/lib/venueOpeningHours";
import { specialSchedule } from "@/lib/specialHours";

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
  const { weeks, dates } = profileHours(local, serviceDay);
  const specials = specialSchedule(local, serviceDay);
  const specialNight = specials.some(row => row.day === serviceDay);
  const serviceDate = local.operational_date || serviceDay;
  const isCurrent = serviceDate === date || serviceDate === serviceDay;
  const hasOverride =
    local.is_open_today === false ||
    (local.is_open_today === true && !!local.today_hours?.trim());
  const todayLabel =
    isCurrent && hasOverride && !specialNight ? getTodayScheduleLabel(local) : null;
  const override = todayLabel && local.type === "club" ? datedHoursParts(todayLabel).hours : todayLabel;
  if (!dates.length && !weeks.length && !override && !specials.length) return null;
  // Editorial weeks and their cards follow the same night, even without a known closing time.
  const editorialWeek = local.type === "bar" && local.commercial_mode === "informational" && !local.opening_hours;
  const today = getDayKeyFromOperationalIso(open || editorialWeek ? serviceDay : date);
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
        {specials.length > 0 && (
          <>
            <p className="dis-hours-month">Horarios especiales</p>
            <dl className="dis-week-hours dis-calendar-hours mb-3" aria-label="Horarios especiales">
              {specials.map(shift => (
                <div key={shift.day} aria-current={shift.day === serviceDay ? "date" : undefined}>
                  <dt><time dateTime={shift.date}>{shift.date.slice(8)}/{shift.date.slice(5, 7)}</time></dt>
                  <dd>{shift.label}</dd>
                </div>
              ))}
            </dl>
            {weeks.length > 0 && <p className="dis-hours-month">Horario habitual</p>}
          </>
        )}
        {override && !overrideShown && <p>{override}</p>}
        {weeks.map(({ month, label, rows, notes }) => (
          <div key={month}>
            {label && <p className="dis-hours-month">{label}</p>}
            {rows.length > 0 && (
              <dl className="dis-week-hours" aria-label={"Horario semanal de " + (label || local.name)}>
                {rows.map(row => {
                  const display = replacement && applies(month) && row.dayKey === serviceKey ? replacement : row.hours;
                  const nextDay = local.type === "club" && display.startsWith("00:00") &&
                    local.opening_hours?.days?.[row.dayKey]?.ranges?.some(range =>
                      range.start === "00:00" && range.start_day_offset === 1);
                  return (
                    <div key={row.dayKey} aria-current={!specialNight && (!month || date.startsWith(month + "-")) && row.dayKey === today ? "date" : undefined}>
                      <dt>{row.label}:</dt>
                      <dd>{display}{nextDay && midnightNote(row.dayKey)}</dd>
                    </div>
                  );
                })}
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
                  <dd>{local.type === "club" ? datedHoursParts(hours).hours : hours}</dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </div>
  );
}
