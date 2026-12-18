import { useEffect, useState } from "react";
import { ArrowUpRight, Clock } from "lucide-react";
import { clubTicketLinks } from "@/components/club-profile/clubTicketLinks";
import {
  getDayKeyFromOperationalIso,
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

export default function ProfileHours({ local }: { local: LocalInfo }) {
  const [{ date, serviceDay, open }, setDates] = useState(() => localDates(local));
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
  const tickets = clubTicketLinks(local);
  const ticketFor = (iso: string) =>
    iso < serviceDay || (isCurrent && iso === serviceDate && local.is_open_today === false)
      ? undefined
      : tickets?.get(iso);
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
                    <dd>{replacement && applies(month) && row.dayKey === serviceKey ? replacement : row.hours}</dd>
                  </div>
                ))}
              </dl>
            )}
            {notes.map((note, index) => <p key={index}>{note}</p>)}
          </div>
        ))}
        {tickets && dates.some(entry => ticketFor(entry.iso)) && <p>Entradas por fecha en All Ingressos</p>}
        {dates.length > 0 && (
          <dl className="dis-week-hours dis-calendar-hours" aria-label="Fechas confirmadas">
            {dates.map(entry => {
              const hours = replacement && entry.iso === serviceDate ? replacement : entry.hours;
              const url = ticketFor(entry.iso);
              return (
                <div key={entry.iso} aria-current={entry.iso === date ? "date" : undefined}>
                  <dt><time dateTime={entry.iso}>{entry.label}</time></dt>
                  <dd>
                    {url ? (
                      <a className="dis-contact-number" href={url} target="_blank" rel="noopener noreferrer"
                        aria-label={`Entradas en All Ingressos · ${entry.label} · ${hours}`}>
                        {hours} <ArrowUpRight className="inline !size-3.5" aria-hidden="true" />
                      </a>
                    ) : hours}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </div>
  );
}
