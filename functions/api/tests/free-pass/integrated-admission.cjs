// Local binaries only: tsx integrated-admission.cjs <PG bin> <PostgREST executable> <Playwright module> <Chromium>.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { randomBytes, randomUUID, createHmac } = require("node:crypto");
const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { mock } = require("node:test");
const express = require("express");
const { withPostgres, until, freePort } = require("./postgres-fixture.cjs");
const { literal: q } = require("./transport.cjs");

const root = path.resolve(__dirname, "../../../..");
const migration = file => readFileSync(path.join(root, "infra/sql/migrations", file), "utf8");
const club = randomUUID(), free = randomUUID(), historical = randomUUID();
const info = randomUUID(), affiliated = randomUUID(), bar = randomUUID(), legacy = randomUUID();

function tableDefinition(source, start) {
  const index = source.indexOf(start);
  const end = source.indexOf("\n);", index);
  assert.ok(index >= 0 && end > index);
  return source.slice(index, end + 3);
}

async function seed(sql) {
  await sql(readFileSync(path.join(root, "infra/sql/schema.sql"), "utf8"));
  await sql("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  for (const file of ["006_create_catalog_tables.sql", "007_money_bigint.sql", "008_add_promos_active_sort.sql",
    "011_add_orders_valid_window.sql", "012_add_orders_intended_date_night_window.sql", "013_create_reviews.sql",
    "018_harden_reviews_rls_backend_only.sql", "020_harden_orders_data_api.sql", "021_harden_locals_data_api.sql",
    "023_harden_catalog_types_data_api.sql", "024_harden_panel_users_payment_events_grants.sql",
    "025_create_operational_activity_events.sql", "026_add_panel_users_display_name.sql", "050_add_bar_publication.sql",
    "052_add_club_catalog_visibility.sql", "060_local_commercial_mode.sql"]) await sql(migration(file));

  // Only the adjacent public read models, not the Events installation or its workers.
  await sql(tableDefinition(migration("027_create_event_pilot_tables.sql"), "create table if not exists public.events ("));
  const informationalFixture = readFileSync(path.join(__dirname, "../bar-publication/fixture.sql"), "utf8").replaceAll("\r\n","\n");
  await sql(tableDefinition(informationalFixture, "CREATE TABLE access_ticket_types ("));
  await sql("INSERT INTO events(title,slug,starts_at,checkin_valid_from,checkin_valid_to,location_name,organizer_name,status) " +
    "VALUES ('Evento de prueba','evento-lab',now(),now(),now()+interval '1 day','Sala','Equipo','published')");
  for (const [id,slug,name,type,mode] of [[club,"fixture-discoteca","Discoteca de prueba","club","affiliated_active"],
    [info,"club-informativo","Ficha informativa","club","informational"], [affiliated,"club-adherido","Club adherido","club","affiliated"],
    [bar,"fixture-incompatible","Bar de prueba","bar","informational"], [legacy,"club-legacy","Club anterior","club",null]]) {
    await sql("INSERT INTO locals(id,slug,name,type,commercial_mode,city,is_published,attributes,min_age) VALUES (" +
      [id,slug,name,type,mode,"Asunción",type === "bar",["Jazz"],21].map(q).join(",") + ")");
  }
  for (const id of [club,info,affiliated,legacy]) {
    await sql("INSERT INTO ticket_types(id,local_id,name,price,description) VALUES (" +
      [id === club ? free : randomUUID(),id,"Free Pass",0,"Beneficio de prueba"].map(q).join(",") + ")");
  }
  await sql("INSERT INTO table_types(local_id,name,price,capacity) VALUES (" + q(club) + ",'Mesa de prueba',1000,4);" +
    "INSERT INTO access_ticket_types(source_type,local_id,name,price_gs,currency,payment_kind) VALUES ('local'," +
    q(club) + ",'Entrada paga de prueba',2000,'PYG','paid');");
  await sql("INSERT INTO orders(id,local_id,quantity,total_amount,status,payment_method,intended_date,customer_document,used_at,items) VALUES (" +
    [historical,club,3,0,"paid","free_pass","2026-01-01","GRUPO-LAB","2026-01-01T23:00:00Z",
      [{kind:"ticket",ticket_type_id:free,name:"Anterior",qty:3,price:0}]].map(q).join(",") + ");" +
    "INSERT INTO operational_activity_events(local_id,entity_type,entity_id,event_type,actor_type,message) VALUES (" +
    [club,"order",historical,"order_checked_in","system","Histórico sintético"].map(q).join(",") + ")");
  // Mirror the effective column-based access to locals. Do not grant table-wide SELECT.
  await sql("GRANT SELECT (id,name,slug,type,commercial_mode,is_club_catalog_hidden,is_published,location,city,latitude,longitude," +
    "gallery,attributes,min_age,opening_hours,address,phone,whatsapp,ticket_price,hours,additional_info,description) ON locals TO service_role;" +
    "GRANT SELECT ON panel_users,promos,local_daily_ops,reviews,access_ticket_types,events TO service_role;" +
    "GRANT SELECT,INSERT,UPDATE ON ticket_types,orders TO service_role; GRANT SELECT ON table_types TO service_role;" +
    "GRANT SELECT,INSERT ON operational_activity_events TO service_role;");
  const fingerprint = () => sql("SELECT md5(to_jsonb(o)::text || (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id)::text " +
    "FROM operational_activity_events a WHERE a.entity_id=o.id)) FROM orders o WHERE o.id=" + q(historical));
  const history = await fingerprint();
  const tickets = () => sql("SELECT md5(string_agg((to_jsonb(t)-'is_free_pass'-'free_pass_nightly_limit')::text,',' ORDER BY id)) FROM ticket_types t");
  const originalTickets = await tickets();
  await sql(migration("056_individual_club_free_pass.sql"));
  assert.equal(await tickets(), originalTickets);
  assert.equal(await fingerprint(), history);
  assert.equal(await sql("SELECT count(*) FROM ticket_types WHERE is_free_pass OR free_pass_nightly_limit IS NOT NULL"), "0");
  assert.equal(await sql("SELECT NOT has_table_privilege('service_role','locals','SELECT') AND has_column_privilege(" +
    "'service_role','locals','commercial_mode','SELECT') AND has_function_privilege('service_role','issue_club_free_pass(jsonb)','execute')"), "t");
  assert.equal(await sql("SET ROLE service_role; SELECT free_pass_document_key(' 00-á.1 ')=free_pass_document_key('00Á1')"), "t");
  // Designate existing zero-price IDs conditionally, preserving their activity and text.
  const candidates = JSON.parse(await sql("SELECT json_agg(json_build_object('id',id,'local',local_id)) FROM ticket_types WHERE price=0"));
  for (const t of candidates) {
    assert.equal(await sql("UPDATE ticket_types t SET is_free_pass=true FROM locals l WHERE t.id=" + q(t.id) + " AND t.local_id=" +
      q(t.local) + " AND l.id=t.local_id AND l.type='club' AND t.price=0 AND NOT t.is_free_pass RETURNING t.id"), t.id);
  }
  assert.equal(await tickets(), originalTickets);
  console.log("PASS unchanged 056 applied after 060; ICU, service role, historical group/order/QR/activity and explicit ID designation");
  return async () => assert.equal(await fingerprint(), history);
}

async function listen(server) {
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
async function close(server) {
  if (server?.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}

async function run({sql,pgPort,dir}) {
  const historyIntact = await seed(sql);
  const [,, ,restExe,playwrightModule,executablePath] = process.argv;
  assert.ok(path.isAbsolute(restExe));
  const secret = randomBytes(40).toString("hex"), password = randomBytes(24).toString("hex");
  await sql("CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD " + q(password) + "; GRANT anon,authenticated,service_role TO authenticator");
  function jwt(role) {
    const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const unsigned = encode({alg:"HS256",typ:"JWT"}) + "." + encode({role,exp:Math.floor(Date.now()/1000)+7200});
    return unsigned + "." + createHmac("sha256",secret).update(unsigned).digest("base64url");
  }
  const actors = {}, users = new Map();
  for (const [key,local,role] of [["owner",club,"owner"],["staff",club,"staff"],["infoOwner",info,"owner"],
    ["infoStaff",info,"staff"],["affiliatedOwner",affiliated,"owner"],["affiliatedStaff",affiliated,"staff"],["legacy",legacy,"owner"]]) {
    const id=randomUUID(); actors[key]=randomUUID(); users.set(actors[key],id);
    await sql("INSERT INTO panel_users(auth_user_id,email,local_id,role) VALUES (" + [id,"test@example.invalid",local,role].map(q).join(",") + ")");
  }
  const port=await freePort(), restUrl="http://127.0.0.1:"+port;
  const rest=spawn(restExe,[],{windowsHide:true,stdio:"ignore",env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,
    TEMP:dir,TMP:dir,PGRST_DB_URI:"postgres://authenticator:"+password+"@127.0.0.1:"+pgPort+"/postgres",
    PGRST_DB_SCHEMAS:"public",PGRST_DB_ANON_ROLE:"anon",PGRST_SERVER_HOST:"127.0.0.1",PGRST_SERVER_PORT:String(port),
    PGRST_ADMIN_SERVER_HOST:"127.0.0.1",PGRST_ADMIN_SERVER_PORT:String(await freePort()),PGRST_JWT_SECRET:secret,PGRST_DB_PLAN_ENABLED:"false"}});
  const ended=once(rest,"close");
  let proxy,appServer,issuedCalls=0,activityCreates=0,mail=0;
  try {
    await until(async () => { assert.equal(rest.exitCode,null,"PostgREST exited early"); try{return (await fetch(restUrl)).ok;}catch{return false;} }, "real PostgREST");
    for(const role of ["anon","authenticated"]) {
      const denial=await fetch(restUrl+"/rpc/issue_club_free_pass",{method:"POST",headers:{
        "content-type":"application/json",...(role==="authenticated" && {authorization:"Bearer "+jwt(role)})},body:'{"p_order":{}}'});
      assert.ok([401,403,404].includes(denial.status));
      const code=(await denial.json()).code;
      assert.ok(["42501","PGRST202"].includes(code), "private RPC is not executable");
    }
    console.log("PASS real PostgREST: anonymous and authenticated callers cannot execute the issuance RPC");
    proxy=createServer(async (req,res) => {
      try {
        if(req.url==="/auth/v1/user") {
          const id=users.get(req.headers.authorization?.slice(7));
          res.writeHead(id?200:401,{"content-type":"application/json"});res.end(JSON.stringify(id?{id,email:"test@example.invalid",aud:"authenticated"}:{}));return;
        }
        if(!req.url.startsWith("/rest/v1/")) {res.writeHead(404).end();return;}
        const uri=req.url.slice("/rest/v1".length);
        if (uri.split("?")[0]==="/rpc/issue_club_free_pass") issuedCalls++;
        if (req.method==="POST" && uri.split("?")[0]==="/operational_activity_events") activityCreates++;
        const chunks=[]; for await (const part of req) chunks.push(part);
        const headers={...req.headers}; delete headers.host;delete headers.connection;delete headers["content-length"];
        const upstream=await fetch(restUrl+uri,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});
        const responseHeaders=Object.fromEntries(upstream.headers);delete responseHeaders["content-length"];delete responseHeaders["content-encoding"];
        res.writeHead(upstream.status,responseHeaders);res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch {res.writeHead(500).end();}
    });
    process.env.SUPABASE_URL=await listen(proxy);process.env.SUPABASE_SERVICE_ROLE=jwt("service_role");
    process.env.EMAIL_ENABLED="false";delete process.env.RESEND_API_KEY;
    const {logger}=require("../../src/utils/logger");
    mock.method(logger,"info",msg=>{if(msg==="[EMAIL STUB]")mail++;});
    mock.method(logger,"error",()=>{});mock.method(logger,"warn",()=>{});
    const app=express();app.use(express.json());
    app.use("/public",require("../../src/routes/public").publicRouter);
    app.use("/orders",require("../../src/routes/orders").ordersRouter);
    app.use("/panel",require("../../src/routes/panel").panelRouter);
    app.post("/events/:type",(_req,res)=>res.sendStatus(204)); // Test tracking stays local.
    app.use("/events",require("../../src/routes/events").eventsRouter);
    app.get("/reviews",(_req,res)=>res.json({items:[]}));
    appServer=createServer(app);const api=await listen(appServer);
    const request=async (url,options) => {const r=await fetch(api+url,options);return {status:r.status,body:await r.json()};};
    const today=require("../../src/services/weekendWindow").getAsuncionOperationalDateString();
    const night=id=>"/public/locals/"+id+"/free-pass?intended_date="+today;
    const profile=slug=>"/public/locals/by-slug/"+slug;
    const issue=(id,document,extra={})=>request("/orders",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
      local_id:id,payment_method:"free_pass",quantity:1,total_amount:0,intended_date:today,customer_document:document,
      customer_email:"buyer@example.invalid",customer_name:"Test",customer_last_name:"Local",customer_phone:"0000",...extra})});
    const me=actor=>request("/panel/me",{headers:{authorization:"Bearer "+actors[actor]}});
    assert.equal((await request("/events/catalog")).body.items[0].slug,"evento-lab");
    assert.equal((await request(profile("fixture-incompatible"))).body.type,"bar");
    for (const [id,slug] of [[info,"club-informativo"],[affiliated,"club-adherido"]]) {
      assert.equal((await request(profile(slug))).status,200);
      for(const url of [night(id),profile(slug)+"/catalog",profile(slug)+"/access-catalog"])assert.equal((await request(url)).status,404);
      for(const extra of [{},{items:[]},{items:[{ticket_type_id:free,quantity:1}]}])assert.equal((await issue(id,"BLOQUEADO",extra)).status,403);
    }
    for(const key of ["infoOwner","infoStaff","affiliatedOwner","affiliatedStaff"])assert.equal((await me(key)).status,403);
    assert.deepEqual([issuedCalls,mail,activityCreates],[0,0,0]);
    assert.equal(await sql("SELECT count(*) FROM orders"),"1");
    for(const key of ["owner","staff","legacy"])assert.equal((await me(key)).status,200);
    assert.equal((await request(night(legacy))).status,200);
    console.log("PASS direct handlers: informational/affiliated profiles 200, both catalogs and availability 404, all order shapes 403 before RPC/activity/mail; real panel_users!inner filter, Owner/Staff denied, NULL/active admitted; bar and Events reads 200");
    const catalog=await request(profile("fixture-discoteca")+"/catalog");
    assert.ok(catalog.body.tickets.some(t=>t.id===free && t.is_free_pass && t.price===0));
    assert.equal(catalog.body.tables.length,1);
    assert.equal((await request(profile("fixture-discoteca")+"/access-catalog")).body.tickets.length,1);
    for(const [i,extra] of [{},{items:[]},{items:[{ticket_type_id:free,quantity:1}]}].entries()){
      const r=await issue(club,"FORM-"+i,extra);assert.equal(r.status,201);
      assert.ok(r.body.checkin_token && r.body.payment_method==="free_pass" && r.body.total_amount===0 && r.body.quantity===1 && r.body.status==="paid");
    }
    await until(()=>mail===3 && activityCreates===3,"three confirmations");
    const setActive=active=>sql("UPDATE ticket_types SET is_active="+q(active)+" WHERE local_id="+q(club)+" AND id="+q(free));
    const setLimit=limit=>sql("UPDATE ticket_types SET free_pass_nightly_limit="+q(limit)+" WHERE local_id="+q(club)+" AND id="+q(free));
    await setLimit(3);assert.equal((await request(night(club))).body.remaining,0);
    assert.equal((await issue(club,"FULL")).body.code,"FREE_PASS_SOLD_OUT");
    await setLimit(null);await setActive(false);assert.equal((await request(night(club))).body.is_active,false);
    assert.equal((await issue(club,"OFF")).body.code,"FREE_PASS_INACTIVE");await setActive(true);
    await sql("UPDATE locals SET is_club_catalog_hidden=true WHERE id="+q(club));
    assert.equal((await request(night(club))).status,404);
    assert.equal((await request(profile("fixture-discoteca")+"/catalog")).status,404);
    await sql("UPDATE locals SET is_club_catalog_hidden=false WHERE id="+q(club));
    console.log("PASS admitted club: 3 canonical individual formats, 201/paid/zero, 3 emails stubbed and 3 creation events; remaining/disabled/full/hidden and paid/table reads preserved");
    const options={api,dir,playwrightModule,executablePath,actors,panel:process.env.FREE_PASS_TEST_PANEL_URL,date:"2026-01-02"};
    if(playwrightModule) {
      const {verifyBrowser}=await import(pathToFileURL(path.join(root,"apps/web-b2c/tests/free-pass.browser.mjs")).href);
      await verifyBrowser({...options,setActive,setLimit,onReceipt:async (receipt,png)=>{
        await verifyDoor(options,receipt,png,sql);
      }});
      await until(()=>mail===4,"one browser confirmation");assert.equal(mail,4);
    }
    await historyIntact();
    console.log("PASS prior historical group order, original credential, timestamp and event unchanged after integration");
  } finally {
    mock.timers.reset();mock.restoreAll();
    try {await close(appServer);await close(proxy);} finally {if(rest.exitCode===null)rest.kill();await ended;}
  }
}

async function verifyDoor(options, receipt, png, sql) {
  const {PNG}=createRequire(require.resolve("qrcode"))("pngjs");
  const {RGBLuminanceSource,BinaryBitmap,HybridBinarizer,QRCodeReader}=require(path.join(root,"apps/web-next/node_modules/@zxing/library"));
  const img=PNG.sync.read(png), pixels=new Uint8ClampedArray(img.width*img.height);
  for(let i=0;i<pixels.length;i++){const j=i*4; pixels[i]=(img.data[j]+2*img.data[j+1]+img.data[j+2])/4;}
  const scan=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels,img.width,img.height)))).getText();
  assert.ok(scan===receipt.checkin_token,"Rendered QR must match the actual order");
  const {withPanelProfiles}=await import("./panel-browser.mjs");
  const w=await sql("SELECT valid_from FROM orders WHERE id="+q(receipt.id));
  // Move only the local API test clock inside the real persisted window. PostgreSQL and the access record are untouched.
  mock.timers.enable({apis:["Date"],now:Date.parse(w)+60000});
  try {
    await withPanelProfiles(options,async profile=>{
      const {page,close}=await profile("staff");await page.goto(options.panel+"/panel/checkin");
      await page.getByRole("button",{name:"Check-in actual",exact:true}).click();
      const field=page.getByPlaceholder("Pega el token aquí (UUID)");
      const match=r=>r.request().method()==="PATCH" && new URL(r.url()).pathname==="/panel/checkin/"+scan;
      const statuses=[];page.on("response",r=>{if(match(r))statuses.push(r.status());});
      let used;
      for(const status of [200,409]){
        if(status===409)await page.getByRole("button",{name:"Reiniciar",exact:true}).click();
        await field.fill(scan);
        const response=page.waitForResponse(match);await page.getByRole("button",{name:"✓ Check-in",exact:true}).click();
        const r=await response;assert.equal(r.status(),status);const body=await r.json();
        if(status===200){assert.equal(body.id,receipt.id);used=body.used_at;await page.getByText("Check-in Exitoso",{exact:true}).waitFor();}
        else{assert.equal(body.error,"Order already used");assert.equal(Date.parse(body.usedAt),Date.parse(used));await page.getByText(/Este ticket ya fue utilizado el/).first().waitFor();}
      }
      assert.deepEqual(statuses,[200,409]);assert.equal(await sql("SELECT used_at="+q(used)+"::timestamptz FROM orders WHERE id="+q(receipt.id)),"t");
      await close();
    });
  } finally {mock.timers.reset();}
  await until(async()=>await sql("SELECT count(DISTINCT event_type) FROM operational_activity_events WHERE entity_id="+q(receipt.id)+
    " AND event_type IN ('order_created','order_checked_in','order_already_used_attempt')")==="3","check-in history");
  console.log("PASS same B2C checkout 201 -> rendered PNG decoded (ZXing) -> real panel manual 200/409, original used_at and three history events");
}

withPostgres(process.argv[2],run).catch(error=>{
  console.error(String(error.stack || error).replace(/Bearer\s+\S+|eyJ[\w.-]+|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi,"[redacted]"));
  process.exitCode=1;
});
