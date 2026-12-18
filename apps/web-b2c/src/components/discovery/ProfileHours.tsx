import { useEffect, useState } from "react";
import {
  buildProfileHoursWeek,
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
const weekday = (iso: string) =>
  (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7;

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

  const {rows, notes} = buildProfileHoursWeek(local);
  const serviceDate = local.operational_date || serviceDay;
  const isCurrent = serviceDate === date || serviceDate === serviceDay;
  const hasOverride =
    local.is_open_today === false ||
    (local.is_open_today === true && !!local.today_hours?.trim());
  const override =
    isCurrent && hasOverride ? getTodayScheduleLabel(local) : null;
  return (<>
      <dl className="dis-week-hours" aria-label={"Horario semanal de " + (local.city || local.name)}>
        {rows.map((row, index) => (
          <div
            key={row.dayKey}
            aria-current={index === weekday(date) ? "date" : undefined}
          >
            <dt>{row.label}:</dt>
            <dd>
              {override && index === weekday(serviceDate)
                ? override.replace(/^Hoy:\s*/, "")
                : row.hours}
            </dd>
          </div>
        ))}
      </dl>
      {notes.map((note, index) => <p key={index}>{note}</p>)}
    </>);
}
