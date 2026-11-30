import * as XLSX from "xlsx";
import type { SalesExport } from "../schemas/eventsPanelCommerce";
import type { OwnerOperationalEntry } from "../schemas/eventsPanelOperationalReads";

type Cell = string | number | null;
export class WorkbookCellLimitError extends Error {
  constructor() { super("export_cell_exceeds_32767"); }
}

// Excel preserves only 15 significant digits. Longer monetary integers stay exact as text.
function exactInteger(value: string): Cell {
  return value.length <= 15 ? Number(value) : value;
}

function sheet(headings: string[], rows: Cell[][]): XLSX.WorkSheet {
  if (rows.some(row => row.some(cell => typeof cell === "string" && cell.length > 32767))) {
    throw new WorkbookCellLimitError();
  }
  // aoa_to_sheet writes strings as literal string cells (including leading =, +, -, @ and zeros).
  // No cell formulas, hyperlinks or filenames are generated from user data.
  return XLSX.utils.aoa_to_sheet([headings, ...rows]);
}
function file(book: XLSX.WorkBook): Buffer {
  return XLSX.write(book, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer;
}

export function salesWorkbook({ orders, totals }: SalesExport): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet([
    "Referencia", "Creación", "Pago", "Nombre comprador", "Apellido comprador", "Documento comprador", "Correo comprador",
    "Estado orden", "Clasificación pago", "Emisión", "Correo", "Moneda", "Total de la compra", "Subtotal de ítems filtrados",
    "Bruto reconocido atribuible", "Unidades filtradas", "Accesos esperados filtrados", "Accesos emitidos",
    "Accesos usados", "Accesos anulados", "Última entrega", "Origen de la última entrega",
  ], orders.map(o => [o.publicRef, o.createdAt, o.paidAt, o.buyer.firstName, o.buyer.lastName, o.buyer.document, o.buyer.email,
    o.orderStatus, o.paymentClass, o.issuanceStatus, o.emailStatus, o.currency, exactInteger(o.orderTotalGs), exactInteger(o.filteredSubtotalGs),
    exactInteger(o.recognizedGrossGs), exactInteger(o.units), exactInteger(o.expectedEntries), exactInteger(o.issuedEntries),
    exactInteger(o.usedEntries), exactInteger(o.voidedEntries), o.latestDeliveryStatus, o.latestDeliveryOrigin])), "Órdenes");
  XLSX.utils.book_append_sheet(book, sheet([
    "Referencia", "Producto", "Tanda", "Nombre histórico", "Unidades", "Precio unitario PYG", "Subtotal PYG", "Entradas por unidad", "Accesos esperados",
  ], orders.flatMap(o => o.items.map(i => [o.publicRef,i.productCode,i.batchCode,i.name,exactInteger(i.quantity),exactInteger(i.unitPriceGs),
    exactInteger(i.subtotalGs),exactInteger(i.entriesPerUnit),exactInteger(i.expectedEntries)]))), "Ítems");
  XLSX.utils.book_append_sheet(book, sheet(["Compras reconocidas","Bruto reconocido PYG","Subtotal de ítems reconocidos PYG",
    "Unidades vendidas","Accesos vendidos"], [[totals.paidOrders,totals.grossGs,totals.filteredItemSubtotalGs,
    totals.soldUnits,totals.soldAccesses].map(exactInteger)]), "Totales");
  return file(book);
}

export function entriesWorkbook(entries: OwnerOperationalEntry[]): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,sheet([
    "Referencia de compra","Entrada","Producto","Tanda","Tipo histórico","Fecha de acceso","Nombre comprador","Apellido comprador",
    "Documento comprador","Nombre registrado en entrada","Apellido registrado en entrada","Documento registrado en entrada",
    "Estado entrada","Estado check-in","Primer uso","Método",
    "Fecha de emisión","Correo comprador","Celular comprador","Correo registrado en entrada","Celular registrado en entrada",
  ], entries.map(e => [e.orderPublicRef,e.entryId,e.productCode,e.batchCode,e.ticketLabel,e.accessDate,
    e.buyer.name,e.buyer.lastName,e.buyer.document,e.registered.name,e.registered.lastName,e.registered.document,
    e.issueStatus,e.checkInStatus,e.checkedInAt,e.firstUseMethod,e.issuedAt,e.buyer.email,e.buyer.phone,
    e.registered.email,e.registered.phone])), "Entradas");
  return file(book);
}
