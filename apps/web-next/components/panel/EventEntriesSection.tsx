"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  type CanonicalEntriesSort,
  type CanonicalEntryCheckinStatus,
  type CanonicalEntryStatus,
  type CanonicalEventEntry,
  getCanonicalEventEntryQrBlob,
} from "@/lib/eventsCanonicalEntries";
import {
  entrySearchError, entrySearchLabels, searchOperationalEventEntries,
  type EntrySearchKind, type OperationalEventEntry,
} from "@/lib/eventsPanelOperationalEntries";
import { Badge, EmptyState, PageHeader, cn, panelUi } from "./ui";

const PAGE_SIZE = 25;
type StatusFilter = "all" | CanonicalEntryStatus;
type CheckinStatusFilter = "all" | CanonicalEntryCheckinStatus;
interface EventEntriesSectionProps { eventId: string; className?: string }

function mergeUniqueItems(current: OperationalEventEntry[], next: OperationalEventEntry[]) {
  const seen = new Set(current.map(item => item.entryId));
  return [...current, ...next.filter(item => {
    if (seen.has(item.entryId)) return false;
    seen.add(item.entryId);
    return true;
  })];
}
function formatDateTime(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("es-PY", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(date);
}
function EntriesSkeleton() {
  return <div className="space-y-3">
    {Array.from({ length: 5 }).map((_, index) =>
      <div aria-hidden="true" className="h-20 animate-pulse rounded-lg border border-neutral-200 bg-white" key={index} />,
    )}
  </div>;
}
function EntryStatusBadges({ item }: { item: CanonicalEventEntry }) {
  return <div className="flex flex-wrap gap-2">
    <Badge variant={item.issueStatus === "issued" ? "success" : "danger"}>
      {item.issueStatus === "issued" ? "Emitida" : "Anulada"}
    </Badge>
    <Badge variant={item.checkInStatus === "used" ? "success" : "neutral"}>
      {item.checkInStatus === "used" ? "Usada" : "No usada"}
    </Badge>
  </div>;
}
function EntryActions({ item, onViewQr }: {
  item: CanonicalEventEntry; onViewQr: (item: CanonicalEventEntry) => void;
}) {
  return <button
    className={cn("rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-neutral-950 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60", panelUi.focusRing)}
    disabled={item.issueStatus !== "issued"}
    onClick={() => onViewQr(item)}
    type="button"
  >Ver QR</button>;
}
interface EntriesListProps {
  items: OperationalEventEntry[];
  onViewQr: (item: CanonicalEventEntry) => void;
}
function EntriesDesktopTable({ items, onViewQr }: EntriesListProps) {
  return <div className="hidden overflow-hidden rounded-lg border border-neutral-200 bg-white md:block">
    <table className="min-w-full divide-y divide-neutral-200 text-sm">
      <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase tracking-wide text-neutral-500">
        <tr>
          <th className="px-4 py-3">Nombre registrado en la entrada</th>
          <th className="px-4 py-3">Ticket</th>
          <th className="px-4 py-3">Estado</th>
          <th className="px-4 py-3">Referencia</th>
          <th className="px-4 py-3">Ingreso</th>
          <th className="px-4 py-3">Acciones</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-neutral-100">
        {items.map(item => <tr className="align-top" key={item.entryId} data-entry-id={item.entryId}>
          <td className="px-4 py-4 font-medium text-neutral-950">{item.holderDisplayName} · Acceso {item.unitIndex}</td>
          <td className="px-4 py-4 font-medium text-neutral-950">{item.ticketLabel}</td>
          <td className="px-4 py-4"><EntryStatusBadges item={item} /></td>
          <td className="max-w-[180px] break-all px-4 py-4 font-mono text-xs text-neutral-600">{item.orderPublicRef}</td>
          <td className="px-4 py-4 text-neutral-600">{formatDateTime(item.checkedInAt)}</td>
          <td className="px-4 py-4"><EntryActions item={item} onViewQr={onViewQr} /></td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}
function EntriesMobileCards({ items, onViewQr }: EntriesListProps) {
  return <div className="space-y-3 md:hidden">
    {items.map(item => <article
      className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
      key={item.entryId}
      data-entry-id={item.entryId}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-sm font-semibold text-neutral-950">{item.holderDisplayName}</h3>
        <EntryStatusBadges item={item} />
      </div>
      <div className="mt-4 space-y-2 text-sm">
        <div><span className="text-neutral-500">Ticket: </span><span className="font-medium text-neutral-950">{item.ticketLabel}</span></div>
          <div className="break-all font-mono text-xs text-neutral-600">{item.orderPublicRef} · Acceso {item.unitIndex}</div>
        {item.checkedInAt ? <div className="text-neutral-600">Ingreso: {formatDateTime(item.checkedInAt)}</div> : null}
      </div>
      <div className="mt-4 border-t border-neutral-100 pt-4"><EntryActions item={item} onViewQr={onViewQr} /></div>
    </article>)}
  </div>;
}
function EntryQrModal({ item, objectUrl, isLoading, error, onClose, onRetry }: {
  item: CanonicalEventEntry | null;
  objectUrl: string | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [item, onClose]);
  if (!item) return null;
  return <div
    aria-modal="true" aria-labelledby="entry-qr-heading" role="dialog"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6"
    onClick={onClose}
  >
    <div className="max-h-[90vh] w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
      <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4">
        <div>
          <h2 id="entry-qr-heading" className="text-base font-semibold text-neutral-950">QR de entrada</h2>
          <p className="mt-1 text-sm text-neutral-600">{item.ticketLabel + " · " + item.holderDisplayName}</p>
        </div>
        <button aria-label="Cerrar QR"
          className={cn("rounded-full border border-neutral-300 px-3 py-1 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50", panelUi.focusRing)}
          onClick={onClose} type="button">Cerrar</button>
      </div>
      <div className="p-5">
        {isLoading ? <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 text-sm text-neutral-500">Cargando QR...</div> : null}
        {!isLoading && error ? <div className="space-y-4 rounded-xl border border-rose-200 bg-rose-50 p-4">
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <button className={cn("rounded-lg bg-neutral-950 px-4 py-2 text-sm font-medium text-white transition hover:bg-neutral-800", panelUi.focusRing)} onClick={onRetry} type="button">Reintentar</button>
        </div> : null}
        {!isLoading && !error && objectUrl ? <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <img alt="QR de entrada" className="mx-auto aspect-square w-full max-w-xs rounded-lg bg-white object-contain" src={objectUrl} />
        </div> : null}
      </div>
    </div>
  </div>;
}

export function EventEntriesSection(props: EventEntriesSectionProps) {
  return <EditionEntries key={props.eventId} {...props} eventId={props.eventId.toLowerCase()} />;
}
function EditionEntries({ eventId, className }: EventEntriesSectionProps) {
  const [items, setItems] = useState<OperationalEventEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");
  const [searchKind, setSearchKind] = useState<EntrySearchKind>("public_ref");
  const [search, setSearch] = useState<{ kind: EntrySearchKind; value: string } | undefined>();
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [checkinStatusFilter, setCheckinStatusFilter] = useState<CheckinStatusFilter>("all");
  const [sort, setSort] = useState<CanonicalEntriesSort>("created_at_desc");
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedQrItem, setSelectedQrItem] = useState<CanonicalEventEntry | null>(null);
  const [qrObjectUrl, setQrObjectUrl] = useState<string | null>(null);
  const [isQrLoading, setIsQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const qrRequestIdRef = useRef(0);
  const qrObjectUrlRef = useRef<string | null>(null);

  const loadEntries = useCallback(async (cursor: string | undefined, mode: "replace" | "append") => {
    const requestId = ++requestIdRef.current;
    if (mode === "replace") {
      setItems([]); setNextCursor(null); setIsLoadingInitial(true);
    } else setIsLoadingMore(true);
    setError(null);
    try {
      const response = await searchOperationalEventEntries({
        eventId, limit: PAGE_SIZE, sort, cursor, search,
        status: statusFilter === "all" ? undefined : statusFilter,
        checkinStatus: checkinStatusFilter === "all" ? undefined : checkinStatusFilter,
      });
      if (requestIdRef.current !== requestId) return;
      setItems(current => mode === "replace" ? response.items : mergeUniqueItems(current, response.items));
      setNextCursor(response.nextCursor);
    } catch {
      if (requestIdRef.current === requestId) setError("No se pudieron cargar las entradas. Volvé a intentarlo.");
    } finally {
      if (requestIdRef.current === requestId) {
        setIsLoadingInitial(false); setIsLoadingMore(false);
      }
    }
  }, [eventId, sort, search, statusFilter, checkinStatusFilter]);

  useEffect(() => {
    void loadEntries(undefined, "replace");
    return () => { requestIdRef.current += 1; };
  }, [loadEntries]);

  const revokeQrObjectUrl = useCallback(() => {
    if (qrObjectUrlRef.current) URL.revokeObjectURL(qrObjectUrlRef.current);
    qrObjectUrlRef.current = null;
    setQrObjectUrl(null);
  }, []);
  const closeQrModal = useCallback(() => {
    qrRequestIdRef.current += 1;
    setSelectedQrItem(null); setIsQrLoading(false); setQrError(null);
    revokeQrObjectUrl();
  }, [revokeQrObjectUrl]);
  const loadQrForItem = useCallback(async (item: CanonicalEventEntry) => {
    if (item.eventId !== eventId || item.issueStatus !== "issued") return;
    const requestId = ++qrRequestIdRef.current;
    setSelectedQrItem(item); setIsQrLoading(true); setQrError(null); revokeQrObjectUrl();
    try {
      const blob = await getCanonicalEventEntryQrBlob({ eventId, entryId: item.entryId });
      const url = URL.createObjectURL(blob);
      if (qrRequestIdRef.current !== requestId) { URL.revokeObjectURL(url); return; }
      qrObjectUrlRef.current = url; setQrObjectUrl(url);
    } catch {
      if (qrRequestIdRef.current === requestId) setQrError("No se pudo cargar el QR.");
    } finally {
      if (qrRequestIdRef.current === requestId) setIsQrLoading(false);
    }
  }, [eventId, revokeQrObjectUrl]);
  useEffect(() => { closeQrModal(); }, [eventId, closeQrModal]);
  useEffect(() => () => {
    qrRequestIdRef.current += 1;
    if (qrObjectUrlRef.current) URL.revokeObjectURL(qrObjectUrlRef.current);
  }, []);

  const visibleItems = items.filter(item => item.eventId === eventId);
  const filters = [
    search ? entrySearchLabels[search.kind] : null,
    statusFilter === "all" ? null : statusFilter === "issued" ? "Emitida" : "Anulada",
    checkinStatusFilter === "all" ? null : checkinStatusFilter === "used" ? "Usada" : "No usada",
  ].filter(Boolean);
  const summary = isLoadingInitial ? "Cargando entradas..." : error ? "Lectura no disponible" :
    String(visibleItems.length) + (visibleItems.length === 1 ? " entrada cargada" : " entradas cargadas");

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = searchDraft.trim();
    const problem = value ? entrySearchError(searchKind, value) : null;
    if (problem) {
      setReferenceError(problem);
      return;
    }
    setReferenceError(null);
    if (value === search?.value && search.kind === searchKind) void loadEntries(undefined, "replace");
    else setSearch(value ? { kind: searchKind, value } : undefined);
  }

  return <section className={cn("space-y-6", className)}>
    <PageHeader title="Entradas emitidas" subtitle="Consultá las entradas emitidas para este evento." />
    <div className={cn(panelUi.card, "space-y-4 p-4")}>
      <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_160px_160px_180px]">
        <form className="space-y-2" onSubmit={applySearch}>
          <label className="block space-y-2">Buscar por
            <select value={searchKind} onChange={event => {
              setSearchKind(event.target.value as EntrySearchKind); setSearchDraft(""); setReferenceError(null); setSearch(undefined);
            }}>
              {Object.entries(entrySearchLabels).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          <label className="block space-y-2">
            <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">{entrySearchLabels[searchKind]}</span>
            <input
              className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950 outline-none transition focus:border-neutral-900"
              onChange={event => setSearchDraft(event.target.value)}
              autoComplete="off"
              value={searchDraft}
              aria-invalid={!!referenceError}
              aria-describedby={referenceError ? "entry-reference-error" : undefined}
            />
          </label>
          <div className="flex gap-2">
            <button className={cn("rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-neutral-950", panelUi.focusRing)} type="submit">Buscar</button>
            <button className={cn("rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-neutral-950", panelUi.focusRing)} type="button"
              onClick={() => { setSearchDraft(""); setReferenceError(null); setSearch(undefined); }}>Limpiar</button>
          </div>
          {referenceError ? <p id="entry-reference-error" className="text-xs text-rose-700" role="alert">{referenceError}</p> : null}
        </form>
        <label className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">Estado</span>
          <select className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950" onChange={event => setStatusFilter(event.target.value as StatusFilter)} value={statusFilter}>
            <option value="all">Todos</option><option value="issued">Emitida</option><option value="voided">Anulada</option>
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">Check-in</span>
          <select className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950" onChange={event => setCheckinStatusFilter(event.target.value as CheckinStatusFilter)} value={checkinStatusFilter}>
            <option value="all">Todos</option><option value="unused">Sin usar</option><option value="used">Usada</option>
          </select>
        </label>
        <label className="space-y-2">
          <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">Orden</span>
          <select className="h-10 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-950" onChange={event => setSort(event.target.value as CanonicalEntriesSort)} value={sort}>
            <option value="created_at_desc">Más recientes</option><option value="created_at_asc">Más antiguas</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-neutral-600">
        <div className="min-w-0 break-words">
          <span className="font-medium text-neutral-950">{summary}</span>
          <span className="mx-2 text-neutral-300">/</span>
          <span className="break-all">{filters.length ? filters.join(" · ") : "Todos los filtros"}</span>
        </div>
      </div>
    </div>
    {isLoadingInitial ? <EntriesSkeleton /> : null}
    {!isLoadingInitial && error ? <div className={cn(panelUi.card, "space-y-3 p-4")} role="alert">
      <h2 className="text-sm font-semibold text-neutral-950">No se pudieron cargar</h2>
      <p className="text-sm text-neutral-600">{error}</p>
      <button className="rounded-lg bg-neutral-950 px-4 py-2 text-sm font-medium text-white" onClick={() => void loadEntries(undefined, "replace")} type="button">Reintentar</button>
    </div> : null}
    {!isLoadingInitial && !error && visibleItems.length === 0 ? <EmptyState
      title={filters.length ? "No hay entradas que coincidan" : "Todavía no hay entradas emitidas"}
      description={filters.length ? "Probá otra búsqueda o cambiá los filtros." : "Cuando se emitan entradas para este evento, aparecerán acá."}
    /> : null}
    {!isLoadingInitial && !error && visibleItems.length > 0 ? <>
      <EntriesDesktopTable items={visibleItems} onViewQr={loadQrForItem} />
      <EntriesMobileCards items={visibleItems} onViewQr={loadQrForItem} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-neutral-600">{summary}{nextCursor === null ? " · Fin del listado" : ""}</p>
        {nextCursor !== null ? <button
          className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-950 disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isLoadingMore} onClick={() => void loadEntries(nextCursor, "append")} type="button"
        >{isLoadingMore ? "Cargando..." : "Cargar más"}</button> : null}
      </div>
    </> : null}
    <EntryQrModal item={selectedQrItem?.eventId === eventId ? selectedQrItem : null}
      objectUrl={qrObjectUrl} isLoading={isQrLoading} error={qrError} onClose={closeQrModal}
      onRetry={() => { if (selectedQrItem) void loadQrForItem(selectedQrItem); }}
    />
  </section>;
}
