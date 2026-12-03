"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createCatalogTicket, getFreePassNight, updateCatalogTicket, type CatalogTicket } from "@/lib/panel";

const inputClass = "mt-1 block w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm";
const buttonClass = "rounded-xl border border-neutral-300 px-4 py-2 text-sm font-medium disabled:opacity-50";

function FreePassForm({ ticket, onSave, busy }: {
  ticket: CatalogTicket;
  onSave: (request: () => Promise<CatalogTicket>) => void;
  busy: boolean;
}) {
  const [limited, setLimited] = useState(ticket.free_pass_nightly_limit != null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onSave(() => updateCatalogTicket(ticket.id, {
      is_active: fields.has("active"),
      description: String(fields.get("description") ?? ""),
      free_pass_nightly_limit: limited ? Number(fields.get("limit")) : null,
    }));
  }
  return <form onSubmit={submit}>
    <fieldset disabled={busy} className="space-y-4">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={ticket.is_active} /> Habilitar nuevas emisiones
      </label>
      <label className="block text-sm">Beneficios y condiciones
        <textarea name="description" className={inputClass} maxLength={500} defaultValue={ticket.description ?? ""} />
      </label>
      <label className="block text-sm">Cupo general por noche
        <select className={inputClass} value={limited ? "limited" : "unlimited"} onChange={e => setLimited(e.target.value === "limited")}>
          <option value="unlimited">Ilimitado</option><option value="limited">Limitado</option>
        </select>
      </label>
      {limited && <label className="block text-sm">Límite de emisiones por noche
        <input className={inputClass} name="limit" type="number" required min={0} max={2147483647} step={1}
          defaultValue={ticket.free_pass_nightly_limit ?? ""} />
      </label>}
      <button className={buttonClass} type="submit">Guardar configuración</button>
    </fieldset>
  </form>;
}

export function FreePassSettings({ tickets, onSaved }: {
  tickets: CatalogTicket[];
  onSaved: (ticket: CatalogTicket) => void;
}) {
  const ticket = tickets.find(t => t.is_free_pass);
  const candidates = tickets.filter(t => t.price === 0);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedDate, setSelectedDate] = useState<string>();
  const [night, setNight] = useState<Awaited<ReturnType<typeof getFreePassNight>>>();
  const [usageError, setUsageError] = useState(false);
  useEffect(() => {
    let current = true;
    setNight(undefined);
    setUsageError(false);
    if (ticket && selectedDate !== "") {
      getFreePassNight(selectedDate).then(result => {
        if (current) setNight(result);
      }).catch(() => { if (current) setUsageError(true); });
    }
    return () => { current = false; };
  }, [ticket, selectedDate]);

  async function save(request: () => Promise<CatalogTicket>) {
    setBusy(true);
    setMessage("");
    try {
      onSaved(await request());
      setMessage("Configuración guardada.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo guardar la configuración.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-2xl border border-neutral-200 p-5">
    <h3 className="text-lg font-semibold">Free Pass individual · ₲0</h3>
    {ticket ? <>
      <p className="text-sm">{ticket.name} · {ticket.is_active ? "Activo" : "Desactivado"}</p>
      <FreePassForm key={ticket.id + ticket.updated_at} ticket={ticket} onSave={save} busy={busy} />
      <div className="space-y-2 border-t pt-4">
        <label className="block text-sm">Consultar emisiones por noche
          <input type="date" className={inputClass} value={selectedDate ?? night?.intended_date ?? ""} onChange={e => setSelectedDate(e.target.value)} />
        </label>
        <p aria-live="polite" className="text-sm">
          {night && `Emitidos: ${night.issued} · Disponibles: ${night.remaining ?? "ilimitados"}`}
          {usageError && "No se pudo consultar esta noche."}
        </p>
      </div>
    </> : candidates.length ? <>
      <label className="block text-sm">Entrada existente para el Free Pass
        <select className={inputClass} value={choice} onChange={e => setChoice(e.target.value)}>
          <option value="">Seleccioná una entrada de ₲0</option>
          {candidates.map(t => <option key={t.id} value={t.id}>{t.name} · {t.is_active ? "Activa" : "Desactivada"}</option>)}
        </select>
      </label>
      <button type="button" className={buttonClass} disabled={busy || !choice}
        onClick={() => save(() => updateCatalogTicket(choice, { is_free_pass: true }))}>Designar como Free Pass</button>
    </> : <button type="button" className={buttonClass} disabled={busy}
      onClick={() => save(() => createCatalogTicket({ name: "Free Pass", price: 0, is_active: false, is_free_pass: true }))}>
      Crear Free Pass desactivado
    </button>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
