"use client";

import type { BrowserQRCodeReader, IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { Camera, CameraOff, FileImage, Flashlight, QrCode, ScanLine } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type Status = "idle" | "opening" | "scanning" | "reading" | "paused";
interface Props {
  method:"camera"|"image";
  disabled:boolean;
  onBegin:()=>void;
  onRead:(text:string)=>Promise<void>;
  onFault:(title:string,message:string)=>void;
}

async function reader():Promise<BrowserQRCodeReader> {
  const {BrowserQRCodeReader}=await import("@zxing/browser");
  const hints=new Map<DecodeHintType,unknown>([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.QR_CODE]],[DecodeHintType.TRY_HARDER,true]]);
  return new BrowserQRCodeReader(hints,{delayBetweenScanSuccess:700,delayBetweenScanAttempts:250});
}

// Each activation owns its media stream. A pending permission or decoder cannot
// resurrect the camera, consume a token or report into another method/session.
export function EventCheckinScanner({method,disabled,onBegin,onRead,onFault}:Props) {
  const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),controls=useRef<IScannerControls|null>(null);
  const generation=useRef(0),fired=useRef(false),active=useRef(false);
  const [status,setStatus]=useState<Status>("idle"),[devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [cameraId,setCameraId]=useState(""),[torch,setTorch]=useState(false),[torchAvailable,setTorchAvailable]=useState(false);
  const release=useCallback(()=>{
    try { controls.current?.stop(); } catch { /* Stream tracks are released separately below. */ }
    controls.current=null;
    stream.current?.getTracks().forEach(t=>t.stop());
    stream.current=null;
    if(video.current)video.current.srcObject=null;
  },[]);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;generation.current++;release();};},[release]);

  async function consume(raw:string,g:number) {
    if(generation.current!==g||!active.current||fired.current)return;
    fired.current=true;
    setStatus("reading");
    release();
    setTorch(false);setTorchAvailable(false);
    try { await onRead(raw); }
    finally {if(active.current&&generation.current===g)setStatus("paused");}
  }
  async function start(id=cameraId) {
    if(disabled || ["opening","reading"].includes(status))return;
    const g=++generation.current;
    fired.current=false;release();onBegin();setStatus("opening");setTorch(false);setTorchAvailable(false);
    let opened:MediaStream|undefined;
    try {
      if(!navigator.mediaDevices?.getUserMedia)throw new Error("no_camera");
      opened=await navigator.mediaDevices.getUserMedia({audio:false,video:id?{deviceId:{exact:id}}:{facingMode:{ideal:"environment"}}});
      if(!active.current||generation.current!==g){opened.getTracks().forEach(t=>t.stop());return;}
      stream.current=opened;
      const track=opened.getVideoTracks()[0];
      setTorchAvailable(Boolean((track?.getCapabilities?.() as MediaTrackCapabilities & {torch?:boolean})?.torch));
      const detected=await navigator.mediaDevices.enumerateDevices();
      if(!active.current||generation.current!==g)return;
      setDevices(detected.filter(d=>d.kind==="videoinput"));
      setCameraId(track?.getSettings().deviceId??id);
      const engine=await reader();
      if(!active.current||generation.current!==g||!video.current)return;
      const handle=await engine.decodeFromStream(opened,video.current,result=>{
        if(result)void consume(result.getText(),g);
      });
      if(!active.current||generation.current!==g||fired.current){handle.stop();return;}
      controls.current=handle;setStatus("scanning");
    } catch(err) {
      opened?.getTracks().forEach(t=>t.stop());
      if(!active.current||generation.current!==g)return;
      release();setStatus("idle");
      const name=err instanceof Error?err.name:"";
      onFault(name==="NotAllowedError"?"Permiso de cámara denegado":"Cámara no disponible",
        name==="NotAllowedError"?"Revisá el permiso del navegador o elegí otro método.":"Elegí una imagen del QR o buscá la entrada por sus datos.");
    }
  }
  async function image(file:File) {
    if(disabled||status==="reading")return;
    const g=++generation.current;fired.current=false;onBegin();setStatus("reading");
    const url=URL.createObjectURL(file);
    try {
      const engine=await reader();const decoded=await engine.decodeFromImageUrl(url);
      if(active.current&&generation.current===g)await consume(decoded.getText(),g);
    } catch {
      if(active.current&&generation.current===g){setStatus("paused");onFault("QR ilegible","No se pudo leer un QR en esta imagen. Elegí otra imagen o buscá la entrada.");}
    } finally {URL.revokeObjectURL(url);}
  }
  async function switchTorch(){
    const track=stream.current?.getVideoTracks()[0],g=generation.current;if(!track)return;
    try {
      await track.applyConstraints({advanced:[{torch:!torch} as MediaTrackConstraintSet]});
      if(active.current&&generation.current===g)setTorch(!torch);
    }catch{if(active.current&&generation.current===g){setTorchAvailable(false);onFault("Linterna no disponible","La cámara no pudo cambiar la iluminación.");}}
  }
  if(method==="image")return <div className="gate-reader"><div className="gate-image">
    <FileImage size={28}/><h3>Leer una imagen del QR</h3><p>Seleccioná un archivo que contenga el código de la entrada.</p>
    <label className="gate-file t-btn"><FileImage size={16}/>{status==="reading"?"Leyendo imagen…":"Seleccionar imagen"}
      <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Leer QR desde una imagen" disabled={disabled||status==="reading"}
        onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void image(f);}}/></label>
    </div><p className="gate-help">La lectura de un QR válido solicita el registro del ingreso.</p></div>;
  return <div className="gate-reader">
    <div className="gate-viewfinder"><video aria-label="Vista previa de cámara para escanear QR" ref={video} muted playsInline autoPlay hidden={status!=="scanning"}/>
      <div className="gate-frame" aria-hidden="true"><i/><i/><i/><i/>{status!=="scanning"&&<QrCode size={31}/>}</div>
      <small>{status==="opening"?"Solicitando cámara…":status==="scanning"?"Cámara activa":status==="reading"?"Validando…":status==="paused"?"Lectura en pausa":"Cámara apagada"}</small></div>
    <div className="t-actions">
      {!["opening","scanning","reading"].includes(status)&&<button type="button" className="t-btn primary" disabled={disabled} onClick={()=>void start()}>
        {status==="paused"?<ScanLine size={16}/>:<Camera size={16}/>} {status==="paused"?"Escanear otro":"Activar cámara"}</button>}
      {(status==="opening"||status==="scanning")&&<button type="button" className="t-btn" onClick={()=>{generation.current++;release();setStatus("idle");setTorchAvailable(false);}}><CameraOff size={16}/>Detener cámara</button>}
      {devices.length>1&&status==="scanning"&&<select aria-label="Cambiar cámara" value={cameraId} onChange={e=>void start(e.target.value)}>
        {devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||"Cámara "+(i+1)}</option>)}</select>}
      {torchAvailable&&status==="scanning"&&<button type="button" aria-pressed={torch} className="t-btn" onClick={()=>void switchTorch()}><Flashlight size={16}/>Linterna</button>}
    </div><p className="gate-help">Apuntá al QR de una entrada. La cámara se detiene después de la lectura.</p>
  </div>;
}
