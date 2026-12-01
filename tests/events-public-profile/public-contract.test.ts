import assert from "node:assert/strict";
import { test } from "node:test";
import { createEventsCatalogReader } from "../../functions/api/src/services/eventsCatalog";
import { eventProfileEditorialInput, projectEventProfile } from "../../functions/api/src/schemas/eventPublicProfile";
import { parseEventCatalog, readEventCatalog, readEventProfile } from "../../apps/web-b2c/src/lib/eventsCatalog";
import { parseEventPublicProfile, publicEventCoverUrl } from "../../apps/web-b2c/src/lib/eventPublicProfile";
type CatalogClient = Parameters<typeof createEventsCatalogReader>[0];

const eventId = "7ef2d585-c097-4ac1-9663-130234c8f1ff";
const productId = "09eaf8a3-3149-448b-8641-c3f241ff1522";
const endAt = "2030-03-02T06:00:00+00:00";
const mesa = { id:"terraza", name:"Terraza", capacity:6, priceGs:150000, priceBasis:"table",
  benefits:["Acceso a la terraza"], conditions:["Consultar al organizador"] };
const fields = { coordinates:{latitude:-25.30,longitude:-57.59}, tags:["Al aire libre"],
  agePolicyLabel:"21 años", conditions:["Presentar identificación"], contactWhatsapp:"+12025550146", tables:[mesa] };

test("editorial privada validable, proyección explícita y contrato estricto del navegador", () => {
  assert(eventProfileEditorialInput.safeParse(fields).success);
  assert(!eventProfileEditorialInput.safeParse({...fields, other:"private"}).success);
  const profile = projectEventProfile({endAt, editorial:{...fields, other:"private"}});
  assert.deepEqual(profile, {state:"available", endAt,...fields});
  assert.deepEqual(parseEventPublicProfile(profile), profile);
  assert.equal(parseEventPublicProfile({...profile, other:"private"}).state,"unavailable");
  assert.equal(projectEventProfile({endAt,editorial:null}).state,"absent");
  assert.equal(projectEventProfile({endAt,editorial:false}).state,"partial");
  assert.equal(projectEventProfile({endAt}).state,"unavailable");
});

test("datos inválidos se distinguen de ausencia sin publicar contactos privados o mesas ambiguas", () => {
  const invalid = {...fields, coordinates:{latitude:91, longitude:0},contactWhatsapp:"https://wa.me/unsafe",
    conditions:["<img>"],tables:[{...mesa, name:"Primera copia"},{...mesa, name:"Segunda copia"},
      {...mesa,id:"invalida",capacity:0},{...mesa,id:"suplemento",priceBasis:null},
      {...mesa,id:"rotura",priceGs:Number.MAX_SAFE_INTEGER+1},{...mesa,id:"adicional",priceGs:1.5},
      {...mesa,id:"solo-info",priceGs:null,priceBasis:null}]};
  assert(!eventProfileEditorialInput.safeParse(invalid).success);
  const profile = projectEventProfile({endAt,editorial:invalid});
  assert.equal(profile.state,"partial");
  assert.equal(profile.endAt,endAt);
  assert.equal(profile.contactWhatsapp,null);
  assert.equal(profile.coordinates,null);
  assert.deepEqual(profile.tags,fields.tags);
  assert.deepEqual(profile.conditions,[]);
  assert.deepEqual(profile.tables.map(t=>t.id),["solo-info"]);
  const boundary = {latitude:-90, longitude:180};
  assert(eventProfileEditorialInput.safeParse({coordinates:boundary}).success);
  assert(!eventProfileEditorialInput.safeParse({tables:[mesa,{...mesa,capacity:99}]}).success);
  assert(!eventProfileEditorialInput.safeParse({tags:["a".repeat(41)]}).success);
  assert(!eventProfileEditorialInput.safeParse({tables:Array(17).fill(mesa)}).success);
});

test("la foto usa HTTPS público; el enlace local de prueba sólo funciona en su mismo origen", () => {
  const origin = "http://127.0.0.1:49230";
  assert.equal(publicEventCoverUrl("https://example.test/foto.webp", origin),"https://example.test/foto.webp");
  assert.equal(publicEventCoverUrl(origin+"/asset", origin),origin+"/asset");
  for(const bad of ["file:///tmp/photo","javascript:void(0)","https://u:p@example.test/foto",
    "http://example.test/foto","http://127.0.0.1:49000/foto",null]) assert.equal(publicEventCoverUrl(bad,origin),null);
  assert.equal(publicEventCoverUrl(origin+"/asset","https://example.test"),null);
});

type Failure = "none"|"rpc"|"transport"|"withdrawn"|"draft"|"missing"|"catalogError";
function client(mode: Failure, calls: string[], cover: string | null = null): CatalogClient {
  const event = { id:eventId,slug:"perfil-catalogo",title:"Perfil de laboratorio",status:"published",
    starts_at:"2030-03-01T21:00:00Z",timezone:"America/Asuncion",location_name:"Prueba",address:null,
    organizer_name:"Prueba",description:null,cover_image_url:cover };
  const product = { id:productId,display_name:"Paquete de dos entradas",event_product_code:"PAQUETE",
    commercial_batch_code:"TANDA",price_gs:"5000",currency:"PYG",entries_per_unit:2,
    sales_activation_mode:"scheduled_window",sales_start_at:"2030-02-01T00:00:00Z",sales_end_at:"2030-03-02T00:00:00Z" };
  return {
    rpc: async (name:string, args:Record<string,unknown>) => {
      calls.push(name);
      assert.deepEqual(args,{p_event_id:eventId,p_slug:"perfil-catalogo"});
      if (mode==="transport") throw new Error("fixture_read_failed");
      const data = mode==="withdrawn" ? null : {endAt, editorial:fields};
      return {data,error: mode==="rpc" ? {code:"read_failed"} : null};
    },
    from: (relation:string) => {
      const filters = new Map<string,unknown>();
      const read = () => {
        if(relation==="events") {
          assert.equal(filters.get("status"),"published");
          return {data: ["missing","draft"].includes(mode)?null:event, error:mode==="catalogError"?{}:null};
        }
        const data = relation==="access_ticket_types" ? [product] :
          relation==="access_stock_limits" ? [{access_ticket_type_id:productId,stock_mode:"limited",capacity:25}] :
          relation==="access_stock_reservations" ? [] : undefined;
        assert(data);
        return {data,error:null,count:data.length};
      };
      const q = {
        select: () => q, limit: () => q, order: () => q, is: () => q, in: () => q,
        eq: (k:string,v:unknown) => {filters.set(k,v);return q;},
        maybeSingle: async () => read(),
        then: (resolve:(v:unknown)=>unknown, reject:(e:unknown)=>unknown) => Promise.resolve(read()).then(resolve,reject),
      };
      return q;
    },
  } as unknown as CatalogClient;
}

test("el cliente anterior sigue leyendo la forma estricta; únicamente la vista de perfil lee la editorial", async () => {
  const calls:string[]=[];
  const reader=createEventsCatalogReader(client("none",calls),()=>Date.parse("2030-02-15T00:00:00Z"));
  const old=await reader.read("perfil-catalogo");
  assert.deepEqual(calls,[]);
  assert.deepEqual(Object.keys(old).sort(),["accessDate","result"]);
  assert.deepEqual(parseEventCatalog(old),old);
  assert.equal(old.result.kind,"found");
  if(old.result.kind==="found") assert.equal(old.result.value.products[0].price.amountMinor,5000);
  const newer=await reader.read("perfil-catalogo",true);
  assert.deepEqual(calls,["read_event_public_profile"]);
  assert.deepEqual(newer.result,old.result);
  assert.equal(newer.accessDate,old.accessDate);
  assert.deepEqual(newer.profile,projectEventProfile({endAt,editorial:fields}));
  const urls:string[]=[];
  const native=globalThis.fetch;
  const previousWindow=Object.getOwnPropertyDescriptor(globalThis,"window");
  try {
    Object.defineProperty(globalThis,"window",{configurable:true,value:{location:{origin:"http://127.0.0.1:49230"}}});
    globalThis.fetch = async input => {
      const u=new URL(String(input));urls.push(u.search);
      return new Response(JSON.stringify(u.search==="?view=profile"?newer:old),{status:200});
    };
    const signal=new AbortController().signal;
    assert.deepEqual(await readEventCatalog("perfil-catalogo",signal),old);
    assert.deepEqual(await readEventProfile("perfil-catalogo",signal),newer);
    assert.deepEqual(urls,["","?view=profile"]);
    for (const bad of [{result:{kind:"invalid_data"}},{result:{kind:"found",value:{}}}]) {
      globalThis.fetch = async () => new Response(JSON.stringify(bad));
      assert.equal((await readEventProfile("perfil-catalogo",signal)).result.kind,"invalid_data");
    }
  } finally {
    globalThis.fetch=native;
    if(previousWindow) Object.defineProperty(globalThis,"window",previousWindow);
    else Reflect.deleteProperty(globalThis,"window");
  }
});
test("retiro de publicación, ausencia y errores editoriales tienen resultados distintos", async () => {
  for (const mode of ["rpc","transport","withdrawn","draft","missing","catalogError"] as const) {
    const calls:string[]=[];
    const result=await createEventsCatalogReader(client(mode,calls)).read("perfil-catalogo",true);
    if (mode==="rpc" || mode==="transport") {
      assert.equal(result.result.kind,"found");assert.equal(result.profile?.state,"unavailable");
    } else {
      assert.equal(result.result.kind,mode==="catalogError"?"unavailable":"not_found");
      assert(!("profile" in result));
      if (mode!=="withdrawn") assert.deepEqual(calls,[]);
    }
  }
});

test("en la vista opt-in una imagen inválida conserva la oferta válida y no llega al navegador", async () => {
  for (const image of ["url incompleta", "ftp://example.test/photo", "https://user:password@example.test/synthetic"]) {
    const reader=createEventsCatalogReader(client("none",[],image));
    const profile=await reader.read("perfil-catalogo",true);
    assert.equal(profile.result.kind,"found");
    if (profile.result.kind==="found") assert.equal(profile.result.value.imageUrl,null);
    assert.equal(profile.profile?.state,"partial");
    assert.equal(profile.profile?.tables.length,1);
  }
});
