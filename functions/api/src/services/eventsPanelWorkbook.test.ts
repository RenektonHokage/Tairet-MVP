import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { salesExportSchema } from "../schemas/eventsPanelCommerce";
import { salesWorkbook, WorkbookCellLimitError } from "./eventsPanelWorkbook";

test("Excel preserves large PYG, zero-prefixed IDs, and literal formula-like text", () => {
  const id = "ee2cc6ea-d253-4df2-80f6-ad83a2a4c4a3";
  const big = "9007199254740993";
  const payload = salesExportSchema.parse({
    orders: [{
      orderId:id, publicRef:"acc_"+"a".repeat(32), orderSource:"electronic_checkout",
      createdAt:"2026-11-27T20:00:00Z",paidAt:"2026-11-27T20:01:00Z",orderStatus:"paid",paymentClass:"recognized",
      buyer:{firstName:"=1+1",lastName:"+1+1",document:"000123",email:"fixture@example.invalid",phone:"000"},
      issuanceStatus:"complete",emailStatus:"sent",currency:"PYG",orderTotalGs:big,filteredSubtotalGs:big,
      recognizedGrossGs:big,units:"1",expectedEntries:"2",issuedEntries:"2",usedEntries:"0",voidedEntries:"0",
      latestDeliveryStatus:"accepted",latestDeliveryOrigin:"first",items:[{orderItemId:id,ticketTypeId:id,name:"@SUM(1)",productCode:"A",batchCode:"B",
        quantity:"1",unitPriceGs:big,entriesPerUnit:"2",subtotalGs:big,expectedEntries:"2",matchesFilter:true}],
    }],totals:{paidOrders:"1",grossGs:big,filteredItemSubtotalGs:big,soldUnits:"1",soldAccesses:"2"},
  });
  const book = XLSX.read(salesWorkbook(payload),{type:"buffer"});
  const orders=book.Sheets["Órdenes"], items=book.Sheets["Ítems"];
  for(const [cell,value] of [[orders.D2,"=1+1"],[orders.E2,"+1+1"],[orders.F2,"000123"],[orders.M2,big],
    [items.D2,"@SUM(1)"],[items.G2,big],[book.Sheets.Totales.B2,big]] as const) {
    assert.equal(cell.t,"s");assert.equal(cell.v,value);assert.equal(cell.f,undefined);assert.equal(cell.l,undefined);
  }
  assert.equal(items.E2.t,"n");assert.equal(items.E2.v,1);
  const columns=XLSX.utils.sheet_to_json<string[]>(items,{header:1})[0];
  assert(!columns.some(s=>/token|qr|bank|bancard/i.test(s)));
  payload.orders[0].buyer.firstName = "x".repeat(32767);
  const maxCell = XLSX.read(salesWorkbook(payload), {type:"buffer"}).Sheets["Órdenes"].D2;
  assert.equal(maxCell.v.length, 32767);
  payload.orders[0].buyer.firstName += "x";
  assert.throws(() => salesWorkbook(payload), WorkbookCellLimitError);
});
