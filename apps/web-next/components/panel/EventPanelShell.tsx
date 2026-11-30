"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, ChevronsUpDown, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from "lucide-react";
import { ApiError } from "@/lib/api";
import { getEventPanelMe, type EventPanelMeResponse } from "@/lib/eventPanel";
import { eventPanelLoginHref } from "@/lib/panelLogin";
import { supabase } from "@/lib/supabase";
import { EventPanelNav, eventSections } from "./EventPanelNav";
import { EventsWorkspace } from "./events/EventsWorkspace";
import "./events/events-panel.css";

type Subject = { userId: string; partition: string };
type View = { key: string; data?: EventPanelMeResponse; status?: number };
type Theme = "dark" | "light";
const themePreference = "tairet.events.panel.theme";

function discardPendingRequestIds() {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith("tairet.events.request.")) sessionStorage.removeItem(k);
  } catch { /* A browser can deny session storage. */ }
}

// This claim partitions the browser cache. The verified membership from /me grants access.
function sessionPartition(userId: string, jwt: string) {
  try {
    const body = JSON.parse(atob(jwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    if (typeof body.session_id === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(body.session_id)) return userId + ":" + body.session_id;
  } catch { /* The user ID still isolates opaque sessions. */ }
  return userId;
}

export function EventPanelShell({eventId,children}: {eventId: string; children: React.ReactNode}) {
  const path = usePathname();
  const router = useRouter();
  const [subject,setSubject] = React.useState<Subject | null | undefined>(undefined);
  const [state,setState] = React.useState<View | null>(null);
  const [attempt,retry] = React.useReducer(n => n + 1, 0);
  const [theme,setTheme] = React.useState<Theme>("dark");
  const [compact,setCompact] = React.useState(false);
  const [mobile,setMobile] = React.useState(false);
  const [account,setAccount] = React.useState(false);
  const [logoutError,setLogoutError] = React.useState(false);
  const previousPartition = React.useRef<string | null>(null);
  const menuButton = React.useRef<HTMLButtonElement>(null);
  const closeMenu = React.useRef<HTMLButtonElement>(null);
  const accountButton = React.useRef<HTMLButtonElement>(null);
  const rail = React.useRef<HTMLElement>(null);
  const restoreMenuFocus = React.useRef(false);
  const section = eventSections.find(s => path === "/panel/events/"+eventId+"/"+s.slug);
  const key = subject ? eventId+":"+subject.partition : "";
  const view = key && state?.key === key ? state : null;
  const context = view?.data;
  const role = context?.membership.role;
  const normalDestination = "/panel/events/"+eventId+"/"+(role==="owner" ? "summary" : "checkin");
  const closeNavigation = React.useCallback(() => { setMobile(false); setAccount(false); }, []);

  React.useEffect(() => {
    try { if (localStorage.getItem(themePreference)==="light") setTheme("light"); } catch { /* Storage is optional. */ }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session || event === "SIGNED_OUT") {
        discardPendingRequestIds();previousPartition.current=null;setSubject(null);setState(null);setAccount(false);setMobile(false);return;
      }
      const id=session.user.id;
      const partition=sessionPartition(id,session.access_token);
      if (previousPartition.current && previousPartition.current !== partition) discardPendingRequestIds();
      previousPartition.current=partition;
      setSubject(old => old?.partition===partition ? old : {userId:id,partition});
    });
    return () => data.subscription.unsubscribe();
  }, []);

  React.useEffect(() => {
    if (subject === null || view?.status===401) router.replace(eventPanelLoginHref(path+window.location.search));
  }, [subject,view?.status,path,router]);

  React.useEffect(() => {
    if (!key) return;
    let current=true;
    getEventPanelMe(eventId).then(data => { if (current) setState({key,data}); })
      .catch((err: unknown) => { if(current) setState({key,status:err instanceof ApiError ? err.status : 503}); });
    return () => { current=false; };
  }, [eventId,key,attempt]);

  React.useEffect(() => {
    if (context && !section && path === "/panel/events/"+eventId) router.replace(normalDestination);
  }, [path,section,context,router,eventId,normalDestination]);
  const dismissMenu = React.useCallback(() => {
    restoreMenuFocus.current = true;
    closeNavigation();
  }, [closeNavigation]);
  // The menu toggle can regain focus only after its container stops being inert.
  React.useLayoutEffect(() => {
    if (!mobile && restoreMenuFocus.current) {
      restoreMenuFocus.current = false;
      menuButton.current?.focus();
    }
  }, [mobile]);
  React.useEffect(() => { closeNavigation(); }, [path,closeNavigation]);
  React.useEffect(() => {
    if (!mobile && !account) return;
    if (mobile) closeMenu.current?.focus();
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (mobile) dismissMenu();
        else { setAccount(false); accountButton.current?.focus(); }
      } else if (mobile && e.key === "Tab" && rail.current) {
        const els=Array.from(rail.current.querySelectorAll<HTMLElement>("button,a[href]")).filter(el=>el.getClientRects().length);
        if (els.length && e.shiftKey && document.activeElement===els[0]) {e.preventDefault();els.at(-1)?.focus();}
        else if (els.length && !e.shiftKey && document.activeElement===els.at(-1)) {e.preventDefault();els[0].focus();}
      }
    }
    document.addEventListener("keydown",keys);
    return () => document.removeEventListener("keydown",keys);
  },[mobile,account,dismissMenu]);

  function choose(value:Theme) {
    setTheme(value);
    try {localStorage.setItem(themePreference,value);} catch { /* The current tab still changes theme. */ }
  }
  async function logout() {
    setLogoutError(false);
    try {
      const {error}=await supabase.auth.signOut({scope:"local"});
      if(error) throw error;
      setSubject(null);setState(null);router.replace("/panel/login");
    } catch {setLogoutError(true);}
  }
  const name=context?.membership.displayName?.trim() || (role==="owner" ? "Owner" : "Staff");
  const initials=(name.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0,2).map(n=>n[0]).join("").toUpperCase();
  return <div className="events-workspace ph-no-capture" data-sentry-block data-vertical="Events" data-theme={theme}>
    <div className={"t-frame"+(compact?" t-compact":"")+(mobile?" t-navopen":"")}>
      <a className="t-skip" href="#events-main">Saltar al contenido</a>
      {mobile && <button className="t-scrim" aria-label="Cerrar navegación" onClick={dismissMenu}/>}
      <aside className="t-side" id="events-navigation" ref={rail} aria-label="Navegación del evento">
        <div className="t-lockup"><span className="t-brand"><span className="brand-lockup-surface">
          <img className="official-lockup" src="/events-panel/tairet-lockup.png" width="1030" height="265" alt="TAIRET"/>
        </span><img className="official-mark" src="/tairet-mark.png" width="32" height="36" alt="TAIRET"/></span><span className="t-vert">Events</span>
          <button ref={closeMenu} className="t-icon t-onlymobile" aria-label="Cerrar menú" onClick={dismissMenu}><X size={18}/></button></div>
        {role && <EventPanelNav eventId={eventId} role={role} active={section?.slug ?? ""} onNavigate={closeNavigation}/>}
        {context && <div className="t-sidefoot">
          {account && <div className="events-account-menu"><button type="button" onClick={logout}><LogOut size={16}/>Cerrar sesión</button>
            {logoutError && <span role="alert">No se pudo cerrar la sesión. Volvé a intentarlo.</span>}</div>}
          <button ref={accountButton} className="t-account" type="button" aria-label={"Cuenta de "+name} aria-expanded={account} onClick={()=>setAccount(v=>!v)}>
            <span className="t-avatar">{initials}</span><span><strong>{name}</strong><small>{role==="owner"?"Owner":"Staff"} · Events</small></span><ChevronsUpDown size={14}/>
          </button></div>}
      </aside>
      <div className="t-mainwrap" aria-hidden={mobile || undefined} ref={node=>{if(node) node.inert=mobile;}}>
        <header className="t-header"><div>
          <button type="button" className="t-icon t-onlydesk" aria-label={compact?"Expandir navegación":"Contraer navegación"} aria-expanded={!compact} onClick={()=>setCompact(v=>!v)}>{compact?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button>
          <button ref={menuButton} type="button" className="t-icon t-onlymobile" aria-label="Abrir menú" aria-controls="events-navigation" aria-expanded={mobile} onClick={()=>setMobile(true)}><Menu size={19}/></button>
          <span className="t-crumb">Panel de Events</span><ChevronRight size={12}/><b>{section?.label ?? "Edición"}</b></div><div>
          <div className="t-theme-choices" aria-label="Tema de color"><button type="button" aria-pressed={theme==="light"} onClick={()=>choose("light")}><Sun size={14}/>Claro</button><button type="button" aria-pressed={theme==="dark"} onClick={()=>choose("dark")}><Moon size={14}/>Oscuro</button></div>
          <button type="button" className="t-icon t-theme-mobile" aria-label={theme==="dark"?"Cambiar a tema claro":"Cambiar a tema oscuro"} onClick={()=>choose(theme==="dark"?"light":"dark")}>{theme==="dark"?<Sun size={17}/>:<Moon size={17}/>}</button>
        </div></header>
        <main className="t-content" id="events-main" tabIndex={-1}>
          {!context ? (view?.status ? <div className="t-empty" role="alert"><h1>{view.status===403?"Acceso no autorizado":"No se pudo cargar la sesión del evento"}</h1><p>{view.status===403?"Tu cuenta no tiene acceso a esta edición.":"Revisá la conexión y volvé a intentarlo."}</p>
            {view.status===403?<Link href="/panel/login">Iniciar sesión</Link>:<button className="t-btn" onClick={()=>{setState(null);retry();}}>Reintentar</button>}</div> : <div className="t-note" role="status">Verificando sesión y edición…</div>)
          : section?.owner && role!=="owner" ? <div className="t-empty" role="alert"><h1>Acceso reservado al Owner</h1><p>Tu sesión permite consultar entradas, registrar ingresos y revisar la actividad de puerta.</p><Link href={normalDestination}>Ir a Check-in</Link></div>
          : <EventsWorkspace.Provider key={key+":"+role} value={{eventId, role:context.membership.role,event:context.event,operatorName:name,publicUrl:context.event.publicUrl,sessionKey:key+":"+role}}>{children}</EventsWorkspace.Provider>}
        </main>
      </div>
    </div>
  </div>;
}
