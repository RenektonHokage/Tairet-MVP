import { useId, useRef, useState, type MutableRefObject } from "react";
import { ArrowUpRight, Check, Copy, Expand, MapPin, Minus, Navigation, Plus, X } from "lucide-react";
import { useMapCamera, type SavedCamera } from "../discovery/useMapCamera";
import { MapCredits } from "../discovery/map/MapCredits";
import { projectPosition, mapWidth, mapHeight } from "../discovery/map/projection";
import { useVectorBasemap } from "../discovery/map/useVectorBasemap";
import { buildGoogleMapsDirectionsUrl } from "../../lib/geocode";
import "./event-location.css";

interface Place {
  onDirections?: () => void;
  pinLabel?: string;
  venueName: string;
  address: string;
  city?: string;
  coordinates: { latitude: number; longitude: number } | null;
}

function MapSurface({ place, point, cameraMemory, close }: {
  place: Place;
  point: { x: number; y: number };
  cameraMemory: MutableRefObject<SavedCamera>;
  close?: () => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const atlas = useVectorBasemap(surface);
  const camera = useMapCamera(surface, plane, {
    left: point.x, right: point.x, top: point.y, bottom: point.y,
  }, point.x + "," + point.y, cameraMemory, atlas.draw);
  return <div ref={surface} className="dis-map-surface ep-map-canvas" tabIndex={0} role="region" aria-label={"Mapa de " + place.venueName}>
    <canvas ref={atlas.canvas} className="dis-vector-map" data-state={atlas.status} aria-hidden="true"/>
    <div ref={plane} className="dis-map-plane">
      {atlas.status === "ready" && <div className="dis-pin-anchor" style={{ transform: "translate3d(calc(" + point.x + "px * var(--map-scale,1)),calc(" + point.y + "px * var(--map-scale,1)),0)" }}>
        <div className="ep-map-pin" role="img" aria-label={"Ubicación de " + place.venueName}>
          <MapPin size={22} aria-hidden="true"/>
          <span aria-hidden="true">{place.pinLabel ?? place.venueName}</span>
        </div>
      </div>}
    </div>
    {atlas.status === "loading" && <p className="dis-map-status" role="status">Cargando mapa…</p>}
    {atlas.status === "error" && <div className="ep-map-fallback" role="status"><p>No pudimos cargar el mapa del evento.</p><button type="button" onClick={atlas.retry}>Reintentar</button></div>}
    {atlas.status === "ready" && <>
      <div className="dis-map-zoom">
        <button type="button" aria-label="Acercar mapa" onClick={() => camera.current.zoom(1.2)}><Plus size={17}/></button>
        <button type="button" aria-label="Alejar mapa" onClick={() => camera.current.zoom(1 / 1.2)}><Minus size={17}/></button>
      </div>
      <MapCredits ready/>
    </>}
    {close && <button type="button" className="ep-map-expand" onClick={close} aria-label="Cerrar mapa ampliado" autoFocus>
      <X size={17}/>
    </button>}
  </div>;
}

export function EventLocationMap(place: Place) {
  const { coordinates, venueName, address, city } = place;
  const heading = useId();
  const full = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const memory = useRef<SavedCamera>(null);
  const [expanded, setExpanded] = useState(false);
  const [copy, setCopy] = useState<"idle" | "done" | "manual">("idle");
  const point = coordinates && Math.abs(coordinates.latitude) < 85.05112878
    ? projectPosition(coordinates.latitude, coordinates.longitude) : null;
  const covered = point && point.x >= 0 && point.x < mapWidth && point.y >= 0 && point.y < mapHeight;
  const directions = buildGoogleMapsDirectionsUrl({
    coords: coordinates ? [coordinates.longitude, coordinates.latitude] : undefined,
    venueName, address, city,
  });
  const addressText = [address, city].filter(Boolean).join(", ");
  async function copyAddress() {
    try { await navigator.clipboard.writeText(addressText); setCopy("done"); }
    catch { setCopy("manual"); }
  }
  function enlarge() {
    setExpanded(true);
    full.current?.showModal();
  }
  function restoreFocus() {
    setExpanded(false);
    expandButton.current?.focus({ preventScroll: true });
  }
  return <section className="ep-map-section" aria-labelledby={heading}>
    <div className="ep-map-header">
      <div><h2 id={heading}>{venueName}</h2>{addressText && <p className="ep-map-address">{addressText}</p>}</div>
      <div className="ep-map-actions">
        {(coordinates || addressText) && <a href={directions} onClick={place.onDirections} target="_blank" rel="noopener noreferrer"><Navigation size={16}/>Cómo llegar<ArrowUpRight size={14}/></a>}
        {addressText && <button type="button" onClick={copyAddress}>{copy === "done" ? <Check size={15}/> : <Copy size={15}/>}<span aria-live="polite">{copy === "done" ? "Dirección copiada" : "Copiar dirección"}</span></button>}
      </div>
    </div>
    {copy === "manual" && <label className="ep-copy-manual">Seleccioná la dirección para copiarla<input readOnly autoFocus value={addressText} onFocus={e => e.target.select()}/></label>}
    <div className="ep-map-frame">
      {covered && point ? !expanded && <MapSurface place={place} point={point} cameraMemory={memory}/>
        : <p className="ep-map-fallback">{coordinates ? "Esta ubicación queda fuera de la cobertura del plano local." : "El evento todavía no tiene coordenadas publicadas."}</p>}
      {covered && <button ref={expandButton} type="button" className="ep-map-expand" onClick={enlarge} aria-label="Ampliar mapa"><Expand size={17}/></button>}
    </div>
    <dialog ref={full} className="ep-map-dialog" aria-label={"Mapa ampliado de " + venueName} onClose={restoreFocus}>
      {expanded && covered && point && <MapSurface place={place} point={point} cameraMemory={memory} close={() => full.current?.close()}/>}
    </dialog>
  </section>;
}
