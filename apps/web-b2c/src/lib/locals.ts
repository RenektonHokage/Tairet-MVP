/**
 * Funciones para obtener información de locales desde la API.
 * Usado por B2C para resolver slug → local_id real.
 */

import { API_URL } from "@/constants";
import type { ApiPromotion } from "./types";
import { formatHoursDisplay } from "./hours";
import { getAsuncionOperationalDayIso } from "./operationalDay";
import { applySpecialHours, shiftOpen, specialToday } from "./specialHours";
import { indexedVenue } from "./publicSeo";
import { publicVenueAttributes } from "./search";

function getApiBase(): string {
  return import.meta.env?.VITE_API_URL || API_URL || "http://localhost:4000";
}

// Gallery Types
// hero: imagen principal del perfil (solo bar, NO aparece en cards)
// cover: foto de perfil para cards/listado
export type GalleryKind = "cover" | "hero" | "carousel" | "menu" | "drinks" | "food" | "interior";

export interface LocalGalleryItem {
  id: string;
  url: string;
  path: string; // Storage object path
  kind: GalleryKind;
  order: number;
}

export type CommercialMode = "informational" | "affiliated" | "affiliated_active" | null;

export function allowsCommercialTools(mode: CommercialMode | undefined): boolean {
  // Older API responses describe the original, unclassified population.
  return mode == null || mode === "affiliated_active";
}

export const DEFAULT_CLUB_SCHEDULE = "23:00–05:00 hs";

export interface LocalInfo {
  commercial_mode?: CommercialMode;
  description?: string | null;
  is_published?: boolean;
  id: string; // UUID
  slug: string;
  name: string;
  address: string | null;
  location: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  hours: string[];
  opening_hours: OpeningHoursV1 | null;
  is_open_today?: boolean | null;
  today_hours?: string | null;
  operational_date?: string;
  additional_info: string[];
  phone: string | null;
  whatsapp: string | null;
  ticket_price: number;
  type: "bar" | "club";
  gallery: LocalGalleryItem[];
  attributes?: string[];
  min_age?: number | null;
  // Promotions from DB (may be undefined if backend is old, empty array if no promos)
  promotions?: ApiPromotion[];
}

// Tipo para listado de locales (resumido, con cover)
export interface LocalListItem {
  average_rating?: number;
  is_open_now?: boolean | null;
  promotions?: ApiPromotion[];
  commercial_mode?: CommercialMode;
  is_published?: boolean;
  id: string;
  slug: string;
  name: string;
  type: "bar" | "club";
  location: string | null;
  city: string | null;
  latitude?: number | null;
  longitude?: number | null;
  cover_url: string | null;
  attributes: string[];
  min_age: number | null;
  is_open_today?: boolean | null;
  today_hours?: string | null;
  operational_date?: string;
}

interface TodayScheduleSource {
  is_open_today?: boolean | null;
  today_hours?: string | null;
}

type OpeningHoursDayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

interface OpeningHoursRange {
  start: string;
  end: string;
  start_day_offset?: 1;
}

interface OpeningHoursDay {
  closed: boolean;
  ranges: OpeningHoursRange[];
}

export interface OpeningHoursV1 {
  version: 1;
  timezone: "America/Asuncion";
  days: Record<OpeningHoursDayKey, OpeningHoursDay>;
}

const OPENING_DAY_ORDER: OpeningHoursDayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const OPENING_DAY_LABELS: Record<OpeningHoursDayKey, string> = {
  mon: "Lun",
  tue: "Mar",
  wed: "Mié",
  thu: "Jue",
  fri: "Vie",
  sat: "Sáb",
  sun: "Dom",
};

const OPENING_DAY_INDEX: Record<OpeningHoursDayKey, number> = {
  mon: 0,
  tue: 1,
  wed: 2,
  thu: 3,
  fri: 4,
  sat: 5,
  sun: 6,
};

const STRICT_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function normalizeHHmm(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (STRICT_HHMM_REGEX.test(trimmed)) {
    return trimmed;
  }

  const tolerantMatch = trimmed.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
  if (!tolerantMatch) return null;

  const hour = Number.parseInt(tolerantMatch[1], 10);
  const minute = Number.parseInt(tolerantMatch[2] ?? "0", 10);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatOpeningRange(range: OpeningHoursRange): string | null {
  const start = normalizeHHmm(range.start);
  const end = normalizeHHmm(range.end);
  if (!start || !end || start === end) return null;

  return `${start}–${end} hs`;
}

function normalizeLegacyHoursLines(rawHours: unknown): string[] {
  if (!Array.isArray(rawHours)) return [];

  return rawHours
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .map((item) => formatHoursDisplay(item) ?? item);
}

function normalizeDayText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function getDayKeyFromOperationalIso(isoDate: string): OpeningHoursDayKey | null {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (utcDate.toISOString().slice(0, 10) !== isoDate) return null;
  const dayMap: OpeningHoursDayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return dayMap[utcDate.getUTCDay()] ?? null;
}

function mapLegacyTokenToDay(token: string): OpeningHoursDayKey | null {
  const normalizedToken = normalizeDayText(token);
  if (normalizedToken.startsWith("lun")) return "mon";
  if (normalizedToken.startsWith("mar")) return "tue";
  if (normalizedToken.startsWith("mie")) return "wed";
  if (normalizedToken.startsWith("jue")) return "thu";
  if (normalizedToken.startsWith("vie")) return "fri";
  if (normalizedToken.startsWith("sab")) return "sat";
  if (normalizedToken.startsWith("dom")) return "sun";
  return null;
}

function isDayInRange(target: OpeningHoursDayKey, start: OpeningHoursDayKey, end: OpeningHoursDayKey): boolean {
  const targetIndex = OPENING_DAY_INDEX[target];
  const startIndex = OPENING_DAY_INDEX[start];
  const endIndex = OPENING_DAY_INDEX[end];

  if (startIndex <= endIndex) {
    return targetIndex >= startIndex && targetIndex <= endIndex;
  }

  return targetIndex >= startIndex || targetIndex <= endIndex;
}

const legacyDay = "(?:lunes|lun|martes|mar|mi[eé]rcoles|mi[eé]|jueves|jue|viernes|vie|s[aá]bados?|s[aá]b|domingos?|dom)\\.?";
const legacyRange = legacyDay + "(?:\\s*(?:[-–—]|\\ba(?:l)?\\b)\\s*" + legacyDay + ")?";
const legacyPrefix = legacyRange + "(?:\\s*(?:,|/|\\by\\b)\\s*" + legacyRange + ")*";
const legacyPrefixOnly = new RegExp("^(?:" + legacyPrefix + ")$", "i");
const legacySchedule = new RegExp("^(" + legacyPrefix + ")(?:\\s*:\\s*|\\s+)(.+)$", "i");

function lineMatchesOperationalDay(prefix: string, operationalDay: OpeningHoursDayKey): boolean {
  if (!legacyPrefixOnly.test(prefix.trim())) return false;
  return prefix.trim().split(/\s*(?:,|\/|\by\b)\s*/i).some(group => {
    const [start, end] = group.split(/\s*(?:[-–—]|\ba(?:l)?\b)\s*/i).map(mapLegacyTokenToDay);
    return start != null && (end ? isDayInRange(operationalDay, start, end) : operationalDay === start);
  });
}

function formatLegacyTodayBody(body: string): string | null {
  const trimmedBody = body.trim();
  if (!trimmedBody) return null;

  if (/cerrad[oa]s?/i.test(trimmedBody)) {
    return "Hoy: Cerrado";
  }

  const normalizedSegments = trimmedBody
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0)
    .map((segment) => formatHoursDisplay(segment) ?? segment);

  if (normalizedSegments.length === 0) {
    return null;
  }

  return `Hoy: ${normalizedSegments.join(" / ")}`;
}

function getLegacyTodayScheduleLabel(
  legacyHours: unknown,
  operationalDay: OpeningHoursDayKey | null,
): string | null {
  if (!operationalDay) return null;

  const legacyLines = normalizeLegacyHoursLines(legacyHours);
  if (legacyLines.length === 0) return null;

  for (const line of legacyLines) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex <= 0) continue;

    const prefix = line.slice(0, separatorIndex).trim();
    if (!lineMatchesOperationalDay(prefix, operationalDay)) continue;

    const formattedBody = formatLegacyTodayBody(line.slice(separatorIndex + 1));
    if (formattedBody) {
      return formattedBody;
    }
  }

  const explicitToday = legacyLines.find((line) => /^hoy\s*:/i.test(line));
  if (explicitToday) {
    const formattedExplicit = formatLegacyTodayBody(explicitToday.replace(/^hoy\s*:/i, ""));
    if (formattedExplicit) return formattedExplicit;
  }

  return null;
}

function isOpeningHoursV1(input: unknown): input is OpeningHoursV1 {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const source = input as Record<string, unknown>;
  if (source.version !== 1 || source.timezone !== "America/Asuncion") return false;
  if (!source.days || typeof source.days !== "object" || Array.isArray(source.days)) return false;

  const days = source.days as Record<string, unknown>;
  return OPENING_DAY_ORDER.every((dayKey) => {
    const dayConfig = days[dayKey];
    if (!dayConfig || typeof dayConfig !== "object" || Array.isArray(dayConfig)) return false;
    const dayRecord = dayConfig as Record<string, unknown>;
    return typeof dayRecord.closed === "boolean" && Array.isArray(dayRecord.ranges);
  });
}

export function buildOpeningHoursWeekRows(openingHours: unknown) {
  if (!isOpeningHoursV1(openingHours)) return [];

  return OPENING_DAY_ORDER.map((dayKey) => {
    const dayConfig = openingHours.days[dayKey];
    const formattedRanges = dayConfig.closed ? [] : dayConfig.ranges
      .map((range) => formatOpeningRange(range))
      .filter((range): range is string => Boolean(range));

    return {dayKey, label: OPENING_DAY_LABELS[dayKey], hours: formattedRanges.join(" / ") || "Cerrado"};
  });
}

type ProfileSchedule = Pick<LocalInfo, "type" | "opening_hours" | "hours"> & Partial<Pick<LocalInfo, "commercial_mode">>;

export function buildProfileHoursWeek(local: ProfileSchedule) {
  const structured = buildOpeningHoursWeekRows(local.opening_hours);
  if (structured.length) return { rows: structured, notes: [] as string[] };
  const notes: string[] = [];
  const daily = new Map<OpeningHoursDayKey, string[]>();
  for (const raw of Array.isArray(local.hours) ? local.hours : []) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const line = raw.trim();
    const match = legacySchedule.exec(line);
    if (!match || /^(?:y|al?|[-,])\s/i.test(match[2])) { notes.push(line); continue; }
    for (const key of OPENING_DAY_ORDER) {
      if (lineMatchesOperationalDay(match[1], key)) daily.set(key, [...(daily.get(key) ?? []), match[2]]);
    }
  }
  const fallback = local.type === "club" && local.commercial_mode !== "informational" && !daily.size && !notes.length ? DEFAULT_CLUB_SCHEDULE : "Sin informar";
  const rows = OPENING_DAY_ORDER.filter(key =>
    local.commercial_mode !== "informational" || daily.has(key)
  ).map(dayKey => ({
    dayKey, label: OPENING_DAY_LABELS[dayKey], hours: daily.get(dayKey)?.join(" / ") ?? fallback,
  }));
  return {rows, notes};
}

// Editorial hours can describe only some weekdays, separate months or individual dates.
// Never turn those into a perpetual opening_hours schedule for reservations.
const months = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(" ");
const monthLine = new RegExp("^(" + months.join("|") + ") (\\d{4}) · (.+)$", "i");
const dateLine = /^(\d{2})\/(\d{2})\/(\d{4}): (.+)$/;

export function profileHours(local: ProfileSchedule, serviceDay?: string) {
  const groups = new Map<string, string[]>();
  const dates: { iso: string; label: string; hours: string }[] = [];
  const weekly = isOpeningHoursV1(local.opening_hours);
  if (!weekly && local.commercial_mode === "informational") {
    for (const raw of Array.isArray(local.hours) ? local.hours : []) {
      if (typeof raw !== "string") continue;
      const line = raw.trim();
      if (!line) continue;
      const date = dateLine.exec(line);
      if (date) {
        const [, day, month, year, hours] = date;
        const iso = [year, month, day].join("-");
        const key = getDayKeyFromOperationalIso(iso);
        if (key) {
          dates.push({ iso, label: OPENING_DAY_LABELS[key] + " " + day + "/" + month, hours });
        }
        continue;
      }
      const period = monthLine.exec(line);
      const month = period ? period[2] + "-" + String(months.indexOf(period[1].toLowerCase()) + 1).padStart(2, "0") : "";
      // The public profile shows one service week. The SEO generator keeps all
      // periods for validation and never describes a seasonal week as permanent.
      if (month && serviceDay && serviceDay.slice(0, 7) !== month) continue;
      const group = serviceDay ? "" : month;
      groups.set(group, [...(groups.get(group) ?? []), period?.[3] ?? line]);
    }
  } else {
    groups.set("", local.hours);
  }
  const weeks = Array.from(groups, ([month, hours]) => ({
    month,
    label: month ? new Intl.DateTimeFormat("es-PY", { month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(month + "-01T12:00:00Z")) : "",
    ...buildProfileHoursWeek({ ...local, hours }),
  }));
  return { weeks, dates };
}

// Dated ticket links keep their complete editorial label. Only the schedule
// surfaces separate the time from the copy that follows the first middle dot.
export function datedHoursParts(text: string) {
  const [hours, ...rest] = text.split(" · ");
  return { hours, announcement: rest.join(" · ") };
}

type CatalogIdentity = Pick<LocalListItem, "id" | "slug" | "name" | "type" | "city" | "commercial_mode">;

// The night remains on the card until the service-day rollover in Paraguay.
// A published date is not evidence that the club is open right now.
export function catalogClubDate(
  venue: CatalogIdentity,
  local: ProfileSchedule & CatalogIdentity & TodayScheduleSource,
  now = new Date(),
): string | null {
  if (venue.type !== "club" || venue.commercial_mode !== "informational" ||
      local.type !== venue.type || local.commercial_mode !== venue.commercial_mode ||
      local.id !== venue.id || local.slug !== venue.slug || local.name !== venue.name || local.city !== venue.city ||
      local.opening_hours || local.is_open_today != null || local.today_hours) return null;
  const day = getAsuncionOperationalDayIso(now);
  const next = profileHours(local).dates
    .filter(date => date.iso >= day)
    .sort((a, b) => a.iso.localeCompare(b.iso))[0];
  return next ? next.label + " · " + datedHoursParts(next.hours).hours : null;
}

export function editorialHoursToday(local: ProfileSchedule, now = new Date(), day = getAsuncionOperationalDayIso(now)): string | null {
  return calendarHours(profileHours(local), day);
}

export function calendarHours({ weeks, dates }: ReturnType<typeof profileHours>, day: string) {
  const week = weeks.find(w => w.month === day.slice(0, 7)) ?? weeks.find(w => !w.month);
  const key = getDayKeyFromOperationalIso(day);
  const date = dates.find(d => d.iso === day);
  return date ? datedHoursParts(date.hours).hours : week?.rows.find(r => r.dayKey === key)?.hours ?? null;
}

// Never reuse a previous tenant's hours or override a managed venue's live status.
export function publishedCalendar(local: CatalogIdentity) {
  if (local.commercial_mode !== "informational") return;
  return indexedVenue("/" + local.type + "/" + local.slug, local.id, local.name, local.city?.trim() ?? "");
}

export function editorialShift(label: string | null | undefined, now: Date, day: string) {
  if (!label) return;
  if (label === "Cerrado" || label === "Solo eventos privados") {
    return { today_hours: label, operational_date: day, is_open_today: false, is_open_now: false };
  }
  // Multiple services may be separated by a break. An end time is required
  // to say "open now", even after an announced start.
  let open: boolean | null = false;
  for (const part of label.split(/\s*\/\s*/)) {
    const range = /^(?:Desde las )?(\d\d:\d\d)(?:[–-](\d\d:\d\d))?(?: hs)?$/.exec(part);
    if (!range || !STRICT_HHMM_REGEX.test(range[1]) ||
      (range[2] && !STRICT_HHMM_REGEX.test(range[2])) || range[1] === range[2]) return;
    const active = shiftOpen(now, day, range[1], range[2]);
    if (active) open = true;
    else if (active == null && !open) open = null;
  }
  return { today_hours: label, operational_date: day, is_open_today: true, is_open_now: open };
}

export function catalogHours(local: LocalListItem, now: Date, day = getAsuncionOperationalDayIso(now)) {
  const special = applySpecialHours(local, now, day);
  if (special !== local || local.is_open_today != null || local.today_hours) return special;
  const calendar = publishedCalendar(local);
  if (!calendar) return local;
  const label = calendar.dates.find(date => date.iso === day)?.hours ??
    (calendar.editorialHours && editorialHoursToday({ ...local, opening_hours: null, hours: calendar.editorialHours }, now, day));
  const shift = editorialShift(label, now, day);
  return shift ? { ...local, ...shift, is_open_now: local.is_open_now ?? shift.is_open_now } : local;
}

export function buildOpeningHoursWeekLines(openingHours: unknown): string[] {
  return buildOpeningHoursWeekRows(openingHours).map(row => `${row.label}: ${row.hours}`);
}

export function buildDetailHoursLines(openingHours: unknown, legacyHours: unknown): string[] {
  const openingHoursLines = buildOpeningHoursWeekLines(openingHours);
  if (openingHoursLines.length > 0) return openingHoursLines;
  return normalizeLegacyHoursLines(legacyHours);
}

function getOpeningDayKeyFromDate(date: Date): OpeningHoursDayKey | null {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return null;
  }

  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  const utcDate = new Date(Date.UTC(year, month, day));
  const dayMap: OpeningHoursDayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return dayMap[utcDate.getUTCDay()] ?? null;
}

export function isOpenOnWeekdayFromOpeningHours(openingHours: unknown, date: Date): boolean | null {
  if (!isOpeningHoursV1(openingHours)) return null;

  const dayKey = getOpeningDayKeyFromDate(date);
  if (!dayKey) return null;

  const dayConfig = openingHours.days[dayKey];
  if (!dayConfig) return null;

  if (dayConfig.closed || !Array.isArray(dayConfig.ranges) || dayConfig.ranges.length === 0) {
    return false;
  }

  const hasValidRange = dayConfig.ranges.some((range) => {
    const start = normalizeHHmm(range.start);
    const end = normalizeHHmm(range.end);
    return Boolean(start && end && start !== end);
  });

  return hasValidRange;
}

function hhmmToMinutes(value: string): number {
  const [hour, minute] = value.split(":").map((part) => Number.parseInt(part, 10));
  return hour * 60 + minute;
}

function minutesToHHmm(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function getAsuncionNowParts(now: Date): { iso: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Asuncion",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const hour = Number.parseInt(parts.find((part) => part.type === "hour")?.value ?? "0", 10);
  const minute = Number.parseInt(parts.find((part) => part.type === "minute")?.value ?? "0", 10);

  return {
    iso: `${year}-${month}-${day}`,
    minutes: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
  };
}

type PublicVenue = Pick<LocalInfo, "slug" | "type" | "city" | "commercial_mode">;

// Being scheduled for this service day does not mean the doors are open yet.
export function venueStatusLabel(local: PublicVenue & { is_open_now?: boolean | null }) {
  if (local.commercial_mode !== "informational" || local.is_open_now == null) return null;
  return local.is_open_now ? "Abierto" : "Cerrado";
}

// The detail endpoint returns the week instead of is_open_now.
// Local service days start at 06:00. The end time is exclusive.
export function profileOpenNow(
  local: PublicVenue & Pick<LocalInfo, "opening_hours" | "operational_date" | "is_open_today"> & Partial<Pick<LocalInfo, "id" | "hours">>,
  now: Date,
  serviceDay = getAsuncionOperationalDayIso(now),
) {
  const special = specialToday(local, now, serviceDay);
  if (special) return special.open;
  if (local.commercial_mode !== "informational") return null;
  if (!isOpeningHoursV1(local.opening_hours)) {
    if (local.is_open_today === false && (!local.operational_date || local.operational_date === serviceDay)) return false;
    if (!local.hours?.length) return null;
    const label = editorialHoursToday({ ...local, hours: local.hours }, now, serviceDay);
    return editorialShift(label, now, serviceDay)?.is_open_now ?? null;
  }
  const key = getDayKeyFromOperationalIso(serviceDay);
  if (!key) return null;
  const day = local.opening_hours.days[key];
  if (day.closed || ((!local.operational_date || local.operational_date === serviceDay) && local.is_open_today === false)) return false;
  const { iso, minutes } = getAsuncionNowParts(now);
  return day.ranges.some(({ start, end, start_day_offset }) => {
    // Space announces Friday night, but its doors open Saturday at 00:00.
    const midnight = local.type === "club" && start_day_offset === 1 && start === "00:00";
    const from = midnight ? 1440 : hhmmToMinutes(start), until = hhmmToMinutes(end);
    if (iso !== serviceDay) return until < from && minutes < until;
    return minutes >= from && (until < from || minutes < until);
  });
}

function getDateIsoKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function isPastCalendarDateInAsuncion(date: Date, now: Date = new Date()): boolean {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return false;
  }

  const selectedDateIso = getDateIsoKey(date);
  const todayIso = getAsuncionNowParts(now).iso;
  return selectedDateIso < todayIso;
}

export function isTimeAllowedOnDateFromOpeningHours(
  openingHours: unknown,
  date: Date,
  timeValue: string,
): boolean | null {
  if (!isOpeningHoursV1(openingHours)) return null;

  const dayKey = getOpeningDayKeyFromDate(date);
  if (!dayKey) return null;

  const normalizedTime = normalizeHHmm(timeValue);
  if (!normalizedTime) return null;

  const dayConfig = openingHours.days[dayKey];
  if (!dayConfig) return null;

  if (dayConfig.closed || !Array.isArray(dayConfig.ranges) || dayConfig.ranges.length === 0) {
    return false;
  }

  const selectedMinutes = hhmmToMinutes(normalizedTime);
  let hasValidRange = false;

  for (const range of dayConfig.ranges) {
    const start = normalizeHHmm(range.start);
    const end = normalizeHHmm(range.end);
    if (!start || !end || start === end) continue;

    hasValidRange = true;
    const startMinutes = hhmmToMinutes(start);
    const endMinutes = hhmmToMinutes(end);

    if (startMinutes < endMinutes) {
      if (selectedMinutes >= startMinutes && selectedMinutes <= endMinutes) {
        return true;
      }
      continue;
    }

    // Overnight (end < start): valid from start..23:59 OR 00:00..end.
    if (selectedMinutes >= startMinutes || selectedMinutes <= endMinutes) {
      return true;
    }
  }

  if (!hasValidRange) {
    return false;
  }

  return false;
}

interface ReservationSlotsOptions {
  now?: Date;
  stepMinutes?: number;
}

export function getReservationTimeSlotsForDate(
  openingHours: unknown,
  date: Date,
  options: ReservationSlotsOptions = {},
): string[] | null {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return [];
  }

  if (!isOpeningHoursV1(openingHours)) {
    return null;
  }

  const requestedStep = options.stepMinutes;
  const stepMinutes =
    typeof requestedStep === "number" && Number.isFinite(requestedStep) && requestedStep > 0
      ? Math.floor(requestedStep)
      : 30;

  const allDaySlots: string[] = [];
  for (let minute = 0; minute < 24 * 60; minute += stepMinutes) {
    allDaySlots.push(minutesToHHmm(minute));
  }

  let slots = allDaySlots.filter((slot) => isTimeAllowedOnDateFromOpeningHours(openingHours, date, slot) === true);
  if (slots.length === 0) {
    return [];
  }

  const nowParts = getAsuncionNowParts(options.now ?? new Date());
  if (getDateIsoKey(date) === nowParts.iso) {
    const minFutureMinute = Math.ceil(nowParts.minutes / stepMinutes) * stepMinutes;
    slots = slots.filter((slot) => hhmmToMinutes(slot) >= minFutureMinute);
  }

  return slots;
}

export function getDetailTodayScheduleLabel(
  openingHours: unknown,
  legacyHours: unknown,
  now: Date = new Date(),
): string {
  const operationalIso = getAsuncionOperationalDayIso(now);
  const operationalDay = getDayKeyFromOperationalIso(operationalIso);

  if (isOpeningHoursV1(openingHours) && operationalDay) {
    const dayConfig = openingHours.days[operationalDay];
    if (dayConfig.closed || !Array.isArray(dayConfig.ranges) || dayConfig.ranges.length === 0) {
      return "Hoy: Cerrado";
    }

    const ranges = dayConfig.ranges
      .map((range) => formatOpeningRange(range))
      .filter((range): range is string => Boolean(range));

    if (ranges.length > 0) {
      return `Hoy: ${ranges.join(" / ")}`;
    }
    return "Hoy: Cerrado";
  }

  return getLegacyTodayScheduleLabel(legacyHours, operationalDay) ?? "Horario no disponible";
}

export function getDetailTodayScheduleLabelApiFirst(
  source: {
    is_open_today?: boolean | null;
    today_hours?: string | null;
    opening_hours?: unknown;
    hours?: unknown;
  },
  now: Date = new Date(),
): string {
  const apiTodayLabel = getTodayScheduleLabel(source);
  if (apiTodayLabel) {
    return apiTodayLabel;
  }

  return getDetailTodayScheduleLabel(source.opening_hours, source.hours, now);
}

export function getPrimaryHoursLine(hours: string[]): string {
  if (!Array.isArray(hours) || hours.length === 0) {
    return "Horario no disponible";
  }

  const firstOpenLine = hours.find((line) => !/cerrad[oa]s?/i.test(line));
  return firstOpenLine ?? hours[0] ?? "Horario no disponible";
}

/**
 * Obtiene lista de locales con información básica.
 * Útil para mostrar cards en listados.
 * 
 * @param type Filtrar por tipo (bar/club), opcional
 * @param limit Máximo de resultados (default 50)
 * @returns Lista de locales con cover_url
 */
export async function getLocalsList(
  type?: "bar" | "club",
  limit: number = 50,
  offset: number = 0,
  options: { discovery?: boolean; signal?: AbortSignal } = {},
): Promise<LocalListItem[]> {
  try {
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (options.discovery) params.set("discovery", "1");
    params.set("limit", String(limit));
    if (offset > 0) params.set("offset", String(offset));

    const response = await fetch(
      `${getApiBase()}/public/locals?${params.toString()}`,
      {
        method: "GET", signal: options.signal,
      }
    );

    if (!response.ok) {
      throw new Error(`Error al listar locales: ${response.status}`);
    }

    const venues: LocalListItem[] = await response.json();
    const now = new Date();
    const day = getAsuncionOperationalDayIso(now);
    return venues.map(venue => catalogHours({
      ...venue, attributes: publicVenueAttributes(venue.attributes ?? []),
    }, now, day));
  } catch (error) {
    if (error instanceof TypeError && error.message.includes("fetch")) {
      throw new Error("Error de conexión con la API");
    }
    throw error;
  }
}

export function getTodayScheduleLabel(local: TodayScheduleSource): string | null {
  const hasIsOpenToday = Object.prototype.hasOwnProperty.call(local, "is_open_today");
  const hasTodayHours = Object.prototype.hasOwnProperty.call(local, "today_hours");

  // Old backend payloads may not expose the new fields yet.
  if (!hasIsOpenToday && !hasTodayHours) {
    return null;
  }

  if (local.is_open_today === false) {
    return "Hoy: Cerrado";
  }

  const todayHours = typeof local.today_hours === "string" ? local.today_hours.trim() : "";
  if (local.is_open_today === true && todayHours.length > 0) {
    return `Hoy: ${todayHours}`;
  }

  return "Horario no disponible";
}

export function buildTodayScheduleBySlug(locals: LocalListItem[]): Map<string, string> {
  const scheduleMap = new Map<string, string>();

  locals.forEach((local) => {
    const scheduleLabel = getTodayScheduleLabel(local);
    if (!scheduleLabel) return;

    if (local.slug) {
      scheduleMap.set(local.slug, scheduleLabel);
    }
  });

  return scheduleMap;
}

/**
 * Obtiene un local por su slug desde la API pública.
 * 
 * @param slug Slug del local (ej: "mckharthys-bar", "morgan")
 * @returns Información del local o null si no existe
 * @throws Error si la petición falla (excepto 404)
 */
export async function getLocalBySlug(slug: string, signal?: AbortSignal): Promise<LocalInfo | null> {
  if (!slug || !slug.trim()) {
    throw new Error("Slug requerido");
  }

  try {
    const response = await fetch(`${getApiBase()}/public/locals/by-slug/${encodeURIComponent(slug.trim())}`, {
      method: "GET", signal,
    });

    if (response.status === 404) {
      // Local no encontrado
      return null;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(errorData?.message || `Error al obtener local: ${response.status}`);
    }

    const data = await response.json();
    if (data?.attributes) data.attributes = publicVenueAttributes(data.attributes);
    return data as LocalInfo;
  } catch (error) {
    // Si es un error de red, relanzarlo
    if (error instanceof TypeError && error.message.includes("fetch")) {
      throw new Error("Error de conexión con la API");
    }
    throw error;
  }
}

// ============================================================
// Catalog Types (Entradas y Mesas - solo clubs)
// ============================================================

export interface CatalogTicket {
  id: string;
  is_free_pass: boolean;
  name: string;
  price: number;
  description: string | null;
}

export interface FreePassAvailability {
  is_active: boolean;
  remaining: number | null;
  valid_from: string;
  valid_to: string;
}

export async function getFreePassAvailability(localId: string, date: string, signal?: AbortSignal): Promise<FreePassAvailability> {
  const url = `${getApiBase()}/public/locals/${encodeURIComponent(localId)}/free-pass?intended_date=${encodeURIComponent(date)}`;
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("No se pudo consultar la disponibilidad para esta noche.");
  return response.json();
}

export interface CatalogTable {
  id: string;
  name: string;
  price: number | null;
  capacity: number | null;
  includes: string | null;
}

export interface ClubCatalog {
  local_id: string;
  tickets: CatalogTicket[];
  tables: CatalogTable[];
}

export interface AccessCatalogTicket {
  access_ticket_type_id: string;
  name: string;
  description: string | null;
  price_gs: number;
  currency: "PYG";
  payment_kind: "paid";
  entries_per_unit: number;
}

export interface ClubAccessCatalog {
  local_id: string;
  tickets: AccessCatalogTicket[];
}

/**
 * Obtiene el catálogo de entradas y mesas de un club por su slug.
 * Solo funciona para locales tipo "club".
 * 
 * @param slug Slug del club
 * @returns Catálogo con tickets y tables, o null si no hay catálogo o no es club
 */
export async function getClubCatalog(slug: string): Promise<ClubCatalog | null> {
  if (!slug || !slug.trim()) {
    return null;
  }

  try {
    const response = await fetch(
      `${getApiBase()}/public/locals/by-slug/${encodeURIComponent(slug.trim())}/catalog`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (response.status === 404 || response.status === 400) {
      // Local no encontrado o no es club
      return null;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(errorData?.message || `Error al obtener catálogo: ${response.status}`);
    }

    return response.json();
  } catch (error) {
    // Si es un error de red, loguear y retornar null (fallback a mocks)
    if (error instanceof TypeError && error.message.includes("fetch")) {
      console.warn("Error de conexión al obtener catálogo, usando fallback");
      return null;
    }
    console.error("Error al obtener catálogo:", error);
    return null;
  }
}

/**
 * Obtiene el catálogo público Access Core para entradas pagas Bancard.
 * No usa ticket_types legacy.
 */
export async function getClubAccessCatalog(slug: string): Promise<ClubAccessCatalog | null> {
  if (!slug || !slug.trim()) {
    return null;
  }

  try {
    const response = await fetch(
      `${getApiBase()}/public/locals/by-slug/${encodeURIComponent(slug.trim())}/access-catalog`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (response.status === 404 || response.status === 400) {
      return null;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(errorData?.message || `Error al obtener entradas pagas: ${response.status}`);
    }

    return response.json();
  } catch (error) {
    if (error instanceof TypeError && error.message.includes("fetch")) {
      console.warn("Error de conexión al obtener catálogo de entradas pagas");
      return null;
    }
    console.error("Error al obtener catálogo de entradas pagas:", error);
    return null;
  }
}
