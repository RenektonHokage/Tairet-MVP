"use client";

import {useId,useMemo,useState, type CSSProperties} from "react";
import {gs,numberText,type OrganizerSummary} from "@/lib/eventsOrganizerCommerce";

export function scalePart(value:bigint,total:bigint) {
  return total>0n ? Number((value*10000n)/total)/100 : 0;
}
import styles from "./organizerCommerce.module.css";
import {TicketMark} from "./commerceUi";

const tones=["sky","lav","peach","mint"];
const colors=[["#217a95","#67d2ea"],["#6951a8","#be9ff5"],["#a65328","#f1b995"],["#22765d","#78d8ae"],["#667634","#d1dc8a"]];
function dayLabel(day:string){const [,m,d]=day.split("-");return d+"/"+m;}

// Keep exact series for readouts and XLSX. Ratios alone become bounded drawing coordinates.
export function SalesChart({summary,trend=false}:{summary:OrganizerSummary;trend?:boolean}) {
  const [money,setMoney]=useState(false),[running,setRunning]=useState(false),[hover,setHover]=useState<string|null>(null);
  const id=useId().replace(/:/g,"");
  const chart=useMemo(()=>{
    const observed=summary.daily.map(d=>d.date);
    let days=[...observed];
    if(observed.length>1){
      const min=Date.parse(observed[0]+"T00:00:00Z"),max=Date.parse(observed[observed.length-1]+"T00:00:00Z");
      if((max-min)/86400000<=366) days=Array.from({length:Math.round((max-min)/86400000)+1},(_,i)=>new Date(min+i*86400000).toISOString().slice(0,10));
    }
    const buckets=new Map<string,Map<string,bigint>>(),labels=new Map<string,string>();
    if(trend){
      for(const row of summary.productDaily) {
        const product=row.productCode ?? "sin-código";
        labels.set(product,row.name+" · "+product);
        if(!buckets.has(product)) buckets.set(product,new Map());
        buckets.get(product)!.set(row.date,BigInt(money?row.grossGs:row.units));
      }
    }else{
      const key=money?"Ingresos":"Compras";labels.set(key,key);
      buckets.set(key,new Map(summary.daily.map(d=>[d.date,BigInt(money?d.grossGs:d.orders)])));
    }
    const series=[...buckets].map(([key,values])=>{
      let sum=0n;
      return {key,label:labels.get(key)!,values:days.map(day=>{const v=values.get(day)??0n;sum+=v;return running?sum:v;})};
    });
    let max=1n;for(const s of series) for(const value of s.values) if(value>max)max=value;
    return {days,series,max};
  },[summary,trend,money,running]);
  const {series,days,max}=chart, picked=Math.max(0,hover && days.includes(hover)?days.indexOf(hover):days.length-1);
  const fmt=(v:bigint)=>money?gs(v.toString()):numberText(v.toString());
  const left=70,top=20,right=618,bottom=157;const px=(i:number)=>days.length===1?(left+right)/2:left+(right-left)*i/Math.max(1,days.length-1);
  const py=(v:bigint)=>bottom-(bottom-top)*scalePart(v,max)/100;
  const title=trend?"Tendencia por tipo de entrada":"Evolución comercial";
  return <section className="t-card analysis-chart" aria-label={title}>
    <div className="t-blockhead"><div><h2>{title}</h2><p>{trend?(money?"Ingresos reconocidos por producto":"Unidades comerciales vendidas por producto"):
      running?"Acumulado desde el inicio del período":"Totales por fecha de pago"}</p></div>
      <div className="t-seg" role="group" aria-label={"Métrica de "+title}>{[trend?"Unidades":"Compras","Ingresos"].map((m,i)=>
        <button type="button" key={m} aria-pressed={money===!!i} onClick={()=>setMoney(!!i)}>{m}</button>)}</div></div>
    <div className="plot-bar"><span>{money?"Guaraníes (₲)":trend?"Unidades vendidas":"Compras reconocidas"}</span>
    <div className="plot-aggregation" role="group" aria-label={"Agregación de "+title}>{["Diario","Acumulado"].map((m,i)=>
      <button type="button" key={m} aria-pressed={running===!!i} onClick={()=>setRunning(!!i)}>{m}</button>)}</div></div>
    {!days.length?<p className="t-note">Sin ventas reconocidas en el período seleccionado.</p>:<>
    <div className="plot-box"><svg viewBox="0 0 642 188" className="number-plot" role="img" aria-label={title+". Fechas y valores disponibles en la tabla."}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor="var(--lav)" stopOpacity=".32"/><stop offset="100%" stopColor="var(--lav)" stopOpacity=".01"/></linearGradient></defs>
      {[...new Set([0n,max/3n,2n*max/3n,max])].map(value=><g key={String(value)}>
        <line x1={left} x2={right} y1={py(value)} y2={py(value)} stroke="var(--line)" strokeDasharray="3 4"/>
        <text x={left-6} y={py(value)+4} textAnchor="end">{new Intl.NumberFormat("es-PY",{notation:"compact"}).format(value)}</text></g>)}
      <line className="plot-guide" x1={px(picked)} x2={px(picked)} y1={top} y2={bottom}/>
      {series.map((s,j)=>{const points=s.values.map((v,i)=>px(i)+","+py(v)).join(" L");
        return <g key={s.key} className="plot-series" style={{"--plot-light":colors[j%colors.length][0],"--plot-dark":colors[j%colors.length][1]} as CSSProperties}>
        {!trend && <path d={"M"+points+" L"+px(days.length-1)+","+bottom+" L"+px(0)+","+bottom+" Z"} fill={"url(#"+id+")"}/>}
        <path d={"M"+points} fill="none" stroke="currentColor" strokeWidth="2.7" strokeDasharray={trend&&j%3!==0?(j%3===1?"6 3":"2 3"):undefined} strokeLinejoin="round" strokeLinecap="round"/>
        {days.map((day,i)=><circle key={day} cx={px(i)} cy={py(s.values[i])} r={i===picked?4.8:2.4} fill="currentColor" stroke="var(--card)" strokeWidth="1"/>)}</g>})}
      {days.map((day,i)=><g className="plot-hit" key={day} tabIndex={i===picked?0:-1} role="button"
        aria-label={day+" "+series.map(s=>s.label+" "+fmt(s.values[i])).join(", ")}
        onFocus={()=>setHover(day)} onMouseEnter={()=>setHover(day)} onClick={()=>setHover(day)}
        onKeyDown={ev=>{if(ev.key==="ArrowLeft"||ev.key==="ArrowRight"){ev.preventDefault();const target=ev.key==="ArrowLeft"?ev.currentTarget.previousElementSibling:ev.currentTarget.nextElementSibling;
          if(target?.classList.contains("plot-hit"))(target as SVGElement).focus();}}}>
        <rect x={Math.max(left-5,px(i)-(right-left)/Math.max(1,days.length-1)/2)} y={top-6}
          width={Math.max(2,Math.min(right+5,px(i)+(right-left)/Math.max(1,days.length-1)/2)-Math.max(left-5,px(i)-(right-left)/Math.max(1,days.length-1)/2))} height={bottom-top+18} fill="transparent"/>
        {(i===0||i===days.length-1||i%Math.max(1,Math.ceil(days.length/6))===0)&&<text x={px(i)} y={bottom+20} textAnchor="middle">{dayLabel(day)}</text>}
      </g>)}
    </svg></div>
    <div className="plot-readout"><b>{days[picked]}</b> {series.map(s=><span key={s.key}>{s.label} <strong>{fmt(s.values[picked])}</strong></span>)}</div>
    {trend&&<div className={styles.chartLegend} aria-label="Productos de la tendencia">{series.map((s,j)=><span key={s.key}>
      <i aria-hidden="true" style={{color:colors[j%colors.length][1],borderTopStyle:j%3===1?"dashed":j%3===2?"dotted":"solid"}}/>
      {s.label}</span>)}</div>}
    <details className="plot-values"><summary>Ver valores por fecha</summary><div className="plot-table-scroll"><table className="t-table"><thead><tr><th>Fecha</th>
      {series.map(s=><th key={s.key}>{s.label}</th>)}</tr></thead><tbody>{days.map((d,i)=><tr key={d}><td>{d}</td>{series.map(s=><td key={s.key}>{fmt(s.values[i])}</td>)}</tr>)}</tbody></table></div></details>
    </>}
  </section>;
}

export function CommercialDistribution({data}:{data:OrganizerSummary["distribution"]}) {
  const [by,setBy]=useState<"product"|"batch">("product");
  const grouped=new Map<string,{label:string;count:bigint}>();
  for(const row of data) {
    const key=by==="product"?(row.productCode??row.ticketTypeId):row.ticketTypeId;
    const label=by==="product"?row.name+" · "+(row.productCode??"Sin código"):row.name+" · "+(row.batchCode??"Sin tanda");
    const old=grouped.get(key);grouped.set(key,{label,count:(old?.count??0n)+BigInt(row.accesses)});
  }
  const list=[...grouped].sort((a,b)=>a[1].count>b[1].count?-1:a[1].count<b[1].count?1:a[0].localeCompare(b[0]));
  const total=list.reduce((sum,r)=>sum+r[1].count,0n);
  return <section className="t-card"><div className="t-blockhead"><div><h2>Accesos vendidos</h2><p>Distribución del período</p></div>
    <div className="t-seg" aria-label="Distribución por" role="group">{(["product","batch"] as const).map(mode=><button type="button" key={mode} aria-pressed={by===mode} onClick={()=>setBy(mode)}>{mode==="product"?"Producto":"Tanda"}</button>)}</div></div>
    <div className="ev-distribution">{list.map(([id,g],i)=><div key={id}><TicketMark tone={tones[i%tones.length]}/><section><div><b>{g.label}</b><span>{numberText(g.count.toString())} <small>· {scalePart(g.count,total).toLocaleString("es-PY",{maximumFractionDigits:1})}%</small></span></div>
      <div className={"ev-meter "+tones[i%tones.length]}><i style={{width:scalePart(g.count,total)+"%"}}/></div></section></div>)}</div>
    {!list.length&&<p className="t-note">Sin accesos vendidos en el período seleccionado.</p>}</section>;
}
