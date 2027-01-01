import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { publicNavigation, renderPage } from "../publicPageEntries";
import { withSitemapDates } from "../scripts/sitemapDates";
import { venueIndex } from "../scripts/venue-seo";
import { managedVenueFacts } from "../src/lib/profileTopics";
import type { ClubAccessCatalog, ClubCatalog, OpeningHoursV1 } from "../src/lib/locals";
import venues from "../src/content/venues.public.json";
import details from "../src/content/venueDetails.public.json";
import parties from "../src/components/yearEnd/guide/program.json";
import { octoberPaths, resolvePublicEntry, withdrawnAsuncionBars, yearEndPaths } from "../src/components/prelaunch/publicPaths";
import { guideArchived, indexedVenueAddress, publicSchemas, publicSeo, schemaIds, siteOrigin, venueCategory, venueSchema } from "../src/lib/publicSeo";
import { categoryLocation, placeReference, venueCategoryPage } from "../src/lib/venueCategories";
import { parseSearchParams, publicVenueAttributes, serializeSearchState } from "../src/lib/search";

// The first contextual links can be in the introduction, before the directory.
const publicTemplate = readFileSync("index.html", "utf8");
function pageLinks(path: string) {
  const html = renderPage(publicTemplate, publicSeo(path));
  return Array.from(html.matchAll(/<a href="([^"]+)"/g), m => m[1]);
}

test("Las bajas temporales coinciden en enlaces directos y guardados y no ocultan fichas vigentes", () => {
  const { redirects } = JSON.parse(readFileSync("vercel.json", "utf8"));
  const temporary = redirects.filter((r: { permanent: boolean }) => !r.permanent);
  const bars = temporary.find((r: { source: string }) => r.source.startsWith("/bar/:slug("));
  if (withdrawnAsuncionBars.length) {
    assert.equal(bars.source, "/bar/:slug(" + withdrawnAsuncionBars.join("|") + ")");
    assert.equal(bars.destination, siteOrigin + "/asuncion/bares");
  } else assert.equal(bars, undefined);
  for (const slug of withdrawnAsuncionBars) assert.equal(publicSeo("/bar/" + slug), undefined);
  for (const event of yearEndPaths) {
    assert.ok(!temporary.some((r: { source: string }) => r.source === event), event);
  }
});

test("Inicio identifica un único sitio y su responsable sin atribuirle los eventos", () => {
  const template = readFileSync("index.html", "utf8");
  for (const path of ["/", "/inicio", "/index.html"]) {
    const page = publicSeo(path)!;
    const html = renderPage(template, page);
    assert.equal(html.match(/<meta property="og:site_name" content="TAIRET"/g)?.length, 1);
    const scripts = [...html.matchAll(/<script id="tairet-site-schema" type="application\/ld\+json">(.*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    const site = JSON.parse(scripts[0][1]);
    assert.match(html, /<h1>¿Dónde salimos hoy\?<\/h1>/);
    assert.equal(site["@type"], "WebSite");
    assert.equal(site.name, "TAIRET");
    assert.equal(site.url, siteOrigin + "/");
    assert.equal(site.description, page.description);
    assert.equal(site.publisher["@type"], "Organization");
    assert.equal(site.publisher.name, site.name);
    assert.equal(site.publisher.url, site.url);
    assert.equal(site.publisher.logo, siteOrigin + "/tairet-social-512.png");
    assert.deepEqual(site.publisher.sameAs, [
      "https://www.instagram.com/tairetpy/", "https://www.tiktok.com/@tairetpy", "https://www.youtube.com/@tairetpy",
    ]);
    const logo = readFileSync("public/tairet-social-512.png");
    assert.deepEqual([logo.readUInt32BE(16), logo.readUInt32BE(20)], [512, 512]);
    assert.doesNotMatch(html, /tairet-(?:venue|event|breadcrumb)-schema/);
  }
});

test("Qué es TAIRET comparte la identidad de la portada y distingue los canales y servicios para locales adheridos", () => {
  const template = readFileSync("index.html", "utf8");
  const path = "/sobre/que-es-tairet";
  const page = publicSeo(path)!;
  const html = renderPage(template, page);
  assert.ok(publicNavigation(publicSeo("/")!).includes('href="' + path + '"'));
  assert.equal(readFileSync("public/sitemap.xml", "utf8").split("<loc>" + siteOrigin + path + "</loc>").length, 2);
  assert.equal(page.canonical, siteOrigin + path);
  assert.match(html, /<h1>Salir, con la información a mano\.<\/h1>/);
  assert.match(page.description, /Asunción y San Bernardino/);
  assert.match(html, /canales oficiales o directamente en TAIRET cuando esa opción esté habilitada/);
  assert.match(html, /Los locales adheridos pueden gestionar su perfil y acceder a herramientas de reservas, entradas, free pass y estadísticas\./);
  assert.match(html, /href="\/contacto">Informar un cambio<\/a>/);
  for (const href of ["/asuncion", "/san-bernardino", "/para-locales/publica-tu-local", "/contacto"]) {
    assert.ok(octoberPaths.includes(href as typeof octoberPaths[number]));
    assert.equal(html.split('href="' + href + '"').length, 2, href);
  }
  const about = JSON.parse(html.match(/id="tairet-about-schema" type="application\/ld\+json">(.*?)<\/script>/)![1]);
  const home = JSON.parse(renderPage(template, publicSeo("/")).match(/id="tairet-site-schema" type="application\/ld\+json">(.*?)<\/script>/)![1]);
  assert.equal(about["@type"], "AboutPage");
  assert.equal(about.url, page.canonical);
  assert.equal(about.description, page.description);
  assert.equal(about.isPartOf["@id"], home["@id"]);
  assert.deepEqual(about.mainEntity, home.publisher);
  assert.equal(about.mainEntity["@id"], siteOrigin + "/#organization");
  assert.doesNotMatch(renderPage(template, publicSeo("/sobre/como-funciona")), /tairet-about-schema/);
});

test("Cada ruta de exploración corresponde a enlaces reales del catálogo vigente", () => {
  const template = readFileSync("index.html", "utf8");
  const routes = [
    ...Array.from(readFileSync("public/sitemap.xml", "utf8").matchAll(/<loc>([^<]+)<\/loc>/g), m => new URL(m[1]).pathname),
    ...Object.keys(venues), ...yearEndPaths,
  ];
  for (const path of routes) {
    const page = publicSeo(path)!;
    if (path === "/") continue;
    const html = renderPage(template, page);
    assert.doesNotMatch(html, /tairet-site-schema/);
    const matches = [...html.matchAll(/<script id="tairet-breadcrumb-schema" type="application\/ld\+json">(.*?)<\/script>/g)];
    if (page.archived) {
      assert.equal(matches.length, 0);
      continue;
    }
    assert.equal(matches.length, 1, path);
    const trail = JSON.parse(matches[0][1]);
    assert.equal(trail["@type"], "BreadcrumbList");
    const items = trail.itemListElement;
    assert.ok(items.length >= 2);
    assert.equal(items[0].item, siteOrigin + "/");
    assert.equal(items.at(-1).item, page.canonical);
    const labels: Record<string, string> = {
      "/asuncion": "Asunción", "/san-bernardino": "San Bernardino", "/sobre/que-es-tairet": "Qué es TAIRET",
    };
    const name = path.endsWith("/bares") ? "Bares" : path.endsWith("/discotecas") ? "Discotecas"
      : labels[path] ?? page.heading;
    assert.equal(items.at(-1).name, name);
    if (path === "/eventos") {
      assert.match(html, /<h1>Eventos<\/h1>/);
      assert.equal(page.title, "Eventos en Paraguay | TAIRET");
    }
    let parent = "";
    const seen = new Set<string>();
    for (const [i, row] of items.entries()) {
      assert.equal(row["@type"], "ListItem");
      assert.equal(row.position, i + 1);
      assert.ok(row.name.trim());
      const href = new URL(row.item).pathname;
      assert.ok(routes.includes(href) && !seen.has(href), row.item);
      seen.add(href);
      const current = publicSeo(href)!;
      assert.equal(row.item, current.canonical);
      assert.equal(current.archived, false);
      if (i > 0) assert.ok(parent.includes('href="' + href + '"'), href);
      if (i > 0 && href !== path) {
        const ancestor = renderPage(template, current).match(/<script id="tairet-breadcrumb-schema" type="application\/ld\+json">(.*?)<\/script>/);
        assert.ok(ancestor, href);
        assert.deepEqual(JSON.parse(ancestor[1]).itemListElement, items.slice(0, i + 1), path);
      }
      parent = publicNavigation(current);
    }
    if (page.venue) {
      assert.equal(items[1].name, page.venue.city);
      assert.equal(items[2].item, siteOrigin + venueCategory(path));
    } else if (yearEndPaths.includes(path)) {
      assert.equal(items[1].item, siteOrigin + "/eventos");
      assert.equal(items[2].item, siteOrigin + "/fin-de-ano/guia");
    }
  }
  for (const path of ["/plan", "/halloween", "/evento/privado", "/checkout", "/club/inexistente", "/mapa"]) {
    assert.doesNotMatch(renderPage(template, publicSeo(path)), /application\/ld\+json/);
  }
  assert.doesNotMatch(renderPage(template, publicSeo("/fin-de-ano/guia"), true), /application\/ld\+json/);
});

test("PuraPinta conserva sus especialidades sin la etiqueta nocturna retirada en filtros y HTML", () => {
  const path = "/bar/sanber-purapinta";
  const tags = ["Cocteles", "Después de las 12 am", "Vinos"];
  const expected = ["Cocteles", "Vinos"];
  const source = JSON.parse(readFileSync("content/san-bernardino/sanber-purapinta.json", "utf8"));
  assert.deepEqual(source.attributes, expected);
  assert.deepEqual(details[path].attributes, expected);
  assert.deepEqual(publicVenueAttributes(tags), expected);
  const state = parseSearchParams("?tags=despues+de+las+12,Vinos&openNow=1");
  assert.deepEqual(state.tags, ["Vinos"]);
  assert.equal(serializeSearchState({ ...state, tags }).get("tags"), expected.join(","));
  const template = readFileSync("index.html", "utf8");
  for (const route of [path, "/bares", "/san-bernardino/bares"]) {
    const html = renderPage(template, publicSeo(route));
    assert.doesNotMatch(html, /despu[eé]s de las 12/i);
    assert.match(html, /Cocteles · Vinos/);
  }
});

test("El sitemap conserva orden y selección, y no inventa fechas al recompilar o archivar", () => {
  const entry = (path: string) => "<url><loc>" + siteOrigin + path + "</loc></url>";
  const guide = "/fin-de-ano/guia";
  const xml = entry("/") + entry(guide) + entry("/club/nuevo");
  const dates = { "/": "2026-12-28", [guide]: "2026-12-29", "/bar/retirado": "2026-12-29" };
  const dated = withSitemapDates(xml, dates, new Date("2026-12-30T12:00:00Z"));
  assert.equal(dated, withSitemapDates(xml, dates, new Date("2027-01-02T12:00:00Z")));
  assert.equal(dated, entry("/").replace("</url>", "<lastmod>2026-12-28</lastmod></url>") +
    entry(guide).replace("</url>", "<lastmod>2026-12-29</lastmod></url>") + entry("/club/nuevo"));
  assert.throws(() => withSitemapDates(dated, dates), /duplicar lastmod/);
  assert.equal(withSitemapDates(entry("/club/nuevo"), dates), entry("/club/nuevo"));
});

test("lastmod exige fechas reales y usa medianoche civil de Paraguay como límite", () => {
  const xml = "<url><loc>" + siteOrigin + "/</loc></url>";
  const midnight = new Date("2026-12-30T03:00:00Z");
  for (const date of ["2026-02-29", "2026-12-32", "30/12/2026", "2026-12-30T00:00:00Z", "2026-12-31"]) {
    assert.throws(() => withSitemapDates(xml, { "/": date }, midnight), /lastmod inválido/);
  }
  const dates = { "/": "2026-12-30" };
  assert.throws(() => withSitemapDates(xml, dates, new Date(+midnight - 1)), /lastmod inválido/);
  assert.match(withSitemapDates(xml, dates, midnight), /<lastmod>2026-12-30<\/lastmod>/);
});

test("El registro de fechas cubre las rutas verificadas sin fechar la agenda dinámica", () => {
  const base = readFileSync("public/sitemap.xml", "utf8");
  const paths = [
    ...Array.from(base.matchAll(/<loc>([^<]+)<\/loc>/g), match => new URL(match[1]).pathname),
    ...Object.keys(venues), ...yearEndPaths,
  ].filter(path => !publicSeo(path)?.archived);
  const xml = paths.map(path => "<url><loc>" + siteOrigin + path + "</loc></url>").join("");
  const result = withSitemapDates(xml);
  assert.equal(result.replace(/<lastmod>[^<]+<\/lastmod>/g, ""), xml);
  const undated = Array.from(result.matchAll(/<loc>([^<]+)<\/loc><\/url>/g), match => new URL(match[1]).pathname);
  // Revisar las omisiones deliberadas al publicar una tanda. Nunca completar con la fecha del build.
  assert.deepEqual(undated, ["/eventos"]);
});

test("El HTML inicial enlaza el catálogo público completo sin depender de JavaScript", () => {
  const source = readFileSync("public/sitemap.xml", "utf8");
  const paths = [
    ...Array.from(source.matchAll(/<loc>([^<]+)<\/loc>/g), m => new URL(m[1]).pathname),
    ...Object.keys(venues),
    ...yearEndPaths.filter(path => !publicSeo(path)?.archived),
  ].filter(path => !publicSeo(path)?.archived);
  const published = new Set(paths);
  assert.equal(published.size, paths.length);
  const reached = new Set(["/"]);
  for (const path of reached) {
    const page = publicSeo(path)!;
    assert.equal(page?.canonical, siteOrigin + path);
    assert.equal(page.archived, false);
    // Pages outside the catalog can also link to forms, social profiles or campaigns.
    const links = venueCategoryPage(path) ? pageLinks(path) :
      Array.from(publicNavigation(page).matchAll(/<a href="([^"]+)"/g), match => match[1]);
    for (const href of links) {
      assert.ok(published.has(href), href);
      reached.add(href);
    }
  }
  assert.deepEqual(reached, published);
  assert.match(publicSeo("/fin-de-ano/guia")!.title, guideArchived ? /Edición finalizada/ : /Guía de fiestas/);
  assert.equal(yearEndPaths.filter(path => publicSeo(path)?.archived).length, 27);
});

test("Cada ciudad enlaza sus fichas una sola vez, incluso fuera de las destacadas", () => {
  for (const [path, city] of [["/san-bernardino", "San Bernardino"], ["/asuncion", "Asunción"]]) {
    const page = publicSeo(path)!;
    assert.equal(page.heading, "Bares y discotecas en " + city);
    const links = [...publicNavigation(page).matchAll(/href="(\/(?:bar|club)\/[^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(links.sort(), Object.keys(details).filter(p => details[p as keyof typeof details].city === city).sort());
  }
  assert.match(publicSeo("/club/sanber-papaya-park")!.title, /Papaya Park.*Fechas y entradas en San Bernardino/);
  assert.match(publicSeo("/club/sanber-amelia")!.description, /Lauta.*03:00/);
  assert.match(publicSeo("/bar/sanber-hetu")!.title, /HETŪ Sunset Bar – Horarios en San Bernardino/);
  for (const name of ["anormal", "qmas"]) {
    const page = publicSeo("/club/" + name)!;
    assert.match(page.title, /Boliche en Asunción/);
    assert.equal(venueSchema(page)?.["@type"], "NightClub");
  }
});

test("Guía y convocatoria tienen distintas intenciones y el listado inicial respeta las fechas de Paraguay", () => {
  const guide = publicSeo("/fin-de-ano/guia")!;
  const call = publicSeo("/fin-de-ano")!;
  assert.match(guide.title, /Edición finalizada/);
  assert.match(call.title, /Sumá tu fiesta/);
  assert.ok(!publicNavigation(call).includes('href="/fin-de-ano/guia"'));
  for (const path of ["/fin-de-ano/guia", ...yearEndPaths]) {
    const page = publicSeo(path)!;
    assert.equal(page.archived, true);
    assert.equal(page.canonical, siteOrigin + path);
    assert.deepEqual(publicSchemas(page), []);
    assert.match(renderPage(publicTemplate, page), /name="robots" content="noindex/);
  }
  const rows = publicNavigation(guide).split("</li>");
  for (const party of parties) {
    const href = "/fin-de-ano/fiesta/" + party.slug;
    const matches = rows.filter(row => row.includes('href="' + href + '"'));
    if (publicSeo(href)!.archived) {
      assert.equal(matches.length, 0);
      continue;
    }
    assert.equal(matches.length, 1);
    const [row] = matches;
    assert.ok(row.includes('<time datetime="' + party.date + '">'));
    assert.ok(row.includes(party.place + " · " + party.city));
    assert.equal(row.match(/\b\d{2}:\d{2}\b/)?.[0] ?? "", party.start);
  }
});

const servicePreviews: Record<string, { title: string; description: string }> = {
  "/bar/chinchilla": {
    title: "Chinchilla – Horarios y reservas en Asunción | TAIRET",
    description: "Consultá la carta de Chinchilla y reservá por WhatsApp con el bar. Mirá los horarios y cómo llegar a Ciudad Nueva, Asunción.",
  },
  "/club/ce-la-vie": {
    title: "Cé La Vie – Discoteca en Asunción · Entradas y mesas | TAIRET",
    description: "Consultá entradas y mesas para Cé La Vie en Plaza Moiety, Asunción. Mirá el horario de los sábados, la edad mínima y cómo llegar.",
  },
  "/bar/koape-rooftop": {
    title: "Ko’ape Rooftop – Horarios y reservas en Asunción | TAIRET",
    description: "Mirá la carta de Ko’ape Rooftop y consultá horarios y reservas por WhatsApp. Fijate cómo llegar a la terraza del Edificio Zenith, zona Félix Bogado.",
  },
};

test("Los perfiles públicos tienen una única URL y metadatos propios antes de cargar React", () => {
  for (const [path, name] of Object.entries(venues)) {
    const entry = publicSeo(path);
    assert.deepEqual(entry, publicSeo(path, name));
    assert.equal(publicSeo(path, "Nombre vigente")?.heading, "Nombre vigente");
    assert.match(path, /^\/(bar|club)\/[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(entry && entry.title.includes(name));
    const v = details[path as keyof typeof details];
    assert.ok(entry.title.includes(v.city));
    const preview = servicePreviews[path];
    if (preview) {
      assert.equal(entry.title, preview.title);
      assert.equal(entry.description, preview.description);
      assert.equal(entry.heading, name);
      assert.equal(venueSchema(entry)!.description, v.description);
      assert.ok(entry.description.length <= 160);
      const document = renderPage(publicTemplate, entry);
      assert.ok(document.includes("<p>" + v.description + "</p>"));
      for (const tag of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
        assert.equal(document.split(tag + ' content="' + preview.description + '"').length, 2);
      }
    } else assert.ok(entry.description.includes(v.description));
    assert.equal(publicSeo(path, name, "otro-id")?.venue, undefined);
    assert.equal(indexedVenueAddress(path, v.id, name, v.city), v.address);
    assert.equal(indexedVenueAddress(path, "otro-id", name, v.city), undefined);
    assert.equal(indexedVenueAddress(path, v.id, "otro nombre", v.city), undefined);
    assert.equal(indexedVenueAddress(path, v.id, name, "otra ciudad"), undefined);
    assert.equal(publicSeo(path, "Nombre vigente")?.venue, undefined);
    assert.equal(entry?.canonical, siteOrigin + path);
    assert.equal(entry?.archived, false);
  }
});

test("Cada categoría enlaza los locales de su ciudad y las fichas vuelven a su categoría", () => {
  for (const [type, category] of [["bar", "bares"], ["club", "discotecas"]]) {
    const country = pageLinks("/" + category);
    for (const [city, label] of [["asuncion", "Asunción"], ["san-bernardino", "San Bernardino"]]) {
      const path = "/" + city + "/" + category;
      const selected = Object.entries(details).filter(([href, v]) => href.startsWith("/" + type + "/") && v.city === label);
      assert.ok(selected.length);
      assert.ok(country.includes(path));
      assert.ok(pageLinks("/" + city).includes(path));
      const byName = selected.sort(([a], [b]) => venues[a as keyof typeof venues].localeCompare(venues[b as keyof typeof venues], "es"));
      assert.deepEqual(pageLinks(path).filter(href => /^\/(bar|club)\//.test(href)), byName.map(([href]) => href));
      for (const [href] of selected) {
        assert.ok(country.includes(href));
        assert.equal(venueCategory(href), path);
        assert.deepEqual(pageLinks(href).slice(0, 2), [path, "/" + city]);
      }
    }
  }
});

test("Las seis categorías tienen contenido propio, enlaces directos y listas de locales por zona", () => {
  const template = readFileSync("index.html", "utf8");
  const pages = ["/bares", "/discotecas", "/asuncion/bares", "/asuncion/discotecas",
    "/san-bernardino/bares", "/san-bernardino/discotecas"];
  assert.equal(new Set(pages.map(p => publicSeo(p)?.title)).size, pages.length);
  assert.equal(new Set(pages.map(p => publicSeo(p)?.description)).size, pages.length);
  for (const path of pages) {
    const category = venueCategoryPage(path)!;
    const html = renderPage(template, publicSeo(path));
    assert.ok(html.includes('<h1 id="catalog-title" itemprop="name">' + category.heading + "</h1>"));
    assert.ok(html.includes('itemref="catalog-title"'));
    const intro = html.match(/<\/h1><p>(.*?)<\/p>/)?.[1] ?? "";
    assert.equal(intro.replace(/<[^>]+>/g, ""), category.intro);
    const national = path.split("/").length === 2;
    const targets = national ? ["/asuncion" + path, "/san-bernardino" + path] : [path.slice(0, path.lastIndexOf("/"))];
    assert.deepEqual(Array.from(intro.matchAll(/<a href="([^"]+)"/g), match => match[1]), targets);
    const links = pageLinks(path);
    assert.equal(new Set(links).size, links.length);
    assert.deepEqual(links.slice(0, targets.length), targets);
    assert.match(html, /itemtype="https:\/\/schema.org\/ItemList"/);
    assert.doesNotMatch(html, /MPH8\+97M|href="[^"]+[?]zones=/);
    for (const link of category.related) {
      assert.ok(link !== path && pages.includes(link));
      assert.ok(links.includes(link));
      assert.ok(html.includes(venueCategoryPage(link)!.heading));
    }
    const rows = html.split('<li itemprop="itemListElement"').slice(1).map(row => row.split("</li>")[0]);
    const expected = Object.keys(details).filter(href =>
      national ? venueCategory(href)?.endsWith(path) : venueCategory(href) === path);
    assert.equal(rows.length, expected.length);
    for (const [i, row] of rows.entries()) {
      const href = row.match(/href="([^"]+)"/)![1] as keyof typeof details;
      const v = publicSeo(href)!.venue!;
      const area = v.area ?? v.discoveryArea;
      assert.ok(expected.includes(href) && row.includes(venues[href]));
      assert.ok(row.includes('itemprop="position" content="' + (i + 1) + '"'));
      assert.ok(row.includes(categoryLocation(v.city, area)));
      assert.ok(row.includes(v.city === "San Bernardino" ? v.city : area || v.city));
      assert.doesNotMatch(row, /Frente al lago|Plaza Moiety|Austria 1688|Av\. España|Edificio Zenith|Zona de Av\./i);
    }
  }
});

test("Las zonas editoriales corresponden a la sede y no sustituyen la ubicación de un adherido", () => {
  const category = publicSeo("/asuncion/bares")!;
  assert.equal(category.title, "Bares en Asunción por zona | Horarios y reservas | TAIRET");
  assert.match(renderPage(publicTemplate, category), /Compará bares en .*Asunción.* por zona, horarios, carta y reservas\./);
  for (const [path, area] of [["/bar/koape-rooftop", "Félix Bogado"], ["/bar/mala-vecina", "Zona Shopping del Sol"]] as const) {
    const row = scheduleSource(path);
    const [latitude, longitude] = details[path].geo;
    const project = (fields: Partial<Parameters<typeof venueIndex>[0][number]>) =>
      venueIndex([{ ...row, location: null, latitude, longitude, ...fields }], details)[path];
    for (const route of ["/bares", "/asuncion/bares"]) {
      assert.ok(publicNavigation(publicSeo(route)!).includes(venues[path] + "</span></a> · " + area));
    }
    assert.equal(project({}).discoveryArea, area);
    assert.equal(project({}).district, path === "/bar/mala-vecina" ? "Ycuá Satí" : undefined);
    assert.equal(project({ district: null }).district, undefined);
    assert.equal(project({ location: "Centro" }).district, undefined);
    assert.equal(project({ longitude: longitude + 0.01 }).district, undefined);
    assert.equal(project({ commercial_mode: "affiliated" }).district, undefined);
    assert.throws(() => project({ discoveryArea: "Zona no aprobada" }), /zona de catálogo/);
    assert.equal(project({ discoveryArea: null }).discoveryArea, undefined);
    assert.equal(project({ address: "Otra dirección" }).discoveryArea, undefined);
    assert.equal(project({ longitude: longitude + 0.001 }).discoveryArea, undefined);
    assert.equal(project({ commercial_mode: "affiliated" }).discoveryArea, undefined);
    assert.equal(project({ location: "Centro" }).discoveryArea, undefined);
    assert.equal(project({ location: "Centro" }).area, "Centro");
  }
  const profile = renderPage(publicTemplate, publicSeo("/bar/mala-vecina"));
  assert.match(profile, /Ycuá Satí · Asunción/);
  assert.match(profile, /Austria 1688, segundo piso de 1688 Resto/);
  assert.doesNotMatch(profile, /Shopping del Sol/);
  assert.doesNotMatch(publicNavigation(category), /Ycuá Satí/);
});

test("Ciudad, perfil y lista priorizan la categoría de su ciudad sin duplicar enlaces", () => {
  for (const href of Object.keys(venues)) {
    const category = venueCategory(href)!;
    const city = category.slice(0, category.lastIndexOf("/"));
    for (const route of [href, city, category.slice(city.length)]) {
      const links = pageLinks(route);
      assert.ok(links.indexOf(category) >= 0 && links.indexOf(category) < 2);
      assert.equal(links.filter(link => link === category).length, 1);
    }
  }
  assert.match(publicNavigation(publicSeo("/bares")!), /Ciudad Nueva · Asunción · Bar cultural/);
  assert.match(publicNavigation(publicSeo("/asuncion/bares")!), /Costanera · Bar flotante/);
  assert.match(publicSeo("/asuncion/discotecas")!.title, /Discotecas y boliches en Asunción/);
  assert.match(publicSeo("/club/sanber-papaya-park")!.description, /02\/01\/2027 al 06\/02\/2027/);
});

test("La Carossa mantiene la excepción del 01/01 y el inicio del horario corrido en ficha y categorías", () => {
  const template = readFileSync("index.html", "utf8");
  for (const route of ["/bar/sanber-la-carossa", "/bares", "/san-bernardino/bares"]) {
    const html = renderPage(template, publicSeo(route));
    assert.ok(html.includes("01/01/2027 · 19:00–00:00 hs"), route);
    assert.ok(html.includes("Desde el 02/01/2027 · Lun a Dom: 12:00–00:00 hs"), route);
  }
});

test("PuraPinta y Villa Aurora distinguen temporada de semana permanente en el HTML inicial", () => {
  const template = readFileSync("index.html", "utf8");
  const path = "/bar/sanber-purapinta";
  for (const route of [path, "/bares", "/san-bernardino/bares"]) {
    const html = renderPage(template, publicSeo(route));
    const segment = route === path ? html : html.split('href="' + path + '"')[1].split("</li>")[0];
    assert.match(segment, /Horarios de temporada/);
    assert.doesNotMatch(segment, /Horario habitual/);
    for (const line of details[path].editorialHours.filter(h => !h.endsWith("Cerrado"))) {
      assert.equal(segment.split(line).length, 2);
    }
  }
  const villa = renderPage(template, publicSeo("/bar/sanber-villa-aurora"));
  assert.match(villa, /Horario de temporada/);
  assert.equal(venueSchema(publicSeo("/bar/sanber-villa-aurora"))?.openingHoursSpecification, undefined);
  const shifts = venueSchema(publicSeo(path))?.openingHoursSpecification ?? [];
  const weekends = ["Friday", "Saturday"];
  const weekdays = ["Tuesday", "Wednesday", "Thursday", "Sunday"];
  assert.deepEqual(shifts.map(s => [s.validFrom, s.validThrough, s.dayOfWeek, s.opens, s.closes]), [
    ["2026-12-01", "2026-12-31", weekends, "18:00:00", "01:00:00"],
    ["2027-01-01", "2027-01-31", weekdays, "18:00:00", "00:00:00"],
    ["2027-01-01", "2027-01-31", weekends, "18:00:00", "01:00:00"],
    ["2027-02-01", "2027-02-28", weekdays, "18:00:00", "00:00:00"],
    ["2027-02-01", "2027-02-28", weekends, "18:00:00", "01:00:00"],
  ]);
});

test("Amelia distingue la apertura de la madrugada y conserva las cinco noches sin inventar horario del cierre", () => {
  const path = "/club/sanber-amelia";
  const row = JSON.parse(readFileSync("content/san-bernardino/sanber-amelia.json", "utf8"));
  const entry = venueIndex([row], details)[path];
  assert.deepEqual(entry, details[path]);
  assert.equal(publicSeo(path)!.title, "Amelia Sanber – Fecha de apertura en San Bernardino | TAIRET");
  assert.deepEqual(entry.dates.map(d => d.iso), [2, 9, 16, 23, 30].map(d => "2027-01-" + String(d).padStart(2, "0")));
  assert.equal(entry.dates[0].showArtist, "Lauta");
  assert.equal(entry.dates[0].showDate, "2027-01-03");
  assert.ok(entry.dates.slice(1).every(d => !d.showDate && d.announcement?.endsWith("23:55")));
  assert.ok(entry.dates.every(d => d.hours === "21:30 hs"));
  const [hours, program] = renderPage(publicTemplate, publicSeo(path)).split("<h2>Entradas por fecha</h2>");
  assert.doesNotMatch(hours.split("<h2>Horarios</h2>")[1], /Lauta|Kchiporros|FMK|03:00|23:55/);
  for (const d of entry.dates) assert.ok(program.includes(d.announcement!));
  assert.doesNotMatch(program, /06\/02\/2027/);
  assert.deepEqual(venueIndex([{ ...row, commercial_mode: "affiliated" }], details)[path].dates, []);
  const rescheduled = venueIndex([{ ...row, hours: ["02/01/2027: 21:30 hs · Otra programación"] }], details)[path];
  assert.equal(rescheduled.dates[0].showArtist, undefined);
});

test("Papaya muestra la ciudad en ambas categorías y conserva la ruta en su ficha", () => {
  const path = "/club/sanber-papaya-park";
  const venue = details[path];
  const reference = placeReference(venue.city, venue.area, venue.address);
  assert.equal(reference, "Ruta San Bernardino–Altos");
  for (const listing of ["/discotecas", "/san-bernardino/discotecas"]) {
    const row = publicNavigation(publicSeo(listing)!).split('href="' + path + '"')[1].split("</li>")[0];
    assert.equal(categoryLocation(venue.city, venue.area), "San Bernardino");
    assert.equal(row.match(/San Bernardino/g)?.length, 1);
    assert.ok(!row.includes(reference));
  }
  assert.ok(renderPage(readFileSync("index.html", "utf8"), publicSeo(path)).includes(reference));
  assert.equal(categoryLocation("Asunción", "Carmelitas"), "Carmelitas");
});

test("Las tarjetas usan la zona registrada o la ciudad y las fichas conservan la dirección", () => {
  assert.equal(categoryLocation("Asunción", null), "Asunción");
  assert.equal(categoryLocation("San Bernardino", "Colón"), "San Bernardino");
  for (const href of ["/bar/sanber-hetu", "/club/wynwood-asuncion", "/bar/mala-vecina"]) {
    const page = publicSeo(href)!;
    const html = renderPage(readFileSync("index.html", "utf8"), page);
    assert.ok(html.includes(page.venue!.address), href);
  }
  assert.match(renderPage(readFileSync("index.html", "utf8"), publicSeo("/club/space")), /madrugada del sábado/);
});

test("La categoría de Sanber vincula artistas con su fecha y planes con cada bar, sin afirmar disponibilidad", () => {
  const navigation = (path: string) => publicNavigation(publicSeo(path)!);
  const bars = navigation("/san-bernardino/bares");
  assert.match(bars, /Atardecer · Vista al lago/);
  assert.match(bars, /Meriendas · Cenas/);
  assert.match(bars, /Admite mascotas/);
  assert.match(bars, /Tiene mesa de pool/);
  for (const [path, venue] of Object.entries(details)) {
    const category = venueCategory(path)!;
    for (const listing of [category, category.slice(category.lastIndexOf("/"))]) {
      const html = navigation(listing);
      const row = html.split('href="' + path + '"')[1].split("</li>")[0];
      assert.doesNotMatch(row, /Abierto ahora|Hoy:|Sin informar|undefined/);
      for (const hours of venue.regularHours.filter(h => !h.endsWith(": Cerrado"))) {
        assert.ok(row.includes(hours), listing + " " + path + " " + hours);
      }
      for (const date of venue.dates) {
        assert.ok(row.includes('datetime="' + date.iso + '"') && row.includes(date.hours));
        if ("announcement" in date && date.announcement) {
          assert.equal(row.includes(date.announcement), listing === "/san-bernardino/discotecas");
        }
      }
      if ("barService" in venue && venue.barService) assert.ok(row.includes(venue.barService.label));
      if (path === "/bar/sanber-purapinta") assert.doesNotMatch(row, /Horario habitual/);
    }
  }
});

test("El HTML y los datos estructurados solo describen fichas públicas y conservan la identidad", () => {
  const template = readFileSync("index.html", "utf8");
  assert.deepEqual(Object.keys(venues), Object.keys(details));
  assert.deepEqual(venueIndex([], details), details);
  // A visibility-only withdrawal drops the old index entry even with no replacement rows.
  const retired = "/bar/retirado-de-prueba";
  assert.deepEqual(venueIndex([], { ...details, [retired]: details["/bar/chinchilla"] }), details);
  assert.equal(publicSeo(retired), undefined);
  assert.equal(venueCategory(retired), undefined);
  for (const [path, v] of Object.entries(details)) {
    const page = publicSeo(path)!;
    const html = renderPage(template, page);
    const schema = venueSchema(page)!;
    assert.equal(schema["@id"], siteOrigin + path + "#local");
    assert.equal(schema["@type"], path.startsWith("/club/") ? "NightClub" : "BarOrPub");
    assert.equal(schema.address.addressLocality, v.city);
    assert.equal(schema.url, page.canonical);
    if (v.geo) assert.deepEqual([schema.geo?.latitude, schema.geo?.longitude], v.geo);
    for (const line of v.regularHours) assert.ok(html.includes(line));
    if (v.minAge) assert.ok(html.includes("+" + v.minAge));
    for (const date of v.dates) {
      assert.ok(html.includes('datetime="' + date.iso + '"'));
      assert.ok(html.includes(date.hours));
    }
    assert.ok(html.includes(v.address));
    assert.ok(html.includes(v.description));
    const blocks = [...html.matchAll(/<script id="tairet-venue-schema" type="application\/ld\+json">(.*?)<\/script>/g)];
    assert.equal(blocks.length, 1);
    assert.deepEqual(JSON.parse(blocks[0][1]), schema);
    assert.deepEqual(JSON.parse(blocks[0][1]), publicSchemas(page).find(([id]) => id === schemaIds.venue)?.[1]);
    assert.doesNotMatch(blocks[0][1], /commercial_mode|aggregateRating|offers|ReserveAction|"openingHours"|wa\.me|telephone/i);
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

test("El horario estructurado usa el día civil de inicio y respeta los dos turnos de una jornada", () => {
  const weekly = (path: string) => venueSchema(publicSeo(path))?.openingHoursSpecification;
  const shift = (dayOfWeek: string[], opens: string, closes: string) => ({
    "@type": "OpeningHoursSpecification", dayOfWeek, opens, closes,
  });
  assert.deepEqual(weekly("/bar/chinchilla"), [
    shift(["Wednesday", "Thursday", "Friday", "Saturday"], "19:00:00", "02:00:00"),
    shift(["Sunday"], "18:00:00", "01:00:00"),
  ]);
  assert.deepEqual(weekly("/bar/sanber-kessel"), [
    shift(["Friday"], "18:00:00", "00:00:00"),
    shift(["Saturday"], "12:00:00", "15:00:00"),
    shift(["Saturday"], "18:00:00", "01:00:00"),
    shift(["Sunday"], "12:00:00", "18:00:00"),
  ]);
  assert.deepEqual(weekly("/club/space"), [shift(["Saturday"], "00:00:00", "06:00:00")]);
  const page = publicSeo("/club/space")!;
  const midnight = (midnightNextDays?: string[]) => venueSchema({
    ...page, venue: { ...page.venue!, regularHours: ["Dom: 00:00–04:00 hs"], midnightNextDays },
  })?.openingHoursSpecification;
  assert.deepEqual(midnight(), [shift(["Sunday"], "00:00:00", "04:00:00")]);
  assert.deepEqual(midnight(["sun"]), [shift(["Monday"], "00:00:00", "04:00:00")]);
});

test("La agenda, los horarios de temporada, las reservas privadas y las horas sin cierre no son aperturas semanales", () => {
  for (const path of [
    "/bar/sanber-hetu", "/bar/sanber-villa-aurora",
    "/club/sanber-amelia", "/club/sanber-papaya-park", "/club/mccarthys-irish-pub",
  ]) {
    assert.ok(!("openingHoursSpecification" in venueSchema(publicSeo(path))!), path);
  }
  const page = publicSeo("/bar/chinchilla")!;
  const regularHours = ["Lun: Solo eventos privados", "Mar: Desde las 18:00", "Mié: 21:00–21:00 hs",
    "Jue: 20:60–01:00 hs", "Vie: 20:00–25:00 hs", "Sáb: 21:00–04:00 hs · fecha especial", "Dom: 19:00–02:00 hs"];
  const schema = venueSchema({ ...page, venue: { ...page.venue!, regularHours } })!;
  assert.deepEqual(schema.openingHoursSpecification, [
    { "@type": "OpeningHoursSpecification", dayOfWeek: ["Sunday"], opens: "19:00:00", closes: "02:00:00" },
  ]);
});

test("Las categorías de bares describen opciones de reserva y las discotecas conservan entradas y mesas", () => {
  for (const city of ["", "/asuncion", "/san-bernardino"]) {
    assert.match(publicSeo(city + "/bares")!.description, /reserva/);
    assert.match(publicSeo(city + "/discotecas")!.description, /entradas y mesas/);
  }
  assert.equal(publicSeo("/san-bernardino/bares")!.title, "Bares en San Bernardino | Cartas, horarios y reservas | TAIRET");
  assert.equal(publicSeo("/san-bernardino/discotecas")!.title, "Discotecas y boliches en San Bernardino | Fechas | TAIRET");
});

test("La descripción, el HTML y el marcado distinguen reservas, consultas e ingreso sin reserva", () => {
  const template = readFileSync("index.html", "utf8");
  for (const [path, label, accepts] of [
    ["/bar/sanber-hetu", "Reservas por Fiweex", true],
    ["/bar/sanber-kessel", "Reservas por WhatsApp", true],
    ["/bar/sanber-purapinta", "Reservas por WhatsApp", true],
    ["/bar/sanber-villa-aurora", "Consultas por WhatsApp", undefined],
    ["/bar/mala-vecina", "Sin reservas", false],
  ] as const) {
    const page = publicSeo(path)!;
    const html = renderPage(template, page);
    assert.ok(page.description.includes(label));
    assert.ok(html.includes("<p>" + label + "</p>"));
    assert.equal(venueSchema(page)!.acceptsReservations, accepts);
    if (accepts === undefined) assert.doesNotMatch(html, /acceptsReservations|Reservas por/);
    assert.doesNotMatch(html, /wa\.me|fiweex\.com|ReserveAction|commercial_mode/);
  }
  for (const path of Object.keys(venues).filter(p => p.startsWith("/club/"))) {
    assert.equal(venueSchema(publicSeo(path))!.acceptsReservations, undefined);
    assert.equal(publicSeo(path)!.venue!.barService, undefined);
  }
});

test("El cambio de canal conserva la URL e identidad y solo anuncia una solicitud online con un horario habilitado", () => {
  const path = "/bar/los-lopez-bar-de-rio";
  const { id } = details[path];
  const closed = { closed: true, ranges: [] };
  const days = { mon: closed, tue: closed, wed: closed, thu: closed, fri: closed, sat: closed, sun: closed };
  const opening_hours: OpeningHoursV1 = { version: 1, timezone: "America/Asuncion",
    days: { ...days, sat: { closed: false, ranges: [{ start: "18:00", end: "02:00" }] } } };
  const row = { ...scheduleSource(path), additional_info: [] as string[], opening_hours, phone: "12345678" };
  const project = (extra: Partial<typeof row> & { whatsapp?: string }) => venueIndex([{ ...row, ...extra }], details)[path].barService;
  const fiweex = ["Reservas por Fiweex: https://fiweex.com/reservas_portal_bienvenida/test"];
  assert.equal(project({}), undefined);
  assert.equal(project({ whatsapp: "inválido" }), undefined);
  assert.equal(project({ additional_info: ["Reservas por Fiweex: https://example.org"] }), undefined);
  assert.equal(project({ additional_info: fiweex })?.label, "Reservas por Fiweex");
  assert.equal(project({ whatsapp: "12345678", additional_info: fiweex })?.label, "Reservas por WhatsApp");
  assert.equal(project({ whatsapp: "12345678", additional_info: ["Sin reservas"] })?.acceptsReservations, false);
  assert.equal(project({ commercial_mode: undefined }), undefined);
  assert.equal(project({ commercial_mode: "affiliated", additional_info: fiweex }), undefined);
  assert.equal(project({ commercial_mode: "affiliated_active", opening_hours: { ...opening_hours, days } }), undefined);
  const active = project({ commercial_mode: "affiliated_active" });
  assert.equal(active?.acceptsReservations, true);
  const original = publicSeo(path)!;
  const online = publicSeo(path, row.name, id, active)!;
  const removed = publicSeo(path, row.name, id, null)!;
  assert.match(online.description, /Solicitá tu reserva en TAIRET/);
  assert.doesNotMatch(removed.description, /reserva|WhatsApp/i);
  assert.equal(venueSchema(removed)!.acceptsReservations, undefined);
  for (const page of [online, removed]) {
    assert.equal(page.title, original.title);
    assert.equal(page.canonical, original.canonical);
    assert.equal(venueSchema(page)!["@id"], venueSchema(original)!["@id"]);
  }
  assert.equal(publicSeo(path, row.name, "otro-id", active)?.venue, undefined);
  assert.deepEqual(publicSeo(path), original);
});

test("La carta de un bar se conserva al adherirse, independientemente del canal de reserva", () => {
  const path = "/bar/chinchilla";
  const row = scheduleSource(path);
  const gallery = [...row.gallery, { kind: "menu", path: "locales/chinchilla/carta.pdf" }];
  const template = readFileSync("index.html", "utf8");
  const opening_hours = JSON.parse(readFileSync("content/asuncion/chinchilla.json", "utf8")).opening_hours;
  for (const [commercial_mode, notes, label, accepts] of [
    ["informational", ["Sin reservas"], "Sin reservas", false],
    ["informational", ["Consultas por WhatsApp"], "Consultas por WhatsApp", undefined],
    ["affiliated", ["Consultas por WhatsApp"], undefined, undefined],
    ["affiliated", [], undefined, undefined],
    ["affiliated_active", [], "Solicitá tu reserva en TAIRET", true],
  ] as const) {
    const next = venueIndex([{ ...row, gallery, commercial_mode, opening_hours,
      additional_info: [...notes], phone: "12345678" }], details)[path];
    assert.deepEqual(next.topics, { menu: true });
    assert.equal(next.barService?.label, label);
    const page = publicSeo(path, row.name, row.id, next.barService ?? null, next.topics)!;
    assert.equal(venueSchema(page)!.acceptsReservations, accepts);
    assert.equal(page.canonical, siteOrigin + path);
    const html = renderPage(template, { ...page, venue: next });
    assert.ok(html.includes("<p>Carta</p>"));
    if (label) assert.ok(html.includes("<p>" + label + "</p>"));
    assert.doesNotMatch(html, /12345678|carta\.pdf|Reservas por WhatsApp|ReserveAction/);
  }
  for (const menu of [{ kind: "menu", path: "   " }, { ...gallery[1], url: "" }]) {
    const next = { ...row, gallery: [...row.gallery, menu], commercial_mode: "affiliated" };
    assert.equal(venueIndex([next], details)[path].topics, undefined);
  }
});

test("El generador conserva identidad y excluye estados comerciales y datos de contacto", () => {
  const path = "/bar/chinchilla";
  const row = scheduleSource(path);
  for (const commercial_mode of ["informational", "affiliated", "affiliated_active", null]) {
    const update = { ...row, commercial_mode, phone: "privado", ticket_price: 10, promotions: ["solo hoy"] };
    const entry = venueIndex([update], details)[path];
    const { regularHours, dates, attributes, minAge, barService, topics, ...identity } = details[path];
    assert.equal(topics.menu, true);
    assert.equal(entry.topics, undefined); // new gallery contains only a cover
    assert.equal(barService.label, "Reservas por WhatsApp");
    assert.deepEqual(entry, commercial_mode?.startsWith("affiliated")
      ? { ...identity, regularHours: [], dates: [], attributes: [], minAge: null }
      : { ...identity, regularHours, dates, attributes, minAge });
  }
  assert.throws(() => venueIndex([row, row], details), /repetida/);
  assert.throws(() => venueIndex([{ ...row, id: "otro" }], details), /identidad/);
  assert.throws(() => venueIndex([{ ...row, is_published: false }], details), /oculta/);
  assert.throws(() => venueIndex([{ ...row, visibility: "hidden" }], details), /oculta/);
  const club = { ...details["/club/wynwood-asuncion"], name: "Wynwood", slug: "wynwood-asuncion",
    type: "club", is_published: false, is_club_catalog_hidden: false,
    gallery: [{ kind: "cover", path: "locales/wynwood-asuncion/logo-" +
      details["/club/wynwood-asuncion"].image.split("/").pop()!.split("-")[0] + ".webp" }] };
  const { topics: earlier, ...identity } = details["/club/wynwood-asuncion"];
  assert.deepEqual(earlier, { tickets: true, tables: true });
  assert.deepEqual(venueIndex([club], details), { ...details, "/club/wynwood-asuncion": identity });
  assert.throws(() => venueIndex([{ ...club, is_club_catalog_hidden: true }], details), /oculta/);
  assert.throws(() => venueIndex([{ ...club, visibility: "hidden" }], details), /oculta/);
  assert.throws(() => venueIndex([{ ...row, slug: "sin-aprobar" }], details), /nombre y ruta/);
  assert.throws(() => venueIndex([{ ...row, gallery: [] }], details), /portada/);
  const page = publicSeo(path)!;
  const poisoned = { ...page, venue: { ...details[path], description: "</script><script>bad()</script>" } };
  assert.ok(!renderPage(readFileSync("index.html", "utf8"), poisoned).includes("<script>bad()"));
});

test("Una discoteca adherida solo anuncia secciones respaldadas por sus catálogos públicos", () => {
  const path = "/club/wynwood-asuncion";
  const row = { ...scheduleSource(path), commercial_mode: "affiliated_active",
    additional_info: ["Entradas: Oferta previa", "Mesas: Mesa anterior"], ticket_price: 51001 };
  const ticket = { id: "pase-local", name: "Pase de prueba", price: 0, is_free_pass: true, description: null };
  const catalog: ClubCatalog = { local_id: row.id, tickets: [ticket], tables: [] };
  const tables: ClubCatalog = { local_id: row.id, tickets: [],
    tables: [{ id: "mesa-local", name: "Mesa de prueba", price: 68991, capacity: 4, includes: null }] };
  const access: ClubAccessCatalog = { local_id: row.id, tickets: [{
    access_ticket_type_id: "entrada-local", name: "Entrada de prueba", description: null,
    price_gs: 72891, currency: "PYG", payment_kind: "paid", entries_per_unit: 1,
  }] };
  const project = (catalog?: ClubCatalog | null, accessCatalog?: ClubAccessCatalog | null,
    commercial_mode = row.commercial_mode) => venueIndex([{ ...row, commercial_mode, catalog, accessCatalog }], details)[path];
  assert.equal(project().topics, undefined);
  assert.equal(project(tables, access, "affiliated").topics, undefined);
  const legacy = { ...row, commercial_mode: null, catalog: tables, accessCatalog: access };
  assert.equal(venueIndex([legacy], details)[path].topics, undefined);
  assert.equal(venueIndex([{ ...legacy, commercial_mode: undefined }], details)[path].topics, undefined);
  assert.equal(project({ ...catalog, tickets: [{ ...ticket, is_free_pass: false, price: 51001 }] }).topics, undefined);
  assert.deepEqual(project(catalog, null).topics, { tickets: true });
  assert.deepEqual(project({ ...tables, local_id: "otro-local" }, access).topics, { tickets: true });
  assert.deepEqual(project(tables, { ...access, local_id: "otro-local" }).topics, { tables: true });
  const active = project(tables, access);
  assert.deepEqual(active.topics, { tickets: true, tables: true });
  const page = publicSeo(path, row.name, row.id, undefined, active.topics)!;
  assert.equal(page.title, publicSeo(path)!.title);
  const html = renderPage(readFileSync("index.html", "utf8"), { ...page, venue: active });
  assert.ok(html.includes("<p>Entradas · Mesas</p>"));
  assert.doesNotMatch(JSON.stringify(active) + html, /51001|68991|72891|de prueba|Oferta previa|Mesa anterior|entrada-local|mesa-local|payment_kind|ReserveAction|"offers"/);
  const empty = project({ ...tables, tables: [] }, { ...access, tickets: [] });
  assert.equal(empty.topics, undefined);
  const cleared = publicSeo(path, row.name, row.id, undefined, empty.topics ?? null)!;
  assert.equal(cleared.canonical, page.canonical);
  assert.doesNotMatch(cleared.title + cleared.description, /entradas|mesas/i);

  // A former opening-night deadline must not limit a new public catalog.
  const amelia = "/club/sanber-amelia";
  const source = { ...scheduleSource(amelia), commercial_mode: "affiliated_active" };
  const after = venueIndex([{ ...source, accessCatalog: { ...access, local_id: source.id } }], details)[amelia];
  assert.deepEqual(after.topics, { tickets: true });
  assert.deepEqual(after.dates, []);
  const facts = managedVenueFacts({ type: "club", commercial_mode: "affiliated_active", opening_hours: null,
    description: "Nueva programación en San Bernardino.", min_age: 21 });
  const live = publicSeo(amelia, source.name, source.id, undefined, after.topics, facts)!;
  assert.deepEqual(live.venue!.topics, after.topics);
  assert.deepEqual(live.venue!.dates, []);
  assert.match(live.description, /Nueva programación.*\+21/);
  assert.doesNotMatch(live.title + live.description + JSON.stringify(venueSchema(live)), /apertura|fechas|Lauta|\+18|02\/01\/2027/i);
  assert.equal(managedVenueFacts({ type: "club", commercial_mode: "informational", opening_hours: null }), undefined);
});

test("La adhesión conserva la URL de Papaya sin arrastrar fechas ni condiciones de la etapa informativa", () => {
  const path = "/club/sanber-papaya-park";
  const prior = details[path];
  const { id, city, address, description, image } = prior;
  const slug = path.split("/").pop()!;
  const hash = image.split("/").pop()!.split("-")[0];
  const gallery = [{ kind: "cover", path: "locales/" + slug + "/logo-" + hash + ".webp" }];
  const row = { id, slug, type: "club", name: venues[path], city, address, description, gallery };
  const html = readFileSync("index.html", "utf8");
  const page = publicSeo(path)!;
  assert.equal(venueIndex([{ ...row, commercial_mode: "informational" }], details)[path].dates.length, 6);
  for (const commercial_mode of ["affiliated", "affiliated_active"]) {
    const next = venueIndex([{ ...row, commercial_mode }], details)[path];
    assert.deepEqual(next.dates, []);
    assert.deepEqual(next.regularHours, []);
    assert.equal(next.id, id);
    assert.equal(next.image, image);
    const document = renderPage(html, { ...page, venue: next });
    assert.ok(document.includes('rel="canonical" href="' + siteOrigin + path + '"'));
    assert.doesNotMatch(document, /Entradas por fecha|Diego Maciel|2027-01-02/);
    const confirmed = venueIndex([{ ...row, commercial_mode, min_age: 21, attributes: ["Terraza"] }], details)[path];
    assert.equal(confirmed.minAge, 21);
    assert.deepEqual(confirmed.attributes, ["Terraza"]);
  }
});

function scheduleSource(path: keyof typeof details) {
  const { id, city, address, description, image } = details[path];
  const [, type, slug] = path.split("/");
  const hash = image.split("/").pop()!.split("-")[0];
  return {
    id, city, address, description, type, slug, name: venues[path], commercial_mode: "informational",
    gallery: [{ kind: "cover", path: "locales/" + slug + "/logo-" + hash + ".webp" }],
  };
}

test("Las fichas identifican la página canónica y distinguen servicios sin inventar una oferta", () => {
  const template = readFileSync("index.html", "utf8");
  const titles = new Set<string>(), descriptions = new Set<string>();
  for (const [path, name] of Object.entries(venues)) {
    const page = publicSeo(path)!;
    const schema = venueSchema(page)!;
    assert.ok(page.title.startsWith(name + " – ") && page.title.endsWith(" | TAIRET"));
    assert.equal(page.title.split(page.venue!.city).length, 2, path);
    assert.equal(schema.mainEntityOfPage["@id"], page.canonical);
    assert.equal(schema.mainEntityOfPage.name, page.title);
    assert.equal(schema.mainEntityOfPage.isPartOf["@id"], siteOrigin + "/#website");
    assert.equal(schema.name, name);
    assert.doesNotMatch(page.description, /comprá|disponible ahora|últimas mesas|abierto ahora|\bGs\.|₲/i);
    const source = renderPage(template, page);
    assert.ok(source.includes('property="og:title" content="' + page.title + '"'));
    assert.ok(source.includes('name="twitter:description" content="' + page.description + '"'));
    assert.equal(source.includes("<p>Carta</p>"), !!page.venue?.topics?.menu);
    assert.equal(source.includes("<p>Entradas · Mesas</p>"), !!(page.venue?.topics?.tickets && page.venue.topics.tables && !page.venue.topics.until));
    titles.add(page.title);
    descriptions.add(page.description);
  }
  assert.equal(titles.size, Object.keys(venues).length);
  assert.equal(descriptions.size, titles.size);
  assert.match(publicSeo("/club/wynwood-asuncion")!.title, /Discoteca en Asunción.*Entradas y mesas/);
  assert.match(publicSeo("/club/wynwood-asuncion")!.description, /sábados de 23:00 a 05:00.*\+21/);
  assert.match(publicSeo("/club/space")!.description, /madrugada del sábado/);
  assert.match(publicSeo("/club/mccarthys-irish-pub")!.description, /viernes a sábado desde las 22:00/);
  assert.match(publicSeo("/bar/chinchilla")!.title, /Horarios y reservas en Asunción/);
  assert.doesNotMatch(publicSeo("/bar/sanber-villa-aurora")!.title, /reservas/i);
  assert.doesNotMatch(publicSeo("/bar/mala-vecina")!.title, /reservas/i);
});

test("La carta y el canal de cada bar se actualizan de forma independiente", () => {
  for (const path of ["/bar/chinchilla", "/bar/koape-rooftop"] as const) {
    const { id } = details[path];
    const name = venues[path];
    for (const service of [
      { label: "Consultas por WhatsApp" }, { label: "Sin reservas", acceptsReservations: false },
      { label: "Reservas por Fiweex", acceptsReservations: true },
      { label: "Solicitá tu reserva en TAIRET", acceptsReservations: true }, null,
    ]) {
      const page = publicSeo(path, name, id, service, { menu: true })!;
      assert.match(page.description, /carta/);
      assert.ok(page.description.length <= 160);
      assert.doesNotMatch(page.description, /reservá por WhatsApp|reservas por WhatsApp/i);
      if (service) assert.ok(page.description.includes(service.label));
      else assert.doesNotMatch(page.description, /reserva|WhatsApp/i);
    }
    const noMenu = publicSeo(path, name, id, details[path].barService, null)!;
    assert.doesNotMatch(noMenu.description, /carta/i);
    assert.match(noMenu.description, /Reservas por WhatsApp/);
    const managed = publicSeo(path, name, id, null, null, {
      regularHours: [], dates: [], minAge: null, description: "Texto actualizado del local.",
    })!;
    assert.match(managed.description, /Texto actualizado/);
    assert.doesNotMatch(managed.description, /WhatsApp|reserva|carta|horario|Zenith|Ciudad Nueva/i);
  }
});

test("Cé La Vie solo describe secciones confirmadas sin anunciar ventas, cupos ni fechas vencidas", () => {
  const path = "/club/ce-la-vie";
  const page = (topics: Parameters<typeof publicSeo>[4]) =>
    publicSeo(path, venues[path], details[path].id, undefined, topics)!;
  assert.match(page({ tickets: true }).description, /Consultá entradas para Cé La Vie/);
  assert.doesNotMatch(page({ tickets: true }).description, /mesas/);
  assert.match(page({ tables: true }).description, /Consultá mesas para Cé La Vie/);
  assert.doesNotMatch(page({ tables: true }).description, /entradas/);
  for (const topics of [null, {}, { tickets: true, tables: true, until: "2025-12-31" }]) {
    assert.doesNotMatch(page(topics).description, /entradas|mesas|comprá|free pass|cupo/i);
  }
  const managed = publicSeo(path, venues[path], details[path].id, undefined, null, {
    regularHours: ["Vie: 22:00–04:00 hs"], dates: [], minAge: null, description: "Nueva programación.",
  })!;
  assert.match(managed.description, /Nueva programación.*viernes/);
  assert.doesNotMatch(managed.description, /Plaza Moiety|sábado|edad mínima|entradas|mesas/);
});

test("Al retirar una sección no se arrastran su título ni sus condiciones", () => {
  const path = "/club/wynwood-asuncion";
  const row = scheduleSource(path);
  const tickets = { ...row, additional_info: ["Entradas: General", "Beneficio de mesa: nota"] };
  const projected = venueIndex([tickets], details)[path];
  assert.deepEqual(projected.topics, { tickets: true });
  const priceOnly = venueIndex([{ ...row, ticket_price: 51001 }], details)[path];
  assert.deepEqual(priceOnly.topics, { tickets: true });
  assert.doesNotMatch(JSON.stringify(priceOnly), /51001|ticket_price/);
  const active = publicSeo(path, row.name, row.id, undefined, projected.topics)!;
  assert.match(active.title, /Entradas/);
  assert.doesNotMatch(active.description + active.title, /mesas/i);
  const removed = publicSeo(path, row.name, row.id, undefined, null)!;
  assert.doesNotMatch(removed.title + removed.description, /entradas|mesas/i);
  assert.equal(removed.canonical, active.canonical);
  const bar = "/bar/chinchilla";
  const missing = publicSeo(bar, venues[bar], details[bar].id, null, null)!;
  assert.doesNotMatch(missing.title + missing.description, /carta|reservas|WhatsApp/i);
  assert.equal(venueIndex([{ ...tickets, commercial_mode: "affiliated" }], details)[path].topics, undefined);
  assert.equal(venueIndex([{ ...tickets, additional_info: [] }], details)[path].topics, undefined);
});

test("El índice separa las madrugadas y conserva la vigencia al actualizar una ficha", () => {
  const club = "/club/space";
  const opening_hours = JSON.parse(readFileSync("content/asuncion/chinchilla.json", "utf8")).opening_hours;
  const days = opening_hours.days;
  days.thu = { closed: false, ranges: [{ start: "00:00", end: "06:00" }] };
  days.fri = { closed: false, ranges: [{ start: "00:00", end: "06:00", start_day_offset: 1 }] };
  const updated = venueIndex([{ ...scheduleSource(club), opening_hours }], details)[club];
  assert.deepEqual(updated.midnightNextDays, ["fri"]);
  assert.ok(updated.regularHours.includes("Vie: 00:00–06:00 hs"));
  delete days.fri.ranges[0].start_day_offset;
  assert.equal(venueIndex([{ ...scheduleSource(club), opening_hours }], details)[club].midnightNextDays, undefined);

  const bar = "/bar/sanber-villa-aurora";
  const row = scheduleSource(bar);
  assert.equal(venueIndex([row], details)[bar].seasonalHours, true);
  assert.equal(venueIndex([{ ...row, seasonalHours: false }], details)[bar].seasonalHours, undefined);
});

test("El índice conserva los turnos de temporada y distingue los eventos privados de la apertura al público", () => {
  for (const path of ["/bar/sanber-hetu", "/bar/sanber-purapinta", "/club/mccarthys-irish-pub"] as const) {
    const row = scheduleSource(path);
    const city = row.city === "Asunción" ? "asuncion" : "san-bernardino";
    const fixture = JSON.parse(readFileSync("content/" + city + "/" + row.slug + ".json", "utf8"));
    const venue = venueIndex([{ ...row, ...fixture }], details)[path];
    assert.deepEqual(venue.editorialHours, fixture.hours);
    assert.deepEqual(venue.editorialHours, details[path].editorialHours);
    assert.deepEqual(venue.regularHours, details[path].regularHours);
    assert.deepEqual(venue.dates, details[path].dates);
    assert.deepEqual(venueIndex([row], details)[path].editorialHours, fixture.hours);
    for (const mode of ["affiliated", "affiliated_active", null, undefined]) {
      assert.equal(venueIndex([{ ...row, commercial_mode: mode }], details)[path].editorialHours, undefined);
    }
    assert.equal(venueIndex([{ ...row, hours: [] }], details)[path].editorialHours, undefined);
  }
});

test("Los turnos parciales no inventan días entre dos aperturas ni un cierre para las horas de inicio", () => {
  for (const path of ["/bar/chinchilla", "/club/wynwood-asuncion"] as const) {
    const row = scheduleSource(path);
    const hours = ["Mié y Vie: 21:00–05:00 hs", "Sáb y Dom: Desde las 18:00"];
    const projected = venueIndex([{ ...row, hours }], details)[path];
    assert.deepEqual(projected.regularHours, ["Mié: 21:00–05:00 hs", "Vie: 21:00–05:00 hs", "Sáb a Dom: Desde las 18:00"]);
    assert.deepEqual(projected.editorialHours, hours);
    assert.deepEqual(projected.dates, []);
  }
});

test("El calendario editorial excluye notas, enlaces y artistas y deja fechas aisladas de discoteca en la agenda", () => {
  const path = "/bar/chinchilla";
  const row = scheduleSource(path);
  const hours = ["Jue: 18:00–01:00 hs", "Vie: DJ sin confirmar", "Línea interna",
    "31/12/2026: 12:00–16:00 hs", "01/01/2027: 19:00–00:00 hs · DJ invitado",
    "02/01/2027: https://example.org", "Enero 2027 · Sáb: https://example.org", "31/02/2027: 18:00 hs"];
  const venue = venueIndex([{ ...row, hours }], details)[path];
  assert.deepEqual(venue.regularHours, []);
  assert.deepEqual(venue.editorialHours, ["Jue: 18:00–01:00 hs", "31/12/2026: 12:00–16:00 hs", "01/01/2027: 19:00–00:00 hs"]);
  assert.deepEqual(venue.dates, [
    { iso: "2026-12-31", hours: "12:00–16:00 hs" }, { iso: "2027-01-01", hours: "19:00–00:00 hs" },
  ]);
  const club = "/club/wynwood-asuncion";
  const calendar = venueIndex([{ ...scheduleSource(club), hours: ["02/01/2027: 23:00 hs · DJ invitado"] }], details)[club];
  assert.deepEqual(calendar.dates, [{ iso: "2027-01-02", hours: "23:00 hs" }]);
  assert.equal(calendar.editorialHours, undefined);
  assert.deepEqual(calendar.regularHours, []);
  const mixed = venueIndex([{ ...scheduleSource(club), hours: ["Vie: 22:00–04:00 hs", "02/01/2027: 23:00 hs · DJ invitado"] }], details)[club];
  assert.deepEqual(mixed.editorialHours, ["Vie: 22:00–04:00 hs", "02/01/2027: 23:00 hs"]);
  const structured = JSON.parse(readFileSync("content/asuncion/chinchilla.json", "utf8"));
  const regular = venueIndex([{ ...row, ...structured, hours }], details)[path];
  assert.equal(regular.editorialHours, undefined);
  assert.deepEqual(regular.dates, []);
  assert.deepEqual(regular.regularHours, details[path].regularHours);
});

test("Sanber distingue la agenda de los clubes, los turnos dobles y los cierres estimados", () => {
  const papaya = details["/club/sanber-papaya-park"];
  assert.equal(papaya.dates.length, 6);
  assert.equal(papaya.regularHours.length, 0);
  assert.equal(details["/club/sanber-amelia"].dates[0].hours, "21:30 hs");
  assert.ok(papaya.dates.every(item => item.hours === "23:00 hs"));
  const htmlPapaya = renderPage(readFileSync("index.html", "utf8"), publicSeo("/club/sanber-papaya-park"));
  const [hours, tickets] = htmlPapaya.split("<h2>Entradas por fecha</h2>");
  assert.ok(hours.includes("<h2>Horarios</h2>"));
  for (const item of papaya.dates) {
    assert.ok(item.announcement);
    assert.ok(!hours.includes(item.announcement) && tickets.includes(item.announcement));
  }
  assert.match(details["/bar/sanber-kessel"].regularHours.join(" "), /12:00–15:00 hs \/ 18:00–01:00 hs/);
  assert.deepEqual(details["/bar/sanber-hetu"].regularHours, [
    "Lun a Mié: Cerrado", "Jue a Sáb: Desde las 18:00", "Dom: Cerrado",
  ]);
  assert.ok(details["/bar/sanber-villa-aurora"].regularHours.includes("Jue a Dom: 16:00–01:00 hs"));
  assert.deepEqual(details["/bar/sanber-purapinta"].regularHours, []);
  for (const venue of Object.values(details)) assert.doesNotMatch(venue.regularHours.join(" "), /\baprox\b/i);
  const html = renderPage(readFileSync("index.html", "utf8"), publicSeo("/san-bernardino/discotecas"));
  assert.ok(html.includes("Reggaeton · +18"));
  assert.ok(!html.includes("Wynwood"));
});

test("Los documentos mantienen sus canónicas y excluyen de búsqueda las campañas finalizadas", () => {
  for (const path of ["/", ...octoberPaths, "/halloween/fiesta/wave-milena-adamis"]) {
    const page = publicSeo(path);
    assert.ok(page, path);
    const canonicalPath = path === "/inicio" ? "/" : path === "/zona/asuncion" ? "/asuncion" : path === "/zona/san-bernardino" ? "/san-bernardino" : path;
    assert.equal(page.canonical, siteOrigin + canonicalPath);
    assert.equal(page.archived, path.startsWith("/halloween") || path === "/fin-de-ano/guia");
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
