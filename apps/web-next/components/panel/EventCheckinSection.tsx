"use client";

import { searchEventEntriesForCheckin, type CanonicalEventEntryItem as EventEntryListItem } from "@/lib/eventsCanonicalCheckin";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  entrySearchError, entrySearchLabels, getOperationalCheckinCount,
  type EntrySearchKind,
} from "@/lib/eventsPanelOperationalEntries";

import {
  checkInEventEntryByToken,
  checkInEventEntryManually,
  getEventCheckinStatusLabel,
  getEventCheckinStatusVariant,
  parseEventCheckinToken,
  type EventCheckinResponse,
} from "@/lib/eventsCanonicalCheckin";
import {
  getEventEntryCheckinStatusBadgeVariant,
  getEventEntryCheckinStatusLabel,
  getEventEntryStatusBadgeVariant,
  getEventEntryStatusLabel,
} from "@/lib/eventEntries";
import { EventCheckinScanner } from "./EventCheckinScanner";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  cn,
  panelUi,
} from "./ui";

interface EventCheckinSectionProps {
  eventId: string;
  className?: string;
}



type ResultTone = "success" | "warn" | "danger" | "neutral";

function formatDateTime(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat("es-PY", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatAttendeeName(result: EventCheckinResponse): string | null {
  return result.holderDisplayName ?? null;
}

function normalizeDisplayValue(value: string | null | undefined): string | null {
  const normalizedValue = value?.trim() ?? "";
  return normalizedValue || null;
}

function getResultTone(result: EventCheckinResponse): ResultTone {
  if (!result.ok || !result.status) {
    return "danger";
  }

  return getEventCheckinStatusVariant(result.status);
}

function getResultDescription(status: EventCheckinResponse["status"]): string {
  switch (status) {
    case "valid":
      return "La entrada quedó marcada como usada.";
    case "already_used":
      return "Esta entrada ya fue utilizada anteriormente.";
    case "invalid":
      return "No se encontró una entrada válida para este QR.";
    case "outside_window":
      return "Esta entrada pertenece al evento, pero no puede validarse en este momento.";
    case "voided":
      return "Esta entrada fue anulada y no puede validarse.";
    case "not_valid_status":
      return "La entrada no está en un estado válido para check-in.";
    case "event_not_operable":
      return "El evento no está habilitado para validar entradas.";
    default:
      return "No pudimos confirmar el resultado. Reintentá el mismo QR.";
  }
}

function getToneClasses(tone: ResultTone): string {
  switch (tone) {
    case "success":
      return "border-green-200 bg-green-50";
    case "warn":
      return "border-amber-200 bg-amber-50";
    case "danger":
      return "border-rose-200 bg-rose-50";
    default:
      return "border-neutral-200 bg-neutral-50";
  }
}

function getToneTitleClass(tone: ResultTone): string {
  switch (tone) {
    case "success":
      return "text-green-800";
    case "warn":
      return "text-amber-900";
    case "danger":
      return "text-rose-800";
    default:
      return "text-neutral-900";
  }
}

function ResultField({ label, value }: { label: string; value: string | null }) {
  if (!value) {
    return null;
  }

  return (
    <div>
      <dt className={panelUi.labelText}>{label}</dt>
      <dd className="mt-1 text-sm font-medium text-neutral-950">{value}</dd>
    </div>
  );
}

function formatEntryAttendeeName(item: EventEntryListItem): string {
  return item.holderDisplayName;
}

function isEntryUsable(item: EventEntryListItem): boolean {
  return item.entry.status === "issued" && item.entry.checkin_status === "unused";
}

function getEntryUnavailableReason(item: EventEntryListItem): string | null {
  if (item.entry.status === "voided") {
    return "Esta entrada está anulada.";
  }

  if (item.entry.checkin_status === "used") {
    return "Esta entrada ya fue utilizada.";
  }

  if (item.entry.status !== "issued") {
    return "Esta entrada no está en un estado válido para check-in.";
  }

  return null;
}

function EventCheckinResultCard({ result }: { result: EventCheckinResponse }) {
  const status = result.status;
  const tone = getResultTone(result);
  const title = status ? getEventCheckinStatusLabel(status) : "No se pudo validar la entrada";
  const attendeeName = formatAttendeeName(result);
  const ticketName = normalizeDisplayValue(result.entry?.ticket_name);
  const checkinStatus = normalizeDisplayValue(result.entry?.checkin_status);
  const usedAt = formatDateTime(result.entry?.used_at);
  const eventTitle = normalizeDisplayValue(result.event?.title);
  const eventStatus = normalizeDisplayValue(result.event?.status);

  return (
    <Card className={cn("border", getToneClasses(tone))}>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className={getToneTitleClass(tone)}>{title}</CardTitle>
            <CardDescription>{getResultDescription(status)}</CardDescription>
          </div>
          {status ? (
            <Badge variant={getEventCheckinStatusVariant(status)}>
              {getEventCheckinStatusLabel(status)}
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {result.entry || result.attendee || result.event ? (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ResultField label="Ticket" value={ticketName} />
            <ResultField label="Asistente" value={attendeeName} />
            <ResultField label="Estado check-in" value={checkinStatus} />
            <ResultField label="Usada en" value={usedAt} />
            <ResultField label="Método del primer uso" value={result.firstUseMethod} />
            <ResultField label="Evento" value={eventTitle} />
            <ResultField label="Estado evento" value={eventStatus} />
          </dl>
        ) : (
          <p className="text-sm text-neutral-700">
            No hay datos de entrada asociados para mostrar.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

interface ManualEntrySummaryProps {
  item: EventEntryListItem;
}

function ManualEntrySummary({ item }: ManualEntrySummaryProps) {
  const attendeeName = formatEntryAttendeeName(item);
  const usedAt = formatDateTime(item.entry.used_at);

  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <ResultField label="Nombre registrado en la entrada" value={attendeeName || "Sin nombre"} />
      <ResultField label="Entrada seleccionada" value={item.entry.id} />
      <ResultField label="Ticket" value={item.entry.ticket_name} />
      <ResultField label="Estado" value={getEventEntryStatusLabel(item.entry.status)} />
      <ResultField
        label="Estado check-in"
        value={getEventEntryCheckinStatusLabel(item.entry.checkin_status)}
      />
      <ResultField label="Usada en" value={usedAt} />
    </dl>
  );
}

interface ManualEntryResultCardProps {
  item: EventEntryListItem;
  isBusy: boolean;
  isSubmitting: boolean;
  onConfirmRequest: (item: EventEntryListItem) => void;
}

function ManualEntryResultCard({
  item,
  isBusy,
  isSubmitting,
  onConfirmRequest,
}: ManualEntryResultCardProps) {
  const attendeeName = formatEntryAttendeeName(item);
  const unavailableReason = getEntryUnavailableReason(item);

  return (
    <article className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-2">
          <div>
            <h3 className="text-sm font-semibold text-neutral-950">
              {attendeeName || "Sin nombre"}
            </h3>
            <p className="mt-1 break-all text-xs text-neutral-500">{item.publicRef} · {item.unitIndex ? `Acceso ${item.unitIndex} · ` : ""}{item.entry.id}</p>
          </div>
          <div className="text-sm text-neutral-700">
            <span className="font-medium text-neutral-950">{item.entry.ticket_name}</span>
            {item.entry.used_at ? (
              <span className="block text-xs text-neutral-500">
                Usada: {formatDateTime(item.entry.used_at)}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={getEventEntryStatusBadgeVariant(item.entry.status)}>
              {getEventEntryStatusLabel(item.entry.status)}
            </Badge>
            <Badge variant={getEventEntryCheckinStatusBadgeVariant(item.entry.checkin_status)}>
              {getEventEntryCheckinStatusLabel(item.entry.checkin_status)}
            </Badge>
          </div>
        </div>

        <div className="flex flex-col items-start gap-2 md:items-end">
          {unavailableReason ? (
            <p className="max-w-xs text-sm text-neutral-600 md:text-right">
              {unavailableReason}
            </p>
          ) : null}
          <button
            className={cn(
              "inline-flex items-center justify-center rounded-lg bg-neutral-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60",
              panelUi.focusRing
            )}
            disabled={isBusy || !isEntryUsable(item)}
            onClick={() => onConfirmRequest(item)}
            type="button"
          >
            {isSubmitting ? "Validando..." : "Validar manualmente"}
          </button>
        </div>
      </div>
    </article>
  );
}

interface ManualConfirmCardProps {
  item: EventEntryListItem;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function ManualConfirmCard({
  item,
  isSubmitting,
  onCancel,
  onConfirm,
}: ManualConfirmCardProps) {
  return (
    <Card className="border-amber-200 bg-amber-50">
      <CardHeader>
        <CardTitle className="text-amber-950">Confirmar validación manual</CardTitle>
        <CardDescription>
          Esta acción marcará la entrada como usada. Verificá que los datos coincidan
          antes de continuar.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ManualEntrySummary item={item} />
        <div className="flex flex-wrap gap-3">
          <button
            className={cn(
              "inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60",
              panelUi.focusRing
            )}
            disabled={isSubmitting}
            onClick={onCancel}
            type="button"
          >
            Cancelar
          </button>
          <button
            className={cn(
              "inline-flex items-center justify-center rounded-lg bg-neutral-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60",
              panelUi.focusRing
            )}
            disabled={isSubmitting}
            onClick={onConfirm}
            type="button"
          >
            {isSubmitting ? "Validando..." : "Confirmar validación"}
          </button>
        </div>
      </CardContent>
    </Card>
  );
}

export function EventCheckinSection(props: EventCheckinSectionProps) {
  return <EditionCheckin key={props.eventId} {...props} />;
}
function EditionCheckin({ eventId, className }: EventCheckinSectionProps) {
  const [inputValue, setInputValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    source: "scanner" | "form";
    response: EventCheckinResponse;
  } | null>(null);
  const [manualQuery, setManualQuery] = useState("");
  const [manualKind, setManualKind] = useState<EntrySearchKind>("public_ref");
  const [manualCursor, setManualCursor] = useState<string | null>(null);
  const [usedCount, setUsedCount] = useState<string | null>(null);
  const [manualSearchLoading, setManualSearchLoading] = useState(false);
  const [manualSearchError, setManualSearchError] = useState<string | null>(null);
  const [manualResults, setManualResults] = useState<EventEntryListItem[]>([]);
  const [manualHasSearched, setManualHasSearched] = useState(false);
  const [confirmEntry, setConfirmEntry] = useState<EventEntryListItem | null>(null);
  const [manualSubmittingEntryId, setManualSubmittingEntryId] = useState<string | null>(null);
  const [manualNotice, setManualNotice] = useState<string | null>(null);
  const [scannerProcessing, setScannerProcessing] = useState(false);
  const normalizedEventId = useMemo(() => eventId.trim(), [eventId]);
  const lastUsedAt = result?.response.entry?.used_at;
  const lastUsedId = result?.response.entry?.id;
  useEffect(() => {
    let active = true;
    getOperationalCheckinCount(normalizedEventId).then(value => {
      if (active) setUsedCount(value);
    }).catch(() => { if (active) setUsedCount(null); });
    return () => { active = false; };
  }, [normalizedEventId, lastUsedId, lastUsedAt]);
  const isManualSubmitting = manualSubmittingEntryId !== null;
  const canSubmit =
    inputValue.trim().length > 0 && !isSubmitting && !isManualSubmitting && !scannerProcessing;
  const manualRequestBusy =
    manualSearchLoading || isSubmitting || isManualSubmitting || scannerProcessing;
  const scannerDisabled = isSubmitting || isManualSubmitting || manualSearchLoading;
  const clearScanResult = useCallback(() => {
    setResult(null);
    setLocalError(null);
    setManualSearchError(null);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (scannerProcessing) {
      return;
    }

    setLocalError(null);

    const parsedToken = parseEventCheckinToken(inputValue);
    if (!parsedToken.ok) {
      setLocalError(
        parsedToken.error === "empty_input"
          ? "Pegá el QR, token o URL de validación."
          : "QR o token inválido."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await checkInEventEntryByToken({
        eventId: normalizedEventId,
        token: parsedToken.token,
      });
      setResult({ source: "form", response });
      setInputValue("");
    } catch {
      setResult(null);
      setLocalError("No pudimos confirmar el resultado. Reintentá el mismo QR.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleManualSearch(cursor?: string) {
    if (manualRequestBusy) {
      return;
    }

    const normalizedQuery = manualQuery.trim();

    setManualSearchError(null);
    setManualNotice(null);
    setConfirmEntry(null);

    const problem = entrySearchError(manualKind, normalizedQuery);
    if (problem) {
      setManualResults([]);
      setManualHasSearched(false);
      setManualCursor(null);
      setManualSearchError(problem);
      return;
    }

    setManualSearchLoading(true);
    try {
      const { items: rows, nextCursor } = await searchEventEntriesForCheckin({
        eventId: normalizedEventId, kind: manualKind, value: normalizedQuery, cursor,
      });
      setManualResults(previous => cursor ? [...previous, ...rows.filter(r => !previous.some(p => p.entry.id === r.entry.id))] : rows);
      setManualCursor(nextCursor);
      setManualHasSearched(true);
      if (rows.length) setManualNotice("Elegí la entrada exacta para validarla.");
    } catch {
      setManualResults([]);
      setManualCursor(null);
      setManualHasSearched(false);
      setManualSearchError("No se pudieron buscar entradas.");
    } finally {
      setManualSearchLoading(false);
    }
  }

  async function handleManualConfirm() {
    if (!confirmEntry || manualSubmittingEntryId || scannerProcessing) {
      return;
    }

    const entryId = confirmEntry.entry.id;
    setManualSubmittingEntryId(entryId);
    setManualSearchError(null);
    setManualNotice(null);

    try {
      const response = await checkInEventEntryManually({
        eventId: normalizedEventId,
        entryId,
      });

      setResult({ source: "form", response });
      setConfirmEntry(null);

      if (response.entry?.id) {
        setManualResults((currentResults) =>
          currentResults.map((item) =>
            item.entry.id === response.entry?.id
              ? {
                  ...item,
                  entry: {
                    ...item.entry,
                    checkin_status:
                      response.entry.checkin_status === "used" ? "used" : item.entry.checkin_status,
                    used_at: response.entry.used_at ?? item.entry.used_at,
                  },
                }
              : item
          )
        );
      }
    } catch {
      setResult(null);
      setManualSearchError("No pudimos confirmar el resultado. Consultá o reintentá la misma entrada.");
    } finally {
      setManualSubmittingEntryId(null);
    }
  }

  return (
    <section className={cn("space-y-6", className)}>
      <PageHeader
        title="Check-in"
        subtitle="Validá entradas del evento por QR, token o URL."
      />
      <p aria-live="polite" className={panelUi.mutedText}>
        Primeros ingresos registrados: {usedCount ?? "Sin lectura disponible"}
      </p>

      <EventCheckinScanner
        disabled={scannerDisabled}
        eventId={normalizedEventId}
        onProcessingChange={setScannerProcessing}
        onScanStart={clearScanResult}
        onResult={(response) => setResult({ source: "scanner", response })}
      >
        {result?.source === "scanner" && <EventCheckinResultCard result={result.response} />}
      </EventCheckinScanner>

      <Card>
        <CardHeader>
          <CardTitle>Validar entrada</CardTitle>
          <CardDescription>
            Acepta la URL completa del QR o el token UUID.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <label className={panelUi.labelText} htmlFor="event-checkin-token">
                QR, token o URL
              </label>
              <input
                autoComplete="off"
                className={cn(
                  "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 shadow-sm transition placeholder:text-neutral-400 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500",
                  panelUi.focusRing
                )}
                disabled={isSubmitting || isManualSubmitting}
                id="event-checkin-token"
                onChange={(event) => {
                  setInputValue(event.target.value);
                  if (localError) {
                    setLocalError(null);
                  }
                }}
                placeholder="Pegá el QR, token o URL de validación"
                type="text"
                value={inputValue}
              />
              {localError ? (
                <p className="text-sm font-medium text-rose-700">{localError}</p>
              ) : (
                <p className={panelUi.mutedText}>
                  El token no se muestra ni se conserva después del intento.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                className={cn(
                  "inline-flex items-center justify-center rounded-lg bg-neutral-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-60",
                  panelUi.focusRing
                )}
                disabled={!canSubmit}
                type="submit"
              >
                {isSubmitting ? "Validando..." : "Validar entrada"}
              </button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fallback manual</CardTitle>
          <CardDescription>
            Buscá por referencia, nombre o documento. Seleccioná la entrada exacta antes de confirmar su uso.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); void handleManualSearch(); }}>
            <label className={panelUi.labelText}>Buscar por
              <select disabled={manualRequestBusy} value={manualKind} onChange={e => {
                setManualKind(e.target.value as EntrySearchKind); setManualQuery(""); setManualResults([]);
                setManualCursor(null); setManualHasSearched(false); setManualSearchError(null);
                setManualNotice(null); setConfirmEntry(null);
              }}>
                {Object.entries(entrySearchLabels).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
            <div className="space-y-2">
              <label className={panelUi.labelText} htmlFor="event-checkin-manual-search">
                {entrySearchLabels[manualKind]}
              </label>
              <input
                autoComplete="off"
                className={cn(
                  "w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-950 shadow-sm transition placeholder:text-neutral-400 disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500",
                  panelUi.focusRing
                )}
                disabled={manualRequestBusy}
                id="event-checkin-manual-search"
                onChange={(event) => {
                  setManualQuery(event.target.value);
                  setManualSearchError(null);
                  setManualNotice(null);
                  setManualResults([]);
                  setManualCursor(null);
                  setManualHasSearched(false);
                  setConfirmEntry(null);
                }}
                type="text"
                value={manualQuery}
              />
              {manualSearchError ? (
                <p className="text-sm font-medium text-rose-700">{manualSearchError}</p>
              ) : (
                <p className={panelUi.mutedText}>
                  La validación manual requiere confirmar la entrada antes de marcarla como usada.
                </p>
              )}
            </div>
            <button
              className={cn(
                "inline-flex items-center justify-center rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60",
                panelUi.focusRing
              )}
              disabled={manualRequestBusy || manualQuery.trim().length === 0}
              type="submit"
            >
              {manualSearchLoading ? "Buscando..." : "Buscar entrada"}
            </button>
          </form>

          {manualNotice ? <p className="text-sm text-neutral-600">{manualNotice}</p> : null}

          {!manualSearchLoading &&
          manualHasSearched &&
          manualResults.length === 0 &&
          !manualSearchError ? (
            <EmptyState
              className="py-6"
              description="Verificá la búsqueda y el evento seleccionado."
              title="No se encontraron entradas."
            />
          ) : null}

          {manualResults.length > 0 ? (
            <div className="space-y-3">
              {manualResults.map((item) => (
                <ManualEntryResultCard
                  item={item}
                  isBusy={manualRequestBusy}
                  isSubmitting={manualSubmittingEntryId === item.entry.id}
                  key={item.entry.id}
                  onConfirmRequest={setConfirmEntry}
                />
              ))}
            </div>
          ) : null}
          {manualCursor && <button type="button" disabled={manualRequestBusy}
            onClick={() => void handleManualSearch(manualCursor)}>Cargar más entradas</button>}

          {confirmEntry ? (
            <ManualConfirmCard
              item={confirmEntry}
              isSubmitting={manualSubmittingEntryId === confirmEntry.entry.id}
              onCancel={() => setConfirmEntry(null)}
              onConfirm={() => void handleManualConfirm()}
            />
          ) : null}
        </CardContent>
      </Card>

      {result?.source === "form" && <EventCheckinResultCard result={result.response} />}
      {!result && (
        <EmptyState
          description="El resultado de la última validación aparecerá en esta sección."
          title="Sin validaciones recientes"
        />
      )}
    </section>
  );
}
