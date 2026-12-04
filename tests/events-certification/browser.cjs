"use strict";
const { chromium } = require(process.argv[2]);
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const out = process.argv[3], origin = "http://127.0.0.1:43978";
(async()=>{
  const browser = await chromium.launch({channel:"chrome",headless:true,args:["--disable-background-networking","--disable-component-update"]});
  try {
    const context = await browser.newContext({viewport:{width:1240,height:840},locale:"es-PY",serviceWorkers:"block"});
    let external = 0, privilegedRequests = 0;
    const leaks = [], errors = [];
    await context.route(/^https?:/,async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==origin){external++;return route.abort();}
      if(req.headers().authorization) {
        privilegedRequests++;
        if(!["/api/events/catalog/certificacion-pago-ocasional","/api/payments/access/bancard/single-buy"].includes(u.pathname)) leaks.push(u.pathname);
      }
      return route.continue();
    });
    await context.addInitScript(()=>localStorage.setItem("tairet-privacy-v1",JSON.stringify({version:2,savedAt:Date.now(),necessary:true,external:false,analytics:false,advertising:false})));
    const page=await context.newPage();
    page.on("pageerror",e=>errors.push(e.name));
    page.setDefaultTimeout(14000);
    const login=async(email)=>{
      await page.getByLabel("Correo de acceso").fill(email);
      await page.getByLabel("Contraseña",{exact:true}).fill("Sintetica-solo-loopback-R2");
      await page.getByRole("button",{name:"Ingresar con acceso privado"}).click();
      await page.getByRole("button",{name:"Salir del acceso privado"}).waitFor();
    };
    await page.goto(origin+"/#/evento/certificacion-pago-ocasional");
    await page.getByRole("heading",{name:"Evento no encontrado"}).waitFor();
    await login("ajeno@example.invalid");
    await page.getByRole("heading",{name:"Evento no encontrado"}).waitFor();
    await page.getByRole("button",{name:"Salir del acceso privado"}).click();
    await login("camara-local@example.invalid");
    await page.getByRole("heading",{name:"Certificación de laboratorio",exact:true}).waitFor();
    await page.getByRole("button",{name:"Continuar con entradas"}).click();
    const dialog=page.getByRole("dialog");
    for (const [label,value] of Object.entries({Nombre:"Persona",Apellido:"Sintetica","Email de entrega":"camara-local@example.invalid","Teléfono":"0981000000",Documento:"1234567"}))
      await dialog.getByLabel(label,{exact:true}).fill(value);
    const before=await (await context.request.get(origin+"/__lab/stats")).json();
    await dialog.getByRole("button",{name:"Ir a Bancard"}).click();
    await page.getByText("Formulario de pago inerte. Laboratorio local.",{exact:true}).waitFor();
    await page.screenshot({path:path.join(out,"pantalla-checkout-local.png")});
    await page.reload();
    await page.getByRole("heading",{name:"Evento no encontrado"}).waitFor();
    await login("camara-local@example.invalid");
    await page.getByRole("button",{name:"Retomar mi compra"}).click();
    await page.getByRole("button",{name:"Continuar con Bancard"}).click();
    await page.getByText("Formulario de pago inerte. Laboratorio local.",{exact:true}).waitFor();
    const after=await (await context.request.get(origin+"/__lab/stats")).json();
    assert.equal(after.provider-before.provider,1);
    assert.deepEqual(leaks,[]);assert.deepEqual(errors,[]);assert.equal(external,0);assert(privilegedRequests>=3);
    fs.writeFileSync(path.join(out,"navegador.json"),JSON.stringify({browser:browser.version(),title:await page.title(),
      anonymousAndForeignHidden:true,privateCheckout:true,sameAttemptAfterReload:true,inertProviderDelta:1,
      sessionOnlyOnAllowedApiRequests:true,externalRequests:external,pageErrors:errors},null,2));
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
