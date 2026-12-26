import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { publicNavigation, renderPage } from "../publicPageEntries";
import { venueIndex } from "../scripts/venue-seo";
import venues from "../src/content/venues.public.json";
import details from "../src/content/venueDetails.public.json";
import { octoberPaths, resolvePublicEntry, yearEndPaths } from "../src/components/prelaunch/publicPaths";
import { publicSeo, siteOrigin, venueCategory, venueSchema } from "../src/lib/publicSeo";

test("El HTML inicial enlaza el catálogo público completo sin depender de JavaScript", () => {
  const source = readFileSync("public/sitemap.xml", "utf8");
  const paths = [
    ...Array.from(source.matchAll(/<loc>([^<]+)<\/loc>/g), m => new URL(m[1]).pathname),
    ...Object.keys(venues),
    ...yearEndPaths,
  ];
  const published = new Set(paths);
  assert.equal(published.size, paths.length);
  const reached = new Set(["/"]);
  for (const path of reached) {
    const page = publicSeo(path)!;
    assert.equal(page?.canonical, siteOrigin + path);
    assert.equal(page.archived, false);
    for (const [, href] of publicNavigation(page).matchAll(/<a href="([^"]+)"/g)) {
      assert.ok(published.has(href), href);
      reached.add(href);
    }
  }
  assert.deepEqual(reached, published);
  assert.match(publicSeo("/fin-de-ano/guia")!.title, /Navidad 2026 y Año Nuevo 2027/);
});

test("Los perfiles públicos tienen una única URL y metadatos propios antes de cargar React", () => {
  for (const [path, name] of Object.entries(venues)) {
    const entry = publicSeo(path);
    assert.deepEqual(entry, publicSeo(path, name));
    assert.equal(publicSeo(path, "Nombre vigente")?.heading, "Nombre vigente");
    assert.match(path, /^\/(bar|club)\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(entry?.title.includes(name));
    const v = details[path as keyof typeof details];
    assert.ok(entry.title.includes(v.city));
    assert.ok(entry.description.includes(v.description));
    assert.equal(publicSeo(path, name, "otro-id")?.venue, undefined);
    assert.equal(publicSeo(path, "Nombre vigente")?.venue, undefined);
    assert.equal(entry?.canonical, siteOrigin + path);
    assert.equal(entry?.archived, false);
  }
});

test("Cada categoría enlaza los locales de su ciudad y las fichas vuelven a su categoría", () => {
  const links = (path: string) => Array.from(publicNavigation(publicSeo(path)!).matchAll(/href="([^"]+)"/g), m => m[1]);
  for (const [type, category] of [["bar", "bares"], ["club", "discotecas"]]) {
    const country = links("/" + category);
    for (const [city, label] of [["asuncion", "Asunción"], ["san-bernardino", "San Bernardino"]]) {
      const path = "/" + city + "/" + category;
      const selected = Object.entries(details).filter(([href, v]) => href.startsWith("/" + type + "/") && v.city === label);
      assert.ok(selected.length);
      assert.ok(country.includes(path));
      assert.ok(links("/" + city).includes(path));
      assert.deepEqual(links(path).filter(href => /^\/(bar|club)\//.test(href)), selected.map(([href]) => href));
      for (const [href] of selected) {
        assert.ok(country.includes(href));
        assert.equal(venueCategory(href), path);
        assert.ok(links(href).includes(path));
      }
    }
  }
});

test("El HTML y los datos estructurados solo describen fichas públicas y conservan la identidad", () => {
  const template = readFileSync("index.html", "utf8");
  assert.deepEqual(Object.keys(venues), Object.keys(details));
  assert.deepEqual(venueIndex([], details), details);
  for (const [path, v] of Object.entries(details)) {
    const page = publicSeo(path)!;
    const html = renderPage(template, page);
    const schema = venueSchema(page)!;
    assert.equal(schema["@id"], siteOrigin + path + "#local");
    assert.equal(schema["@type"], path.startsWith("/club/") ? "NightClub" : "BarOrPub");
    assert.equal(schema.address.addressLocality, v.city);
    assert.ok(html.includes(v.address));
    assert.ok(html.includes(v.description));
    const blocks = [...html.matchAll(/<script id="tairet-venue-schema" type="application\/ld\+json">(.*?)<\/script>/g)];
    assert.equal(blocks.length, 1);
    assert.deepEqual(JSON.parse(blocks[0][1]), schema);
    assert.doesNotMatch(blocks[0][1], /commercial_mode|aggregateRating|offers|ReserveAction|openingHours|wa\.me|telephone/i);
    assert.equal(html.split('property="og:image"').length, 2);
    assert.ok(html.includes('property="og:image" content="' + siteOrigin + v.image + '"'));
    assert.equal(resolvePublicEntry(new URL(page.canonical), true), path + "#" + path);
  }
  for (const path of ["/", "/discotecas", "/fin-de-ano/guia", "/payments/access/status", "/bar/desconocido"]) {
    const html = renderPage(template, publicSeo(path));
    assert.ok(html.includes("tairet-social-512.png"));
    assert.doesNotMatch(html, /tairet-venue-schema/);
  }
});

test("El generador conserva identidad y excluye estados comerciales, reservas y datos de contacto", () => {
  const path = "/bar/kilkenny";
  const { id, description, address, city, image } = details[path];
  const hash = image.split("/").pop()!.split("-")[0];
  const row = { id, description, address, city, type: "bar", slug: "kilkenny", name: venues[path],
    gallery: [{ kind: "cover", path: "locales/kilkenny/logo-" + hash + ".webp" }] };
  for (const commercial_mode of ["informational", "affiliated", "affiliated_active", null]) {
    const update = { ...row, commercial_mode, phone: "privado", ticket_price: 10, promotions: ["solo hoy"] };
    assert.deepEqual(venueIndex([update], details)[path], details[path]);
  }
  assert.throws(() => venueIndex([row, row], details), /repetida/);
  assert.throws(() => venueIndex([{ ...row, id: "otro" }], details), /identidad/);
  assert.throws(() => venueIndex([{ ...row, is_published: false }], details), /oculta/);
  assert.throws(() => venueIndex([{ ...row, visibility: "hidden" }], details), /oculta/);
  const club = { ...details["/club/wynwood-asuncion"], name: "Wynwood", slug: "wynwood-asuncion",
    type: "club", is_published: false, is_club_catalog_hidden: false,
    gallery: [{ kind: "cover", path: "locales/wynwood-asuncion/logo-" +
      details["/club/wynwood-asuncion"].image.split("/").pop()!.split("-")[0] + ".webp" }] };
  assert.deepEqual(venueIndex([club], details), details);
  assert.throws(() => venueIndex([{ ...club, is_club_catalog_hidden: true }], details), /oculta/);
  assert.throws(() => venueIndex([{ ...club, visibility: "hidden" }], details), /oculta/);
  assert.throws(() => venueIndex([{ ...row, slug: "sin-aprobar" }], details), /nombre y ruta/);
  assert.throws(() => venueIndex([{ ...row, gallery: [] }], details), /portada/);
  const page = publicSeo(path)!;
  const poisoned = { ...page, venue: { ...details[path], description: "</script><script>bad()</script>" } };
  assert.ok(!renderPage(readFileSync("index.html", "utf8"), poisoned).includes("<script>bad()"));
});

test("public documents have canonical URLs and only the finished campaign is excluded", () => {
  for (const path of ["/", ...octoberPaths, "/halloween/fiesta/wave-milena-adamis"]) {
    const page = publicSeo(path);
    assert.ok(page, path);
    const canonicalPath = path === "/inicio" ? "/" : path === "/zona/asuncion" ? "/asuncion" : path === "/zona/san-bernardino" ? "/san-bernardino" : path;
    assert.equal(page.canonical, siteOrigin + canonicalPath);
    assert.equal(page.archived, path.startsWith("/halloween"));
    assert.deepEqual(publicSeo(path + (path === "/" ? "" : "/") + "index.html"), page);
  }
  assert.equal(publicSeo("/")?.title, "TAIRET | Bares, discotecas y eventos en Paraguay");
  assert.equal(publicSeo("/Halloween//")?.archived, true);
  assert.equal(publicSeo("/Halloween/fiesta/wave-milena-adamis/")?.archived, true);
  assert.equal(publicSeo("/bar/ejemplo"), undefined);
  assert.equal(publicSeo("/bar/ejemplo/", "Ejemplo")?.canonical, siteOrigin + "/bar/ejemplo");
  assert.equal(publicSeo("/payments/access/status"), undefined);
});

test("a physical public entry keeps its pathname, hash routing and campaign on first render", () => {
  const link = { pathname: "/bares/index.html", search: "?utm_source=google", hash: "" };
  assert.equal(resolvePublicEntry(link, true), "/bares#/bares?utm_source=google");
  assert.equal(resolvePublicEntry(link), "/#/bares?utm_source=google");
  assert.equal(resolvePublicEntry({ pathname: "/bares", search: "", hash: "#/bares" }, true), "/bares#/bares");
  assert.equal(resolvePublicEntry({ pathname: "/bar/ejemplo", search: "", hash: "" }, true), "/#/bar/ejemplo");
  assert.equal(resolvePublicEntry({ pathname: "/bar/ejemplo", search: "", hash: "#/auth/login" }, true), undefined);
  assert.equal(resolvePublicEntry({ pathname: "/payments/access/status", search: "", hash: "" }, true), undefined);
});

test("City selection and map bookmarks survive direct navigation", () => {
  for (const path of ["/ciudades", "/mapa/asuncion", "/mapa/san-bernardino", "/san-bernardino", "/san-bernardino/categorias", "/san-bernardino/bares", "/san-bernardino/discotecas"]) {
    const request = {pathname:path, search:"", hash:""};
    assert.equal(resolvePublicEntry(request,true), path+"#"+path);
    assert.equal(resolvePublicEntry({...request, hash:"#"+path},true), path+"#"+path);
    assert.equal(publicSeo(path)?.canonical,siteOrigin+path);
  }
});
