import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { publicNavigation } from "../publicPageEntries";
import venues from "../src/content/venues.public.json";
import { octoberPaths, resolvePublicEntry, yearEndPaths } from "../src/components/prelaunch/publicPaths";
import { publicSeo, siteOrigin } from "../src/lib/publicSeo";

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
    assert.equal(entry?.title, name + " | TAIRET");
    assert.equal(entry?.canonical, siteOrigin + path);
    assert.equal(entry?.archived, false);
  }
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
