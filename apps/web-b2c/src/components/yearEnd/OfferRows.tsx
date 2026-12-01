import { useRef, useState } from "react";

type Kind = "ticket" | "table";
type Field = { key: string; label: string; type?: "number" | "select"; optional?: boolean; min?: number };
const fields: Record<Kind, Field[]> = {
  ticket: [
    { key: "name", label: "Nombre / tanda" }, { key: "price", label: "Precio (₲)", type: "number" },
    { key: "qty", label: "Cantidad · opcional", type: "number", min: 1, optional: true },
    { key: "details", label: "Incluye / vigencia · opcional", optional: true },
  ],
  table: [
    { key: "name", label: "Nombre de la mesa" }, { key: "price", label: "Precio total (₲)", type: "number" },
    { key: "people", label: "Personas por mesa", type: "number", min: 1 },
    { key: "qty", label: "Cantidad de mesas", type: "number", min: 1 },
    { key: "admission", label: "¿Incluye entradas?", type: "select" },
    { key: "credit", label: "Consumo incluido (₲) · opcional", type: "number", optional: true },
    { key: "includes", label: "Bebidas y otros incluidos", optional: true },
  ],
};

export function OfferRows({ kind, disabled }: { kind: Kind; disabled: boolean }) {
  const [keys, setKeys] = useState([0]);
  const sequence = useRef(1);
  function remove(id: number) {
    setKeys(keys.length === 1 ? [sequence.current++] : keys.filter(key => key !== id));
  }
  return <>
    <div id={kind + "-rows"}>
      {keys.map((id, index) => <div className="party-repeat-row" key={id} data-kind={kind}>
        <div className="party-repeat-head">
          <span>{kind === "ticket" ? "Entrada" : "Mesa"} {index + 1}</span>
          <button className="party-remove" type="button" onClick={() => remove(id)}>{keys.length === 1 ? "Limpiar" : "Quitar"}</button>
        </div>
        <div className="party-grid">
          {fields[kind].map(field => <label key={field.key}>{field.label}
            {field.type === "select" ? <select data-field={field.key} required disabled={disabled}>
              <option value="">Elegí</option><option>Sí</option><option>No</option><option>Por confirmar</option>
            </select> : <input data-field={field.key} disabled={disabled} required={!field.optional}
              maxLength={250} type={field.type || "text"} min={field.type === "number" ? field.min ?? 0 : undefined}
              step={field.type === "number" ? 1 : undefined} />}
          </label>)}
        </div>
      </div>)}
    </div>
    <button className="party-add" type="button" disabled={keys.length >= 12} onClick={() => setKeys([...keys, sequence.current++])}>
      {kind === "ticket" ? "+ Agregar otra tanda" : "+ Agregar otro tipo de mesa"}
    </button>
  </>;
}
