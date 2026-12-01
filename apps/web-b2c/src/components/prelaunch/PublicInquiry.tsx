import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { measureWhatsApp } from "./analyticsRuntime";
import { proposals, type VenueDraft, type TableRate, type ProposalField, type ProposalType } from "./proposals";

import { publicContact } from "./publicContact";
const steps = ["Sobre tu propuesta", "Contacto y permisos", "Revisá tu consulta"];

function Question({ field, value, change }: {
  field: ProposalField; value?: string | string[]; change: (answer: string | string[]) => void;
}) {
  const id = "inquiry-" + field.name;
  if (field.kind === "multiple") {
    const selected = Array.isArray(value) ? value : [];
    function toggle(option: string, checked: boolean) {
      if (!checked) change(selected.filter(item => item !== option));
      else if (option === field.exclusive) change([option]);
      else change([...selected.filter(item => item !== field.exclusive), option]);
    }
    return <fieldset className="choice-set">
      <legend>{field.label}</legend><p className="field-hint">Podés marcar varias opciones.</p>
      <div className="choice-grid">{field.options?.map((option, i) =>
        <label className="choice-item" key={option}>
          <input type="checkbox" name={field.name} checked={selected.includes(option)} value={option}
            required={field.required && !selected.length && i === 0} onChange={e => toggle(option, e.target.checked)} />
          {option}
        </label>)}</div>
    </fieldset>;
  }
  return <div className="proposal-field">
    <label htmlFor={id}>{field.label}</label>
    {field.kind === "select" ? <select id={id} name={field.name} value={value ?? ""} required={field.required} onChange={e => change(e.target.value)}>
      <option value="">Elegí una opción</option>{field.options?.map(option => <option key={option}>{option}</option>)}
    </select> : <input id={id} name={field.name} type={field.kind === "date" ? "date" : "text"} value={value ?? ""}
      required={field.required} maxLength={220} pattern={field.required ? ".*\\S.*" : undefined}
      aria-describedby={field.hint ? id + "-hint" : undefined} onChange={e => change(e.target.value)} />}
    {field.hint && <p className="field-hint" id={id + "-hint"}>{field.hint}</p>}
  </div>;
}

type SummaryRow = [string, string];
function ReviewSection({ title, rows, edit }: { title: string; rows: SummaryRow[]; edit: () => void }) {
  return <section className="review-section">
    <div><h3>{title}</h3><button type="button" onClick={edit} aria-label={"Editar " + title.toLowerCase()}>Editar</button></div>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}

const firstRate = { id: 1, name: "", price: "" };
const guaranies = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });

function TableRates({ rates, onChange, skipped, onSkip }: {
  rates: TableRate[]; onChange: (rows: TableRate[]) => void; skipped: boolean; onSkip: (skip: boolean) => void;
}) {
  function update(id: number, field: "name" | "price", value: string) {
    onChange(rates.map(row => row.id === id ? { ...row, [field]: value } : row));
  }
  return <fieldset className="table-rates">
    <legend>Precios de mesas</legend>
    <label className="permission"><input type="checkbox" checked={skipped} onChange={e => onSkip(e.target.checked)} />Omitir por ahora</label>
    {!skipped && <>
      <p className="field-hint">Indicá el precio total en guaraníes. Podés dejar el nombre en blanco.</p>
      {rates.map((row, i) => <fieldset className="rate-row" key={row.id}>
        <legend>Mesa {i + 1}</legend>
        <div className="inquiry-pair">
          <label>Nombre de la mesa<input type="text" value={row.name} maxLength={80} onChange={e => update(row.id, "name", e.target.value)} /></label>
          <label>Precio total (Gs.)<input type="text" inputMode="numeric" value={row.price} required maxLength={17}
            pattern="[0-9]+|[0-9]{1,3}([.][0-9]{3})+" title="Ingresá un importe entero, por ejemplo 150000 o 150.000."
            onChange={e => update(row.id, "price", e.target.value)} /></label>
        </div>
        {rates.length > 1 && <button className="rate-remove" type="button" onClick={() => onChange(rates.filter(item => item.id !== row.id))}
          aria-label={"Quitar mesa " + (i + 1)}>Quitar mesa</button>}
      </fieldset>)}
      <button className="tf-btn secondary" type="button" onClick={() => onChange([...rates, { ...firstRate, id: rates[rates.length - 1].id + 1 }])}>Agregar otra mesa</button>
    </>}
  </fieldset>;
}

export function VenueInquiry({ type, draft, onDraft }: { type: ProposalType; draft?: VenueDraft; onDraft: (next: VenueDraft) => void }) {
  const answers = draft?.answers ?? {};
  const rates = draft?.rates.length ? draft.rates : [firstRate];
  const hasTables = type === "discoteca" && (answers.tables === "Sí" || answers.tables === "Según la fecha");
  const proposal = proposals[type];
  const [step, setStep] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const aboutForm = useRef<HTMLFormElement>(null);
  const contactForm = useRef<HTMLFormElement>(null);
  const lastEntry = useRef<{ key: string; from?: string; step: number }>();
  const from = location.state?.wizardFrom;
  const requested = location.state?.wizardStep;
  const requestedStep: number = requested === 1 || requested === 2 ? requested : 0;
  const editingReview = location.state?.editingReview === true;
  const { pathname, search } = location;

  // History holds the step only. Check the in-memory draft again on Back, Forward and reload.
  useLayoutEffect(() => {
    let allowed = requestedStep;
    if (allowed > 0 && !aboutForm.current?.checkValidity()) allowed = 0;
    else if (allowed === 2 && !contactForm.current?.checkValidity()) allowed = 1;
    setStep(allowed);
    if (allowed === requestedStep) {
      lastEntry.current = { key: location.key, from, step: allowed };
      return;
    }
    // Return to the invalid form's original entry instead of duplicating it in history.
    const previous = lastEntry.current;
    if (previous && previous.step === allowed && previous.key === from) navigate(-1);
    else if (previous && previous.step === allowed && previous.from === location.key) navigate(1);
    else navigate({ pathname, search }, { replace: true, state: { wizardStep: allowed } });
  }, [location.key, from, requestedStep, navigate, pathname, search]);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (step === lastStep.current) return;
    lastStep.current = step;
    stepHeading.current?.focus({ preventScroll: true });
    stepHeading.current?.closest("section")?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [step]);

  function change(name: string, value: string | string[]) {
    const next = { ...answers, [name]: value };
    for (const field of proposal.fields) {
      if (field.when && !field.when(next)) delete next[field.name];
    }
    if (!next.material) {
      delete next.rights;
      delete next.social;
      delete next.ads;
    }
    const keepRates = next.tables === "Sí" || next.tables === "Según la fecha";
    if (!keepRates) delete next.skipRates;
    onDraft({ answers: next, rates: keepRates ? rates : [] });
  }
  function answer(name: string) {
    const value = answers[name];
    return Array.isArray(value) ? value.join(", ") : (value ?? "").trim();
  }
  const visibleFields = proposal.fields.filter(field => !field.when || field.when(answers));
  const proposalRows: SummaryRow[] = [[proposal.nameLabel, answer("venue")], ["Ciudad", answer("city")]];
  for (const field of visibleFields) {
    const value = answer(field.name);
    if (field.kind === "date") proposalRows.push([field.label, value ? value.split("-").reverse().join("/") : "Por confirmar"]);
    else if (value) proposalRows.push([field.summary ?? field.label, value]);
  }
  if (step === 2 && hasTables && !answers.skipRates) {
    const prices = rates.filter(row => row.price).map((row, i) => {
      const amount = row.price.replaceAll(".", "");
      return (row.name.trim() || "Mesa " + (i + 1)) + " — Gs. " + guaranies.format(BigInt(amount));
    });
    if (prices.length) proposalRows.push(["Precios de mesas", prices.join("\n")]);
  }
  const contactRows: SummaryRow[] = [["Nombre y cargo", answer("person")]];
  if (answer("instagram")) contactRows.push(["Instagram", answer("instagram")]);
  if (answer("message")) contactRows.push(["Consulta", answer("message")]);
  contactRows.push(["Términos y representación", "Acepto los términos, conozco la política de privacidad y represento esta propuesta."]);
  if (answers.material) contactRows.push(["Material", "Declaro que tengo los derechos y autorizo la publicación en la ficha, con ajustes de tamaño y recorte."],
    ["Difusión en redes", answers.social ? "Sí" : "No"], ["Uso en anuncios", answers.ads ? "Sí" : "No"]);
  contactRows.push(["Recibir novedades", answers.news ? "Sí" : "No"]);
  const message = ["Hola, TAIRET. Quiero consultar por una incorporación.", "Propuesta: " + proposal.category,
    ...[...proposalRows, ...contactRows].map(([label, value]) => label + ": " + value)].join("\n");

  const field = (spec: ProposalField) => <Question key={spec.name} field={spec} value={answers[spec.name]} change={v => change(spec.name, v)} />;
  function permission(name: string, text: ReactNode, required = false) {
    return <label className="permission"><input type="checkbox" name={name} checked={Boolean(answers[name])} required={required}
      onChange={e => change(name, e.target.checked ? "sí" : "")} /><span>{text}</span></label>;
  }
  function goToStep(index: number, editReview = false) {
    navigate({ pathname, search }, { state: { wizardStep: index, wizardFrom: location.key, editingReview: editReview } });
  }
  function advance(e: FormEvent) {
    e.preventDefault();
    if (editingReview) navigate(-1);
    else goToStep(step + 1);
  }
  function edit(index: number) { goToStep(index, true); }

  return <section className="public-inquiry venue-steps" aria-label="Solicitud de incorporación">
    <div className="step-indicator"><span>Paso {step + 1} de 3</span><div aria-hidden="true">
      {steps.map((name, i) => <i key={name} className={i <= step ? "filled" : ""} />)}
    </div></div>
    <h2 ref={stepHeading} tabIndex={-1}>{steps[step]}</h2>
    <form hidden={step !== 0} ref={aboutForm} onSubmit={advance}>
        <div className="inquiry-pair">{field({ name: "venue", label: proposal.nameLabel, required: true })}{field({ name: "city", label: "Ciudad", required: true })}</div>
        {visibleFields.map(field)}
        {hasTables && <TableRates rates={rates} onChange={rows => onDraft({ answers, rates: rows })} skipped={Boolean(answers.skipRates)}
          onSkip={skip => change("skipRates", skip ? "sí" : "")} />}
      <div className="step-actions"><button className="tf-btn" type="submit">
        {editingReview ? "Volver al resumen" : "Continuar"} <ArrowRight size={16} aria-hidden="true" />
      </button></div>
    </form>
    <form hidden={step !== 1} ref={contactForm} onSubmit={advance}>
        {field({ name: "person", label: "Tu nombre y cargo", required: true })}
        <label>Usuario de Instagram<input type="text" name="instagram" placeholder="@tulocal" maxLength={120}
          value={answers.instagram ?? ""} onChange={e => change("instagram", e.target.value)} /></label>
        <label>¿Qué necesitás?<textarea name="message" rows={3} maxLength={1000}
          value={answers.message ?? ""} onChange={e => change("message", e.target.value)} /></label>
        {permission("terms", <>Leí y acepto los <Link target="_blank" rel="noopener noreferrer" to="/legal/terminos-condiciones">Términos y condiciones</Link> y conozco la <Link target="_blank" rel="noopener noreferrer" to="/legal/politica-privacidad">Política de privacidad</Link>.</>, true)}
        {permission("representative", "Estoy autorizado para representar al local o evento.", true)}
        {permission("material", "También quiero compartir fotos, logo o flyer.")}
        {answers.material && <fieldset><legend>Permisos sobre el material</legend>
          {permission("rights", "Tengo los derechos y autorizo su publicación en la ficha, con ajustes de tamaño y recorte.", true)}
          {permission("social", "Autorizo además su difusión en redes de TAIRET.")}
          {permission("ads", "Autorizo además su uso en anuncios de esta propuesta.")}
        </fieldset>}
        {permission("news", "Quiero recibir novedades por este canal.")}
      <div className="step-actions">
        {!editingReview && <button type="button" className="tf-btn secondary" onClick={() => navigate(-1)}>Atrás</button>}
        <button className="tf-btn" type="submit">{editingReview ? "Volver al resumen" : "Revisar mi consulta"} <ArrowRight size={16} aria-hidden="true" /></button>
      </div>
    </form>
    {step === 2 && <>
      <ReviewSection title="Sobre tu propuesta" rows={proposalRows} edit={() => edit(0)} />
      <ReviewSection title="Contacto y permisos" rows={contactRows} edit={() => edit(1)} />
      <p className="field-hint">WhatsApp se abrirá con estos datos. Vos confirmás el envío a TAIRET · {publicContact.phone}.</p>
      <a className="tf-btn" href={buildWhatsAppUrl(publicContact.phone, message)} onClick={() => measureWhatsApp("local_review", "local")} target="_blank" rel="noopener noreferrer">Abrir WhatsApp <ArrowRight size={16} aria-hidden="true" /></a>
    </>}
  </section>;
}

export function ContactInquiry() {
  const [message, setMessage] = useState("");
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (message) reviewTitle.current?.focus(); }, [message]);
  function review(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const note = form.elements.namedItem("message") as HTMLTextAreaElement;
    note.value = note.value.trim();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    setMessage(["Hola, TAIRET. Tengo una consulta.", "Nombre: " + String(data.get("person")).trim(),
      "Motivo: " + data.get("reason"), "Consulta: " + note.value].join("\n"));
  }
  return <section className="public-inquiry" aria-label="Consulta de contacto">
    <form hidden={Boolean(message)} onSubmit={review}>
      <h2>Prepará tu consulta.</h2>
      <label>Tu nombre<input id="contact-name" type="text" name="person" maxLength={120} pattern={".*\\S.*"} required /></label>
      <label><span id="inquiry-reason">Motivo</span><select aria-labelledby="inquiry-reason" name="reason" required defaultValue="">
        <option value="">Elegí un motivo</option><option>Una publicación</option><option>Locales y organizadores</option><option>Privacidad y autorizaciones</option><option>Otra consulta</option>
      </select></label>
      <label>¿Qué necesitás?<textarea name="message" rows={4} maxLength={1000} required /></label>
      <p>Podés revisar y editar el mensaje antes de enviarlo desde WhatsApp.</p>
      <button ref={submitButton} className="tf-btn" type="submit">Revisar mi consulta</button>
    </form>
    {message && <div className="inquiry-review">
      <h2 ref={reviewTitle} tabIndex={-1}>Revisá tu mensaje.</h2>
      <p>Destino: TAIRET · {publicContact.phone}. El envío se confirma en WhatsApp.</p>
      <pre>{message}</pre><div className="tf-actions">
        <a className="tf-btn" href={buildWhatsAppUrl(publicContact.phone, message)} onClick={() => measureWhatsApp("contact_page", "general")} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>
        <button className="tf-btn secondary" onClick={() => { setMessage(""); requestAnimationFrame(() => submitButton.current?.focus()); }}>Volver y editar</button>
      </div>
    </div>}
  </section>;
}
