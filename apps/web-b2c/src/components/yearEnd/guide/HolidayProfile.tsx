import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type CSSProperties } from "react";
import { Link as RouteLink, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Root as Tabs, List as TabList, Trigger as Tab, Content as Panel } from "@radix-ui/react-tabs";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  Expand,
  Instagram,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Ticket,
  TicketCheck,
  Users,
  X,
  CalendarCheck,
  GlassWater,
  Wallet,
  Armchair,
  type LucideIcon,
} from "lucide-react";
import { buildPartyWhatsAppMessage } from "@/lib/whatsapp";
import { holidayArtists, holidayDateLabel as dateLabel, holidayDocument, localDateTime } from "@/lib/holidaySeo";
import { linkedVenues } from "@/lib/holidayVenues";
import { archivedParty } from "./calendar";
import { updatePageHead } from "@/lib/publicPageHead";
import { PublicLayout } from "../../prelaunch/PublicLayout";
import { measureParty, observeParty } from "../../prelaunch/analyticsRuntime";
import { EventLocationMap } from "../../event-profile/EventLocationMap";
import {
  parties,
  currentEntries,
  tablePickupNotice,
  upcomingSale,
  hasTables,
  freeAdmission,
  finished,
  useLocalTime,
  when,
  season as party,
  money,
  guidePath,
  type Holiday,
  type Table,
} from "./program";
import "../../event-profile/publicEventProfile.css";
import "./holiday-profile.css";

type PartyProps = { e: Holiday };
const desktop = matchMedia("(min-width:940px)");
function byWidth(change: () => void) {
  desktop.addEventListener("change", change);
  return () => desktop.removeEventListener("change", change);
}
const unit = (n: number, s: string) => n + " " + s + (n === 1 ? "" : "s");
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fullDate = (e: Holiday) => dateLabel(e, false);
const shortDay = (e: Holiday) =>
  dateLabel(e).replace(
    /, (\d+) de (\p{L}+) de (\d{4})/u,
    (_, d, m, y) => " " + d + " " + m.slice(0, 3) + " " + y,
  );
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'·]/g, "");

function Dialog({
  id,
  title,
  children,
  onClose,
}: {
  id: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <dialog
      className="r-dialog"
      ref={ref}
      id={id}
      aria-labelledby={id + "-heading"}
      onClose={onClose}
      onClick={(ev) => {
        if (ev.target === ref.current) ref.current?.close();
      }}
    >
      <div className="r-dialog-content">
        <div className="r-modal-head">
          <h2 id={id + "-heading"}>{title}</h2>
          <button
            type="button"
            aria-label="Cerrar"
            className="r-close"
            onClick={() => ref.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function goMap() {
  const target = document.querySelector<HTMLElement>(".ep-map-section");
  if (!target) return;
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({
    block: "start",
    behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "instant" : "smooth",
  });
}
function Details({ e, wide }: PartyProps & { wide: boolean }) {
  const view = useRef<HTMLDialogElement>(null);
  const titleSize = e.title.length > 23 ? "long" : e.title.length > 16 ? "medium" : "short";
  const name = (
    <div className="r-cover-caption" data-name={titleSize}>
      <p>
        {party(e)} · {e.city}
      </p>
      <h1 id="event-profile-title">{e.title}</h1>
    </div>
  );
  return (
    <section className="r-main" aria-labelledby="event-profile-title">
      <div className="ep-hero">
        <div className="d-art">
          <img {...{ fetchpriority: "high" }} width={e.width} height={e.height} src={e.art} alt={"Flyer de " + e.title} />
        </div>
        {wide ? (
          <button
            type="button"
            className="d-enlarge"
            aria-label="Ver portada completa"
            onClick={() => view.current?.showModal()}
          >
            <Expand size={17} />
          </button>
        ) : (
          name
        )}
      </div>
      {wide && name}
      <div className="r-facts">
        <div className="r-fact r-date">
          <CalendarDays />
          <time dateTime={localDateTime(e.date, e.start)}>
            <span className="r-long">{dateLabel(e)}</span>
            <span className="r-short">{shortDay(e)}</span>
          </time>
        </div>
        {e.start && (
          <div className="r-fact r-time">
            <Clock3 />
            <span>
              {e.start}
              {e.end ? " — " + e.end : ""}
            </span>
          </div>
        )}
        <button type="button" className="r-fact r-location" onClick={goMap}>
          <MapPin />
          <span>{e.place}</span>
          <ArrowDown size={14} />
        </button>
        {e.age && (
          <div className="r-fact r-age">
            <Users />
            <span>+{e.age} años{e.ageFromProfile && <small>Según el perfil</small>}</span>
          </div>
        )}
      </div>
      {wide && (
        <dialog
          ref={view}
          className="d-photo"
          aria-label={"Flyer de " + e.title}
          onClick={() => view.current?.close()}
        >
          <img src={e.art} alt={e.title} />
          <button type="button" aria-label="Cerrar portada">
            <X size={22} />
          </button>
        </dialog>
      )}
    </section>
  );
}
function Link({
  href,
  channel,
  children,
  secondary = false,
}: {
  href: string;
  channel: "party_instagram" | "party_whatsapp" | "party_tickets";
  children: ReactNode;
  secondary?: boolean;
}) {
  return (
    <a
      href={href}
      onClick={() => measureParty(channel)}
      target="_blank"
      rel="noopener noreferrer"
      className={secondary ? "r-secondary" : "ep-action"}
    >
      {children}
    </a>
  );
}
const isInstagram = (url: string) => url.startsWith("https://www.instagram.com/");

function Contact({
  id,
  label = "Consultar por WhatsApp",
  title = "Consulta por WhatsApp",
  message,
  url,
  secondary = false,
}: {
  id: string;
  label?: string;
  title?: string;
  message: string;
  url: string;
  secondary?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  if (!url) return null;
  const destination = new URL(url);
  const instagram = isInstagram(url);
  if (destination.hostname === "wa.me") destination.searchParams.set("text", message);
  else if (!instagram) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      area.current?.focus();
      area.current?.select();
    }
  }
  return (
    <div className="fn-contact">
      <button
        type="button"
        className={secondary ? "r-secondary" : "ep-action"}
        onClick={() => document.querySelector<HTMLDialogElement>("#" + id)?.showModal()}
      >
        {instagram ? "Consultar por Instagram" : label}
        {instagram ? <Instagram size={17} /> : <MessageCircle size={17} />}
      </button>
      <Dialog id={id} title={instagram ? "Consulta por Instagram" : title} onClose={() => setCopied(false)}>
        <label className="r-field">
          {instagram ? "Copiá el mensaje y envialo por Instagram" : "Mensaje para WhatsApp"}
          <textarea ref={area} readOnly value={message} rows={5} onFocus={(ev) => ev.target.select()} />
        </label>
        <Link href={destination.href} channel={instagram ? "party_instagram" : "party_whatsapp"}>
          {instagram ? "Abrir Instagram" : "Abrir WhatsApp"} <ArrowUpRight size={17} />
        </Link>
        <button className="fn-copy" onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "Copiado" : "Copiar mensaje"}
        </button>
      </Dialog>
    </div>
  );
}
function Choice({
  name,
  item,
  selected,
  choose,
  label,
  detail,
  price,
  basis,
  disabled = false,
}: {
  name: string;
  item: { id: string };
  selected: boolean;
  choose: () => void;
  label: string;
  detail?: string | null;
  price?: string | null;
  basis?: string | null;
  disabled?: boolean;
}) {
  return (
    <label className="r-choice" data-selected={selected} data-disabled={disabled}>
      <input
        type="radio"
        name={name}
        value={item.id}
        checked={selected}
        onChange={choose}
        disabled={disabled}
      />
      <span className="r-choice-mark" aria-hidden="true">
        {selected && <Check size={12} strokeWidth={3} />}
      </span>
      <span className="r-choice-name">
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      {price && (
        <span className="r-price">
          <strong>{price}</strong>
          {basis && <small>{basis}</small>}
        </span>
      )}
    </label>
  );
}
function Quantity({ n, update, subject }: { n: number; update: (n: number) => void; subject: string }) {
  const title = "Cantidad de " + subject;
  return (
    <div className="ep-quantity">
      <p className="ep-quantity-label">{title}</p>
      <div className="ep-stepper" role="group" aria-label={title}>
        <button
          type="button"
          aria-label={"Reducir " + subject}
          disabled={n <= 1}
          onClick={() => update(n - 1)}
        >
          <Minus size={16} />
        </button>
        <output aria-live="polite">{n}</output>
        <button type="button" aria-label={"Aumentar " + subject} onClick={() => update(n + 1)}>
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}
function Total({ n, price }: { n: number; price: number }) {
  return (
    <div className="ep-total">
      <span>Total estimado</span>
      <strong aria-live="polite">{money(n * price)}</strong>
    </div>
  );
}
function Notice({
  icon: Icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string | null;
}) {
  return (
    <div className="r-state">
      <span>
        <Icon size={22} />
      </span>
      <div>
        <h2>{title}</h2>
        {detail && <p>{detail}</p>}
      </div>
    </div>
  );
}
function Entries({ e, now }: PartyProps & { now: string }) {
  const list = currentEntries(e, now);
  const [id, setId] = useState<string | null>(null),
    [n, setN] = useState(1);
  // A deadline can pass while the WhatsApp confirmation is open.
  // Never substitute a different ticket for one the visitor selected.
  const t = id === null ? list[0] : list.find(row => row.id === id);
  if (e.doorAfterAdvance && !list.length) {
    return <Notice icon={Ticket} title="Venta en puerta" detail="Consultá el precio al ingresar." />;
  }
  if (e.mode === "libre") {
    const admission = freeAdmission(list);
    const form = list.find(row => row.price === 0 && row.url)?.url;
    return (
      <>
        <Notice icon={TicketCheck} title={admission.title} detail={admission.detail} />
        {form ? (
          <a className="ep-action" href={form} target="_blank" rel="noopener noreferrer">
            Anotarme en la lista <ArrowUpRight size={17} />
          </a>
        ) : !e.ask && (
          <button className="ep-action" onClick={goMap}>
            <MapPin size={17} />
            Ver ubicación
          </button>
        )}
        {e.ask && <Contact id="request-message" url={e.ask} secondary={!!form}
          message={buildPartyWhatsAppMessage(e, { kind: "admission", hasPrices: false })} />}
      </>
    );
  }
  const announcement = upcomingSale(e, now);
  if (e.mode === "whatsapp" && list.length && !announcement)
    return (
      <>
        <fieldset className="r-options">
          <legend className="sr-only">Tipo de entrada</legend>
          {list.map((r) => (
            <Choice
              key={r.id}
              item={r}
              name="ticket"
              label={r.label}
              detail={r.batch + (r.until ? " · Hasta el " + r.until.split("-").reverse().slice(0, 2).join("/") : "")}
              selected={t?.id === r.id}
              choose={() => {
                if (!t) setN(1);
                setId(r.id);
              }}
              price={r.price == null ? "A consultar" : money(r.price)}
              basis={r.price != null ? "Por entrada" : null}
            />
          ))}
        </fieldset>
        {t ? <>
          {"benefit" in t && typeof t.benefit === "string" && <p className="fn-missing">{t.benefit}</p>}
          <Quantity n={n} update={setN} subject="entradas" />
          {t.price != null && <Total n={n} price={t.price} />}
          <Contact
            id="ticket-message"
            url={t.url || e.entryUrl}
            label="Continuar por WhatsApp"
            title="Consulta de entradas"
            message={buildPartyWhatsAppMessage(e, {
              kind: "entrada", count: n, option: [t.label, t.batch].filter(Boolean).join(" · "),
            })}
          />
        </> : <p className="fn-missing" role="status">La tarifa venció. Elegí otra entrada.</p>}
      </>
    );
  const prices = list.filter((r) => r.price != null);
  return (
    <>
      {!!prices.length && (
        <dl className="r-price-list" aria-label="Entradas">
          {prices.map((r) => (
            <div key={r.id}>
              <dt>
                {r.label}
                {r.batch && (
                  <small>
                    {r.batch}
                    {r.until && !e.doorAfterAdvance && (r.untilTime ? " del " : " · Hasta el ") + r.until.split("-").reverse().slice(0, 2).join("/")}
                  </small>
                )}
              </dt>
              <dd>
                {r.price === 0 ? "Sin cargo" : money(r.price)}
                {r.maximum ? " – " + money(r.maximum) : ""}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {prices.some(r => r.reference) && <p className="fn-missing">Precios de referencia. Confirmá el importe final en {e.provider}.</p>}
      {prices.some(r => r.batch === "Hot Tickets") && <p className="fn-missing">Tarifas sujetas a disponibilidad.</p>}
      {announcement && <p className="fn-missing">{announcement}</p>}
      {e.doorAfterAdvance && t?.until && t.untilTime && (
        <p className="fn-missing">Hasta las {t.untilTime} del {when({ date: t.until })}. Después, solo en puerta.</p>
      )}
      {e.mode === "reservas" && e.ask && (
        <Contact
          id="reserve-message"
          url={e.ask}
          message={buildPartyWhatsAppMessage(e, { kind: "reservation" })}
        />
      )}
      {e.mode === "ticketera" && (
        <>
          {!prices.length && <p className="fn-missing">Consultá los precios en {e.provider}.</p>}
          <Link href={e.entryUrl} channel="party_tickets">
            Ir a {e.provider} <ArrowUpRight size={17} />
          </Link>
          {e.ask && !e.tableUrl && !e.tables.some(t => t.state !== "Agotado") && (
            <Contact id="request-message" url={e.ask} secondary
              message={buildPartyWhatsAppMessage(e, { kind: "admission", hasPrices: prices.length > 0 })} />
          )}
        </>
      )}
      {e.mode === "instagram" && (
        <Link href={e.entryUrl} channel="party_instagram">
          <Instagram size={17} />
          Pedir por Instagram <ArrowUpRight size={16} />
        </Link>
      )}
      {e.paymentNotice && <p className="fn-missing">{e.paymentNotice}</p>}
      {(e.mode === "consultas" || e.mode === "presencial") && (
        <Contact
          id="request-message"
          url={e.ask}
          message={buildPartyWhatsAppMessage(e, { kind: "admission", hasPrices: prices.length > 0 })}
        />
      )}
    </>
  );
}
function Contents({ t }: { t: Table }) {
  const pack = t.passes === "Incluidas" && t.tickets != null && t.tickets > 0;
  const label: Record<string, string> = {
    General: t.tickets === 1 ? " general" : " generales",
    Backstage: " Backstage",
    Unisex: " unisex",
    "Free Access": " Free Access",
  };
  const passLabel = label[t.ticketType] || "";
  const drinks = t.drinks && /^\d+ /.test(t.drinks) ? t.drinks.split(/,\s*(?=\d+ )| y (?=\d+ )/) : [];
  const content = !!(pack || t.credit || t.drinks || t.benefits);
  return (
    <>
      {t.passes === "Aparte" && (
        <p className="fn-separate">
          <Ticket size={17} />
          Entradas no incluidas
        </p>
      )}
      {content && (
        <section className="table-contents" aria-live="polite" aria-label={"Qué incluye " + t.name}>
          <div className="table-contents-title">
            <strong>Incluye por mesa</strong>
            {pack && (
              <span>
                <Ticket size={16} />
                {unit(t.tickets!, "entrada")}
                {passLabel}
              </span>
            )}
          </div>
          {t.credit != null && t.credit > 0 && (
            <p className="fn-benefit">
              <Wallet size={16} />
              <span>
                <strong>{money(t.credit)}</strong> en consumición
              </span>
            </p>
          )}
          {drinks.length > 0 ? (
            <ul
              className="table-drinks"
              style={{ "--drink-rows": Math.ceil(drinks.length / 2) } as CSSProperties}
            >
              {drinks.map((v, i) => (
                <li key={i}>
                  <span className="drink-count">
                    {v.split(" ")[0]}
                    <span>×</span>
                  </span>
                  <span>{capitalize(v.slice(v.indexOf(" ") + 1))}</span>
                </li>
              ))}
            </ul>
          ) : (
            t.drinks && (
              <p className="fn-benefit">
                <GlassWater size={16} />
                {t.drinks}
              </p>
            )
          )}
          {t.benefits && (
            <p className="fn-benefit">
              <Check size={16} />
              {t.benefits}
            </p>
          )}
        </section>
      )}
    </>
  );
}
function Tables({ e, now }: PartyProps & { now: string }) {
  const [id, setId] = useState<string | null>(null),
    [n, setN] = useState(1);
  const t = e.tables.find((r) => r.id === id) || e.tables.find((r) => r.state !== "Agotado");
  if (!t)
    return e.tables.length ? (
      <Notice icon={Armchair} title="Mesas agotadas" />
    ) : (
      <Contact
        id="reserve-message"
        label={e.mode === "reservas" ? "Consultar por WhatsApp" : "Consultar mesas por WhatsApp"}
        url={e.tableUrl}
        message={buildPartyWhatsAppMessage(e, { kind: e.mode === "reservas" ? "reservation" : "tables" })}
      />
    );
  const conditional = t.rule === "Según entradas";
  const pickup = tablePickupNotice(e, now);
  const externalPackage = e.mode === "ticketera" && !!t.primary && t.primary === e.entryUrl;
  const option = [t.name, t.sector && !norm(t.name).includes(norm(t.sector)) ? t.sector : null]
    .filter(Boolean)
    .join(" · ");
  // An Instagram inquiry can cover both tabs without authorizing reservations by phone.
  const tableContact = t.primary || (isInstagram(e.ask) ? e.ask : "");
  const message = isInstagram(t.primary)
    ? `Hola, quisiera consultar por ${unit(n, "mesa")} para ${e.title} del ${fullDate(e)}.\n${option}.\n¿Me confirman la disponibilidad y el total?`
    : buildPartyWhatsAppMessage(e, { kind: "mesa", count: n, option });
  return (
    <>
      {e.tableNotice && <p className="fn-missing">{e.tableNotice}</p>}
      {pickup && <p className="fn-missing">{pickup}</p>}
      {e.paymentNotice && <p className="fn-missing">{e.paymentNotice}</p>}
      <fieldset className="r-options">
        <legend className="sr-only">Elegí una mesa</legend>
        {e.tables.map((r) => {
          const disabled = r.state === "Agotado",
            cond = r.rule === "Según entradas";
          return (
            <Choice
              key={r.id}
              item={r}
              name="table"
              label={r.name}
              disabled={disabled}
              selected={t.id === r.id}
              choose={() => setId(r.id)}
              detail={disabled ? "Agotado" : [
                r.sector && !norm(r.name).includes(norm(r.sector)) ? r.sector : null,
                r.state,
              ].filter(Boolean).join(" · ")}
              price={disabled ? null : cond ? null : r.price != null ? money(r.price) : "A consultar"}
              basis="Por mesa"
            />
          );
        })}
      </fieldset>
      {conditional && t.other != null && (
        <dl className="r-price-list fn-rules">
          <div>
            <dt>Con {t.min} o más entradas</dt>
            <dd>{money(t.price)}</dd>
          </div>
          <div>
            <dt>Con menos de {t.min} entradas</dt>
            <dd>{money(t.other)}</dd>
          </div>
        </dl>
      )}
      <Contents t={t} />
      {externalPackage ? (
        <>
          <Link href={t.primary} channel="party_tickets">Ver mesa en {e.provider} <ArrowUpRight size={16} /></Link>
          <Contact id="table-message" url={e.ask} secondary
            message={buildPartyWhatsAppMessage(e, { kind: "package", option })} />
        </>
      ) : (
        <>
          <Quantity n={n} update={setN} subject="mesas" />
          {!conditional && t.price != null && <Total n={n} price={t.price} />}
          {t.secondary && (
            <Link href={t.secondary} channel={isInstagram(t.secondary) ? "party_instagram" : "party_tickets"}>
              {isInstagram(t.secondary) ? "Consultar por Instagram" : "Ver paquete en " + e.provider}
              <ArrowUpRight size={16} />
            </Link>
          )}
          <Contact
            id="table-message"
            title="Consulta de mesas"
            url={tableContact}
            message={message}
            secondary={!!t.secondary}
          />
        </>
      )}
    </>
  );
}
function Access({ e, now, ended }: PartyProps & { now: string; ended: boolean }) {
  const [tab, setTab] = useState("tickets");
  const et = e.entries.length > 0,
    mt = hasTables(e),
    both = et && mt;
  if (ended)
    return (
      <section id="access" className="ep-access" data-tab="closed" aria-label="Estado del evento">
        <Notice icon={CalendarCheck} title="Evento finalizado" />
      </section>
    );
  return (
    <section
      className="ep-access"
      id="access"
      aria-label="Acceso al evento"
      data-tab={both ? tab : et ? "tickets" : "tables"}
    >
      {both ? (
        <Tabs value={tab} onValueChange={setTab}>
          <TabList className="ep-tabs" aria-label="Tipo de acceso">
            <Tab className="ep-tab" value="tickets">
              <Ticket size={17} />
              Entradas
            </Tab>
            <Tab className="ep-tab" value="tables">
              <Users size={17} />
              Mesas
            </Tab>
          </TabList>
          <Panel className="ep-tabpanel" value="tickets" forceMount hidden={tab !== "tickets"}>
            <Entries e={e} now={now} />
          </Panel>
          <Panel className="ep-tabpanel" value="tables" forceMount hidden={tab !== "tables"}>
            <Tables e={e} now={now} />
          </Panel>
        </Tabs>
      ) : (
        <>
          <header className="ep-access-heading">
            <h2>{e.mode === "reservas" ? "Consultas y reservas" : mt ? "Mesas" : et ? "Entradas" : "Consultas"}</h2>
          </header>
          {mt ? <Tables e={e} now={now} /> : <Entries e={e} now={now} />}
        </>
      )}
    </section>
  );
}

function PartyContent({ e }: PartyProps) {
  useLayoutEffect(() => updatePageHead(holidayDocument(e)), [e]);
  const { venue, series } = linkedVenues(e);
  useLayoutEffect(() => observeParty(e.slug), [e.slug]);
  const location = useLocation();
  const navigate = useNavigate();
  const canReturn = location.state?.fromGuide === true && window.history.state?.idx > 0;
  const wide = useSyncExternalStore(byWidth, () => desktop.matches);
  const now = useLocalTime();
  const coordinates = { latitude: e.geo[0], longitude: e.geo[1] };
  return (
    <article
      className="event-profile fn-profile"
      aria-labelledby="event-profile-title"
      data-design={wide ? "A" : undefined}
      data-poster="true"
      data-portrait={wide || undefined}
      data-kind={e.mode}
      data-slug={e.slug}
      style={{ "--media-ratio": e.width / e.height } as CSSProperties}
    >
      <div className="ep-layout">
        <RouteLink
          className="dis-profile-back"
          to={guidePath}
          replace={!canReturn}
          onClick={(ev) => {
            if (canReturn && ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey) {
              ev.preventDefault();
              navigate(-1);
            }
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Atrás
        </RouteLink>
        <div className="r-body">
          <Details e={e} wide={wide} />
          <Access e={e} now={now} ended={archivedParty(e) || finished(e, now)} />
          <section className="r-description" aria-label="Acerca del evento">
            <p>{e.desc}</p>
            {holidayArtists(e).map((line) => <p key={line} className="fn-lineup">{line}</p>)}
            {e.services && <p>{e.services}</p>}
            {e.conditions && <p>{e.conditions}</p>}
            {venue && <p>
              <RouteLink to={venue.path}>Ver perfil de {venue.name}</RouteLink>
              {series && <> · <RouteLink to={series.path}>Ver perfil de {series.name}</RouteLink></>}
            </p>}
          </section>
        </div>
        <div className="ep-summary">
          <EventLocationMap
            onDirections={() => measureParty("party_directions")}
            venueName={e.place}
            address={e.address}
            city={e.city}
            coordinates={coordinates}
            pinLabel={e.geoRef === "Esquina de ingreso" ? "Ingreso a " + e.title : e.place}
          />
        </div>
      </div>
    </article>
  );
}

export default function HolidayProfile() {
  const { slug } = useParams();
  const e = parties.find((p) => p.slug === slug);
  if (!e) return <Navigate to={guidePath} replace />;
  return (
    <PublicLayout page="perfil" title={e.title}>
      <PartyContent key={e.id} e={e} />
    </PublicLayout>
  );
}
