"use client";

import {useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from "react";
import {gs, numberText, type OrganizerSummary} from "@/lib/eventsOrganizerCommerce";
import {TicketMark} from "./commerceUi";

export function scalePart(value: bigint, total: bigint) {
  return total > 0n ? Number((value * 10000n) / total) / 100 : 0;
}

const tones = ["sky", "lav", "peach", "mint"];
const strokes = [
  {light:"#457293", dark:"#a2c9ec", dash:"", style:"solid"},
  {light:"#8463a0", dark:"#ceb3e0", dash:"7 4", style:"dashed"},
  {light:"#966337", dark:"#e4b48c", dash:"2 4", style:"dotted"},
] as const;

export function calendarLabel(day: string) {
  return new Intl.DateTimeFormat("es-PY", {day:"numeric",month:"short",timeZone:"UTC"})
    .format(new Date(day + "T12:00:00Z")).replace(/\.$/, "");
}

// The prototype targets about 3.5 intervals. Keep the grid and numeric labels exact,
// including monetary values that do not fit into a JavaScript Number.
function axisStep(maximum: bigint) {
  const max = maximum > 0n ? maximum : 1n;
  let base = 10n ** BigInt(max.toString().length - 1);
  if (base >= 10n && 2n * max < 7n * base) base /= 10n;
  const sizes = [base, 2n * base, ...(base >= 10n ? [5n * base / 2n] : []), 5n * base, 10n * base];
  return sizes.find(step => 2n * max <= 7n * step) ?? sizes[sizes.length - 1];
}
function axisLabel(value: bigint, money: boolean) {
  if (!money || value < 1000n) return numberText(value.toString());
  const million = value >= 1000000n, unit = million ? 1000000n : 1000n;
  const hundredths = (value * 100n + unit / 2n) / unit;
  const fraction = (hundredths % 100n).toString().padStart(2, "0").replace(/0+$/, "");
  return numberText((hundredths / 100n).toString()) + (fraction ? "," + fraction : "") + (million ? " M" : " mil");
}

export function SalesChart({summary, fromDay, toDay, trend=false}: {summary:OrganizerSummary; fromDay?:string; toDay?:string; trend?:boolean}) {
  const [money,setMoney] = useState(false), [running,setRunning] = useState(false), [hover,setHover] = useState<string|null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const [width,setWidth] = useState(650);
  const id = useId().replace(/:/g,"");
  useLayoutEffect(() => {
    const node = plot.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(220, Math.round(node.getBoundingClientRect().width)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const chart = useMemo(() => {
    const observed = summary.daily.map(row => row.date);
    let days = observed;
    if (observed.length) {
      const utc = (day:string) => Date.parse(day+"T00:00:00Z");
      let first = utc(fromDay ?? observed[0]), last = utc(toDay ?? observed[observed.length-1]);
      if (last-first > 366*86400000) {
        // For a long selection retain the original bounded treatment of observed dates.
        first=utc(observed[0]); last=utc(observed[observed.length-1]);
      }
      const interval=(last-first)/86400000;
      if (interval>=0 && interval<=366) days=Array.from({length:interval+1},(_,i)=>new Date(first+i*86400000).toISOString().slice(0,10));
    }
    const buckets = new Map<string,Map<string,bigint>>(), labels = new Map<string,string>();
    if (trend) {
      for (const row of summary.productDaily) {
        const key = row.productCode ?? "sin-código";
        labels.set(key, row.name);
        if (!buckets.has(key)) buckets.set(key, new Map());
        buckets.get(key)!.set(row.date, BigInt(money ? row.grossGs : row.units));
      }
      // An eligible product can have zero recognized sales throughout this selection.
      // Keep observed snapshots and alternately named batches grouped by their actual product code.
      for (const offer of summary.availability) {
        const key=offer.productCode;
        if (key && !buckets.has(key)) { buckets.set(key,new Map()); labels.set(key,offer.name); }
      }
    } else {
      const key = money ? "Ingresos" : "Compras";
      labels.set(key,key);
      buckets.set(key, new Map(summary.daily.map(row => [row.date, BigInt(money ? row.grossGs : row.orders)])));
    }
    const sameLabel = new Set<string>(), seen = new Set<string>();
    for (const label of labels.values()) { if (seen.has(label)) sameLabel.add(label); seen.add(label); }
    const series = [...buckets].map(([key,values]) => {
      let sum = 0n;
      const label = labels.get(key)!;
      return {key, label:sameLabel.has(label) ? label+" · "+key : label, values:days.map(day => {
        const value = values.get(day) ?? 0n;
        sum += value;
        return running ? sum : value;
      })};
    });
    let maximum = 0n;
    for (const line of series) for (const value of line.values) if (value > maximum) maximum = value;
    return {days, series, maximum};
  }, [summary,fromDay,toDay,trend,money,running]);

  const {days, series, maximum} = chart;
  const picked = Math.max(0, hover && days.includes(hover) ? days.indexOf(hover) : days.length-1);
  const format = (value:bigint) => money ? gs(value.toString()) : numberText(value.toString());
  const step = axisStep(maximum), topValue = maximum ? (maximum + step - 1n) / step * step : step;
  const ticks = Array.from({length:Number(topValue / step) + 1}, (_,i) => step * BigInt(i));
  const height = trend ? 197 : 186, top=25, bottom=height-34;
  const left = width < 380 ? 38 : 48, right = width - (width < 380 ? 19 : 28), drawable=right-left;
  const x = (i:number) => days.length === 1 ? left + drawable/2 : left + i*drawable / Math.max(days.length-1,1);
  const y = (value:bigint) => bottom - (bottom-top)*scalePart(value,topValue)/100;
  const hitHalf = Math.max(14, drawable / Math.max(days.length-1,1)/2);
  const title = trend ? "Tendencia por tipo de entrada" : "Evolución comercial";
  const stroke = (j:number) => strokes[trend ? j % strokes.length : 1];
  const pointLabel = (i:number) => [calendarLabel(days[i]), ...series.map(s=>s.label+" "+format(s.values[i]))].join(" · ");
  const xLabelSpacing = Math.max(1, Math.ceil(days.length / (width > 440 ? 8 : 4)));

  return <section className={"t-card analysis-chart"+(trend?" trend-panel":"")} aria-label={title}>
    <div className="t-blockhead"><div><h2>{title}</h2><p>{trend ? money?"Ingresos reconocidos por producto":"Unidades comerciales vendidas por producto" :
      running?"Acumulado desde el inicio del período":"Totales por fecha de pago"}</p></div>
      <div className="t-seg" role="group" aria-label={"Métrica de "+(trend?"tendencia":"evolución")}>
        {[trend?"Unidades":"Compras","Ingresos"].map((name,i)=><button type="button" key={name} aria-pressed={money===!!i} onClick={()=>setMoney(!!i)}>{name}</button>)}
      </div></div>
    <div className="plot-bar"><span>{money?"Guaraníes (₲)":trend?"Unidades vendidas":"Compras reconocidas"}</span>
      <div className="plot-aggregation" role="group" aria-label={"Agregación de "+(trend?"tendencia":"evolución")}>
        {["Diario","Acumulado"].map((name,i)=><button type="button" key={name} aria-pressed={running===!!i} onClick={()=>setRunning(!!i)}>{name}</button>)}
      </div></div>
    <div className="plot-box" ref={plot}>{!days.length ? <p className="t-note">Sin ventas reconocidas en el período seleccionado.</p> :
      <svg className="number-plot" viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="group" aria-label={trend?"Series de unidades o ingresos por tipo":"Gráfico de compras o ingresos"}>
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--lav)" stopOpacity=".24"/>
          <stop offset="100%" stopColor="var(--lav)" stopOpacity=".015"/></linearGradient></defs>
        {ticks.map(t=><g key={t.toString()}><line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeDasharray={t?"3 4":undefined}/>
          <text x={left-7} y={y(t)+4} textAnchor="end">{axisLabel(t,money)}</text></g>)}
        <line x1={x(picked)} x2={x(picked)} y1={top-8} y2={bottom} className="plot-guide"/>
        {series.map((s,j)=>{
          const points="M"+s.values.map((v,i)=>x(i)+","+y(v)).join(" L");
          return <g key={s.key} className="plot-series" style={{"--plot-light":stroke(j).light,"--plot-dark":stroke(j).dark} as CSSProperties}>
            {!trend&&<path d={points+" L"+x(days.length-1)+","+bottom+" L"+x(0)+","+bottom+" Z"} fill={"url(#"+id+")"}/>}
            <path d={points} fill="none" stroke="currentColor" strokeWidth="2.7" strokeDasharray={trend?stroke(j).dash:undefined} strokeLinejoin="round" strokeLinecap="round"/>
            {s.values.map((v,i)=><g key={days[i]}><circle cx={x(i)} cy={y(v)} r={i===picked?4.8:3.1} fill="currentColor" stroke="var(--card)" strokeWidth="1.4"/>
              {!trend&&(i===picked||i===0||i===days.length-1||width>450&&i%xLabelSpacing===0)&&
                <text className="plot-point-value" x={x(i)} y={y(v)-9} textAnchor="middle">{axisLabel(v,money)}</text>}</g>)}
          </g>;
        })}
        {days.map((day,i)=><g className="plot-hit" key={day} role="button" tabIndex={i===picked?0:-1} aria-label={pointLabel(i)}
          onMouseEnter={()=>setHover(day)} onFocus={()=>setHover(day)} onClick={()=>setHover(day)} onKeyDown={ev=>{
            if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();setHover(day);}
            if(ev.key==="ArrowLeft"||ev.key==="ArrowRight"){ev.preventDefault();const target=ev.key==="ArrowLeft"?ev.currentTarget.previousElementSibling:ev.currentTarget.nextElementSibling;
              if(target?.classList.contains("plot-hit"))(target as SVGElement).focus();}
          }}>
          <title>{pointLabel(i)}</title>
          <rect x={Math.max(left-9,x(i)-hitHalf)} y={top-15} width={Math.max(1,Math.min(right+10,x(i)+hitHalf)-Math.max(left-9,x(i)-hitHalf))} height={height-top+9} fill="transparent"/>
          {(i%xLabelSpacing===0||i===days.length-1)&&<text x={x(i)} y={height-10} textAnchor="middle">{calendarLabel(day)}</text>}
        </g>)}
      </svg>}</div>
    {!!days.length&&<><div className="plot-readout"><strong>{calendarLabel(days[picked])}</strong>{series.map((s,j)=>
      <span key={s.key} className="plot-legend" style={{"--plot-light":stroke(j).light,"--plot-dark":stroke(j).dark,"--stroke-style":trend?stroke(j).style:"solid"} as CSSProperties}>
        <i/>{s.label} <b>{format(s.values[picked])}</b></span>)}</div>
      <details className="plot-values"><summary>Ver valores por fecha</summary><div className="plot-table-scroll"><table><thead><tr><th>Fecha</th>
        {series.map(s=><th key={s.key}>{s.label}{money?" (₲)":""}</th>)}</tr></thead><tbody>{days.map((day,i)=><tr key={day}><th scope="row"><time dateTime={day}>{calendarLabel(day)}</time></th>
          {series.map(s=><td key={s.key}>{format(s.values[i])}</td>)}</tr>)}</tbody></table></div></details></>}
  </section>;
}

export function CommercialDistribution({data}:{data:OrganizerSummary["distribution"]}) {
  const [by,setBy]=useState<"product"|"batch">("product");
  const grouped=new Map<string,{name:string;code:string|null;count:bigint}>();
  for(const row of data) {
    const key=by==="product"?(row.productCode??row.ticketTypeId):row.ticketTypeId;
    const label=by==="product"?row.name:(row.batchCode??"Sin tanda");
    const prior=grouped.get(key);
    grouped.set(key,{name:prior?.name??label,code:row.productCode,count:(prior?.count??0n)+BigInt(row.accesses)});
  }
  const list=[...grouped].sort((a,b)=>a[1].count>b[1].count?-1:a[1].count<b[1].count?1:a[0].localeCompare(b[0]));
  const total=list.reduce((sum,r)=>sum+r[1].count,0n);
  const names=new Map<string,number>();
  for(const [,r] of list) names.set(r.name,(names.get(r.name)??0)+1);
  return <section className="t-card"><div className="t-blockhead"><div><h2>Accesos vendidos</h2><p>Distribución del período</p></div>
    <div className="t-seg" aria-label="Distribución comercial" role="group">{(["product","batch"] as const).map(mode=><button type="button" key={mode} aria-pressed={by===mode} onClick={()=>setBy(mode)}>{mode==="product"?"Producto":"Tanda"}</button>)}</div></div>
    <div className="ev-distribution">{list.map(([id,g],i)=><div key={id}><TicketMark tone={tones[i%tones.length]}/><section><div>
      <b>{g.name}{names.get(g.name)!>1&&g.code?" · "+g.code:""}</b><span>{numberText(g.count.toString())} <small>· {scalePart(g.count,total).toLocaleString("es-PY",{maximumFractionDigits:1})}%</small></span></div>
      <div className={"ev-meter "+tones[i%tones.length]}><i style={{width:scalePart(g.count,total)+"%"}}/></div></section></div>)}</div>
    {!list.length&&<p className="t-note">Sin accesos vendidos en el período seleccionado.</p>}</section>;
}
