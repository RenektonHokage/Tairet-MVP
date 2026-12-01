import { useEffect, useState, type FormEvent, type MouseEvent, type RefObject } from "react";
import { X } from "lucide-react";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { publicContact } from "../prelaunch/publicContact";
import { OfferRows } from "./OfferRows";
import { proposalMessage } from "./proposalMessage";
import { measure, measureWhatsApp } from "../prelaunch/analyticsRuntime";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function invalidControl(section: Element) {
  for (const field of section.querySelectorAll<Control>("input, select, textarea")) {
    if (field.disabled) continue;
    field.setCustomValidity("");
    if (["text", "tel", "email", "url"].includes(field.type)) field.value = field.value.trim();
    if (field.type === "url" && field.value && !/^https?:\/\//i.test(field.value))
      field.setCustomValidity("Ingresá un enlace que empiece con https:// o http://");
    if (field.type === "tel" && field.value && field.value.replace(/\D/g, "").length < 8)
      field.setCustomValidity("Revisá el número e incluí el código de país.");
    if (!field.checkValidity()) return field;
  }
}

export function PartyForm({ dialog }: { dialog: RefObject<HTMLDialogElement> }) {
  const [step, setStep] = useState(0);
  const [preview, setPreview] = useState("");
  const [unpublished, setUnpublished] = useState(false);
  const [choices, setChoices] = useState({ entry: "", sales: "", tables: "", material_mode: "link" });
  const paid = choices.entry === "paid" || choices.entry === "timed";
  const visible: Record<string, boolean> = {
    "entry-paid": paid, "entry-timed": choices.entry === "timed", "entry-free": ["timed", "free"].includes(choices.entry),
    "entry-pending": choices.entry === "pending", "sale-contact": paid && !!choices.sales && choices.sales !== "door",
    "tables-yes": choices.tables === "yes", "tables-pending": choices.tables === "pending",
    "material-link": choices.material_mode === "link", "material-whatsapp": choices.material_mode === "whatsapp",
  };
  const salesType = choices.sales === "ticketera" ? "url" : choices.sales === "whatsapp" ? "tel" : "text";
  const salesLabel = salesType === "url" ? "Enlace de venta de la ticketera" : salesType === "tel" ? "WhatsApp de venta de entradas" : "Enlace o contacto de venta";
  const salesPlaceholder = salesType === "url" ? "https://…" : salesType === "tel" ? "+595 981 123456" : "Enlace o contacto de venta";

  useEffect(() => {
    const el = dialog.current;
    if (!el?.open) return;
    el.scrollTop = 0;
    el.querySelector<HTMLElement>(preview ? "#party-review h3" : '[data-step="' + step + '"] h3')?.focus();
    if (preview) measure({ name: "convocation_draft_ready", flow: "fin_de_ano_2026" });
  }, [dialog, step, preview]);

  function syncChoices(e: FormEvent<HTMLFormElement>) {
    const select = e.target;
    if (select instanceof HTMLSelectElement && Object.prototype.hasOwnProperty.call(choices, select.name))
      setChoices(previous => ({ ...previous, [select.name]: select.value }));
  }
  function clearValidity(e: FormEvent<HTMLFormElement>) {
    const field = e.target as Control;
    field.setCustomValidity?.("");
  }
  function closeOnBackdrop(e: MouseEvent<HTMLDialogElement>) {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) e.currentTarget.close();
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const sections = form.querySelectorAll("section[data-step]");
    for (let i = step === 3 ? 0 : step; i <= step; i++) {
      const invalid = invalidControl(sections[i]);
      if (invalid) {
        setStep(i);
        invalid.closest("details")?.setAttribute("open", "");
        requestAnimationFrame(() => invalid.reportValidity());
        return;
      }
    }
    if (step < 3) {
      setStep(step + 1);
      measure({ name: "convocation_step", flow: "fin_de_ano_2026", form_step: (["paso_2", "paso_3", "paso_4"] as const)[step] });
    } else {
      setPreview(proposalMessage(form, unpublished));
    }
  }
  return (

    <dialog aria-labelledby="party-title" id="party-form-dialog" ref={dialog} onClick={closeOnBackdrop} onClose={() => setPreview("")}>
      <div className="party-modal-head">
        <span className="launch-kicker">Para organizadores</span>
        <h2 id="party-title">Sumá tu fiesta.</h2>
        <button aria-label="Cerrar formulario" className="party-close" type="button" onClick={() => dialog.current?.close()}>
          <X size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <div aria-label="Pasos del formulario" className="party-progress">
          <span aria-current={step === 0 ? "step" : undefined} data-complete={step > 0}>
            1
            <b>La fiesta</b>
          </span>
          <span aria-current={step === 1 ? "step" : undefined} data-complete={step > 1}>
            2
            <b>Entradas</b>
          </span>
          <span aria-current={step === 2 ? "step" : undefined} data-complete={step > 2}>
            3
            <b>Mesas</b>
          </span>
          <span aria-current={step === 3 ? "step" : undefined} data-complete={step > 3}>
            4
            <b>Material y contacto</b>
          </span>
        </div>
      </div>
      <form id="party-form" noValidate onSubmit={submit} onChange={syncChoices} onInput={clearValidity} hidden={Boolean(preview)}>
        <section className="party-step" data-step="0" hidden={step !== 0}>
          <div className="party-step-heading">
            <h3 tabIndex={-1}>La fiesta</h3>
            <p>Empecemos por lo esencial.</p>
          </div>
          <div className="party-grid">
            <label className="party-full">
              Nombre de la fiesta
              <input maxLength={120} name="event" placeholder="Nombre del evento" required type="text" />
            </label>
            <label>
              Fecha
              <input max="2027-01-01" min="2026-12-01" name="date" required type="date" />
            </label>
            <label>
              Hora de inicio
              <input name="start" required type="time" />
            </label>
            <label className="party-full">
              Local y ciudad
              <input maxLength={160} name="place" placeholder="Local · Asunción" required type="text" />
            </label>
            <label>
              Música principal
              <input maxLength={120} name="music" placeholder="Ej.: reggaetón, electrónica" required type="text" />
            </label>
            <label>
              Edad mínima
              <input max="99" min="0" name="age" placeholder="Ej.: 18" required step="1" type="number" />
            </label>
          </div>
        </section>
        <section className="party-step" data-step="1" hidden={step !== 1}>
          <div className="party-step-heading">
            <h3 tabIndex={-1}>Entradas</h3>
            <p>Contanos cómo se accede.</p>
          </div>
          <div className="party-grid">
            <label>
              Entrada
              <select name="entry" required>
                <option value="">Elegí una opción</option>
                <option value="paid">Paga</option>
                <option value="free">Gratis</option>
                <option value="timed">Gratis hasta cierto horario</option>
                <option value="pending">Por confirmar</option>
              </select>
            </label>
            <div className="party-full party-grid" data-condition="entry-paid" hidden={!visible["entry-paid"]}>
              <label>
                Entradas previstas para vender
                <input maxLength={300} name="ticket_total" placeholder="Cantidad total" required type="number" min="1" step="1" disabled={!visible["entry-paid"]} />
              </label>
              <label>
                Canal principal de venta
                <select name="sales" required disabled={!visible["entry-paid"]}>
                  <option value="">Elegí una opción</option>
                  <option value="ticketera">Ticketera</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="door">En puerta</option>
                  <option value="other">Otro</option>
                </select>
              </label>
              <div className="party-full" data-condition="sale-contact" hidden={!visible["sale-contact"]}>
                <label className="party-full">
                  <span id="sales-contact-label">{salesLabel}</span>
                  <input maxLength={500} name="sales_contact" required type={salesType} placeholder={salesPlaceholder} disabled={!visible["sale-contact"] || !visible["entry-paid"]} />
                </label>
              </div>
              <div className="party-full">
                <div className="party-row-heading">
                  <strong>Tandas o tipos de entrada</strong>
                  <span>Precio en guaraníes</span>
                </div>
                <OfferRows kind="ticket" disabled={!visible["entry-paid"]} />
              </div>
              <details className="party-more party-full">
                <summary>Agregar más detalles · opcional</summary>
                <div className="party-grid">
                  <label className="party-full">
                    Vigencia, incluidos y otros canales
                    <textarea maxLength={700} name="ticket_notes" placeholder="Ej.: Early Bird hasta agotar stock; general incluye una bebida. Indicá otros canales y cargos extra, si existen." rows={2} disabled={!visible["entry-paid"]} />
                  </label>
                </div>
              </details>
            </div>
            <div className="party-full party-grid" data-condition="entry-timed" hidden={!visible["entry-timed"]}>
              <label>
                Gratis hasta las
                <input maxLength={300} name="free_until" placeholder="" required type="time" disabled={!visible["entry-timed"]} />
              </label>
              <label>
                Precio después (₲)
                <input maxLength={300} name="later_price" placeholder="" required type="number" min="0" step="1" disabled={!visible["entry-timed"]} />
              </label>
            </div>
            <div className="party-full" data-condition="entry-free" hidden={!visible["entry-free"]}>
              <label className="party-full">
                Condiciones de acceso gratuito
                <textarea maxLength={700} name="free_notes" placeholder="Ej.: con lista previa o inscripción. Si es libre, indicá sin condiciones." rows={2} disabled={!visible["entry-free"]} />
              </label>
            </div>
            <p className="party-hint party-full" data-condition="entry-pending" hidden={!visible["entry-pending"]}>Podés enviarnos la propuesta ahora y confirmar precios y venta después.</p>
          </div>
        </section>
        <section className="party-step" data-step="2" hidden={step !== 2}>
          <div className="party-step-heading">
            <h3 tabIndex={-1}>Mesas</h3>
            <p>Solo completá esto si ofrecés mesas.</p>
          </div>
          <div className="party-grid">
            <label>
              ¿Ofrecés mesas?
              <select name="tables" required>
                <option value="">Elegí una opción</option>
                <option value="yes">Sí</option>
                <option value="no">No</option>
                <option value="pending">Por confirmar</option>
              </select>
            </label>
            <div className="party-full party-grid" data-condition="tables-yes" hidden={!visible["tables-yes"]}>
              <div className="party-full">
                <div className="party-row-heading">
                  <strong>Tipos de mesa</strong>
                  <span>Precio total en guaraníes</span>
                </div>
                <OfferRows kind="table" disabled={!visible["tables-yes"]} />
              </div>
              <label className="party-full">
                WhatsApp de consulta de mesas
                <input maxLength={500} name="table_phones" placeholder="+595 981 123456, +595 982 654321" required type="text" disabled={!visible["tables-yes"]} />
                <span className="party-hint">Si hay varios números, separalos con comas.</span>
              </label>
            </div>
            <p className="party-hint party-full" data-condition="tables-pending" hidden={!visible["tables-pending"]}>La propuesta puede avanzar. Te pediremos confirmar las mesas antes de publicarlas.</p>
          </div>
        </section>
        <section className="party-step" data-step="3" hidden={step !== 3}>
          <div className="party-step-heading">
            <h3 tabIndex={-1}>Material y contacto</h3>
            <p>Último paso: con quién hablamos y qué publicamos.</p>
          </div>
          <div className="party-grid">
            <label>
              Organizador / productora
              <input maxLength={300} name="organizer" placeholder="" required type="text" />
            </label>
            <label>
              Persona responsable
              <input maxLength={300} name="responsible" placeholder="" required type="text" />
            </label>
            <label>
              WhatsApp del responsable
              <input maxLength={300} name="contact_phone" placeholder="+595 981 123456" required type="tel" />
            </label>
            <label>
              Correo · opcional
              <input maxLength={300} name="contact" placeholder="nombre@correo.com" type="email" />
            </label>
            <div className="party-full party-announcement">
              <div className="party-announcement-top">
                <span>Anuncio oficial</span>
                <button id="party-unpublished" type="button" aria-pressed={unpublished} onClick={() => setUnpublished(!unpublished)}>Aún no publiqué</button>
              </div>
              <label className="party-full">
                Enlace al anuncio
                <input maxLength={300} name="source" placeholder="https://instagram.com/…" type="url" required={!unpublished} disabled={unpublished} />
              </label>
            </div>
            <label>
              Flyer o foto del evento / local
              <select name="material_mode" required>
                <option value="link">Tengo un enlace con el material</option>
                <option value="whatsapp">Lo mando por WhatsApp</option>
              </select>
            </label>
            <div className="party-full" data-condition="material-link" hidden={!visible["material-link"]}>
              <label className="party-full">
                Enlace al flyer o las fotos
                <input maxLength={300} name="material_url" placeholder="https://…" required type="url" disabled={!visible["material-link"]} />
              </label>
            </div>
            <p className="party-hint party-full" data-condition="material-whatsapp" hidden={!visible["material-whatsapp"]}>Adjuntá al menos un flyer o foto al enviar el mensaje. Los archivos no se adjuntan automáticamente.</p>
            <details className="party-more party-full">
              <summary>Agregar más detalles · opcional</summary>
              <div className="party-grid">
                <label className="party-full">
                  Información adicional
                  <textarea maxLength={700} name="notes" placeholder="Instagram, aclaraciones o datos que todavía estén por confirmar." rows={2} />
                </label>
              </div>
            </details>
          </div>
        </section>
        <div className="party-wizard-nav">
          <button className="party-back" id="party-prev" type="button" hidden={step === 0} onClick={() => setStep(step - 1)}>Atrás</button>
          <span id="party-step-count">{step + 1} de 4</span>
          <button className="party-submit" id="party-next" type="submit">{step === 3 ? "Revisar propuesta →" : "Continuar →"}</button>
        </div>
        <p className="party-wizard-note">La propuesta se envía por WhatsApp. Publicación sujeta a revisión.</p>
      </form>
      <section aria-live="polite" id="party-review" hidden={!preview}>
        <h3 tabIndex={-1}>Tu propuesta está preparada</h3>
        <p>Revisá el mensaje y confirmá su envío en WhatsApp.</p>
        <pre id="party-message-preview">{preview}</pre>
        <p id="party-material-reminder" hidden={choices.material_mode !== "whatsapp"}>Recordá adjuntar al menos un flyer o foto en WhatsApp.</p>
        <a id="party-whatsapp-link" rel="noopener noreferrer" target="_blank" href={preview ? buildWhatsAppUrl(publicContact.phone, preview) : undefined}
          onClick={() => { if (preview) measureWhatsApp("year_end_review", "fin_de_ano_2026"); }}>Abrir WhatsApp ↗</a>
        <p>
          <button className="party-back" type="button" onClick={() => { setPreview(""); setStep(3); }}>Volver y editar</button>
        </p>
      </section>
    </dialog>
  );
}
