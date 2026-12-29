// node tests/party-plan.browser.cjs <dist> <playwright-core> <chrome.exe>
const assert = require("node:assert/strict");
const { harness, QA } = require("./measurement-harness.cjs");
const [dist, playwrightModule, executablePath] = process.argv.slice(2);
const { chromium } = require(playwrightModule);
const guide = "/fin-de-ano/guia";
const key = "tairet:fin-2026:guardadas";
const start = new Date("2026-12-29T20:00:00-03:00");
const save = slug => '[data-hw-save="' + slug + '"]';
const profile = slug => '.fn-profile[data-slug="' + slug + '"]';
const link = slug => '.pp-profile[href$="/' + slug + '"]';
const pressed = (tab, slug, value) => tab.locator(save(slug) + '[aria-pressed="' + value + '"]').waitFor();
const planText = async page => new URL(await page.locator(".pp-actions a").getAttribute("href")).searchParams.get("text");

async function at(page, local) {
  await page.clock.setFixedTime(new Date(local + ":00-03:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}

async function scenario(browser, viewport) {
  const { context, page, errors, records, go } = await harness(browser, {
    dist, assets: dist,
    choice: { version: 3, savedAt: start.getTime(), external: false, analytics: false, advertising: false },
  });
  context.setDefaultTimeout(7500);
  try {
    const second = await context.newPage();
    second.on("pageerror", e => errors.push(String(e)));
    for (const tab of [page, second]) {
      await tab.setViewportSize(viewport);
      await tab.clock.setFixedTime(start);
      await tab.goto(QA + "/#" + guide);
      await tab.locator("#hw-grid").waitFor();
    }
    await Promise.all([page.locator(save("cover-new-year")).click(), second.locator(save("ox-grupo-flo")).click()]);
    await pressed(page, "cover-new-year", true);
    await pressed(second, "ox-grupo-flo", true);
    await page.reload();
    for (const tab of [page, second]) {
      await pressed(tab, "cover-new-year", true);
      await pressed(tab, "ox-grupo-flo", true);
    }
    await page.locator(".guide-actions button").last().click();
    const excluded = page.locator(".pp-item").filter({ has: page.locator(link("cover-new-year")) }).getByRole("checkbox");
    await excluded.uncheck();
    assert.match(await planText(page), /\/plan\?f=ox$/);
    await page.locator(link("ox-grupo-flo")).click();
    await page.locator(profile("ox-grupo-flo") + " .dis-profile-back").click();
    await page.locator(".party-plan[open]").waitFor();
    assert.equal(await excluded.isChecked(), false);
    assert.match(await planText(page), /\/plan\?f=ox$/);
    await second.locator(save("ox-grupo-flo")).click();
    await page.locator(link("ox-grupo-flo")).waitFor({ state: "detached" });
    assert.equal(await page.locator(".pp-actions a").count(), 0);
    await page.locator(".pp-head button").click();
    await page.locator(".party-plan").waitFor({ state: "detached" });
    await pressed(page, "ox-grupo-flo", false);
    await page.locator(".hp-map-heading button").click();
    await page.getByRole("button", { name: "Fiesta siguiente" }).click();
    const map = page.locator(".hp-map-dialog[open] .hp-map-actions a");
    const selection = await map.getAttribute("href");
    await map.click();
    await page.locator(".fn-profile").waitFor();
    await page.goBack();
    assert.equal(await map.getAttribute("href"), selection);
    await page.getByRole("button", { name: "Cerrar mapa ampliado" }).click();
    await page.locator(".guide-actions button").last().click();
    assert.equal(await excluded.isChecked(), false);
    await page.locator(".pp-head button").click();
    await page.locator(".party-plan").waitFor({ state: "detached" });

    // Refuse only the favorites write, leaving the rest of the visit intact.
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException("QA", "QuotaExceededError");
        original.call(this, name, value);
      };
    }, key);
    await page.locator(save("zazil")).click();
    await page.getByText(/durante esta visita/).first().waitFor();
    await page.locator('[data-event-id="zazil"] .hw-card-link').click();
    await page.locator(profile("zazil")).waitFor();
    await page.goBack();
    await pressed(page, "zazil", true);
    await pressed(second, "zazil", false);
    await second.locator(save("kova-kream")).click();
    await pressed(page, "kova-kream", true);
    await pressed(page, "zazil", true);
    await page.locator(".guide-actions button").last().click();
    assert.match(await planText(page), /El Último Mordisco · KÖVA × KREAM/);
    assert.match(await planText(page), /\/plan\?f=kk.za$/);
    await at(page, "2027-01-02T00:01");
    await page.locator(".pp-intro").filter({ hasText: "finalizaron" }).waitFor();
    assert.equal(await page.locator(".pp-actions a, .pp-pick input:enabled").count(), 0);
    assert.equal(await page.locator(".pp-copy").isDisabled(), true);

    // Existing short links and old full links keep historical entries in order.
    await at(second, "2026-12-31T23:30");
    await second.goto(QA + "/plan?f=wy.jk.ox.kk.nk");
    const final = second.locator(".pp-profile small").filter({ hasText: "Finalizada" });
    await second.locator(link("kova-kream")).waitFor();
    assert.equal(await final.count(), 1);
    await at(second, "2027-01-01T00:01");
    assert.doesNotMatch(await second.locator(link("kova-kream")).innerText(), /Finalizada/);
    await at(second, "2027-01-01T11:01");
    await final.nth(3).waitFor();
    assert.equal(await final.count(), 4);
    await second.locator(link("wynwood-starlight")).click();
    await second.locator(profile("wynwood-starlight")).waitFor();
    await second.goBack();
    await final.nth(3).waitFor();
    await at(page, "2027-01-02T00:01");
    await go(guide + "?plan=wy.jk.ox");
    await page.getByText("Todas las fiestas de este plan finalizaron.").waitFor();
    assert.equal(await page.locator(".pp-profile small").filter({ hasText: "Finalizada" }).count(), 3);
    assert.deepEqual(errors, []);
    assert.deepEqual(records, []);
    console.log("PASS", viewport.width, "two tabs, failed writes, profile and map return, mixed and historical plans");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath, headless: true,
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    for (const viewport of [{ width: 360, height: 800 }, { width: 1440, height: 900 }]) await scenario(browser, viewport);
  } finally {
    await browser.close();
  }
})();
