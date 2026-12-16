// CHROME_PATH=/path/to/chromium [SHOTS_DIR=/tmp/shots] node e2e/home-chat/check-focused-loop.mjs
import assert from "node:assert/strict";
import path from "node:path";
import { createServer } from "vite";
import { chromium } from "playwright";

const server = await createServer({
  configFile: path.resolve("e2e/home-chat/vite.config.ts"),
  server: { host: "127.0.0.1", port: 5231 },
});
let browser;
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({
    ...(process.env["CHROME_PATH"] ? { executablePath: process.env["CHROME_PATH"] } : {}),
    args: ["--disable-gpu", "--no-zygote"],
  });
  const fixtures = [
    { width: 390, height: 844, theme: "dark", lang: "ru", reduced: false },
    { width: 1280, height: 800, theme: "light", lang: "ru", reduced: false },
    { width: 320, height: 740, theme: "light", lang: "ru", reduced: false },
    { width: 320, height: 740, theme: "dark", lang: "en", reduced: true },
  ];
  await Promise.all(fixtures.map(async ({ width, height, theme, lang, reduced }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      locale: lang,
      hasTouch: width < 600,
      isMobile: width < 600,
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    const outside = [];
    await context.route("**/*", (route) => {
      const req = route.request();
      if (req.url().startsWith(base) && req.method() === "GET") return route.continue();
      outside.push(req.url());
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const options = `&theme=${theme}&lang=${lang}`;
    const welcome = page.getByRole("heading", { name: lang === "en" ? "Hi, I’m OKI" : "Привет, я OKI", exact: true });
    await page.goto(base + "?scene=focused-history" + options);
    await page.getByText("Сохранённый ответ", { exact: true }).waitFor();
    assert.equal(await welcome.count(), 0);
    assert.equal(await page.getByTestId("assistant-composer").getAttribute("data-dock"), "bottom");
    await page.reload();
    await page.getByText("Сохранённый ответ", { exact: true }).waitFor();
    assert.equal(await welcome.count(), 0);
    await page.goto(base + "?scene=focused-loop" + options);
    await welcome.waitFor();
    await page.reload();
    await welcome.waitFor();
    assert.equal(await page.getByTestId("assistant-start-utp").count(), 0);
    assert.equal(await page.getByTestId("assistant-start-plan").count(), 0);
    assert.equal(await page.getByTestId("assistant-turn").count(), 0);
    const form = page.getByTestId("assistant-start-form");
    await form.waitFor();
    const input = page.getByTestId("assistant-input");
    const typing = page.getByTestId("assistant-typing");
    const waiting = page.getByTestId("assistant-working");
    const announcer = page.getByTestId("assistant-working-announcement");
    const assertWidth = async () =>
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const shoot = async (label) => {
      if (process.env["SHOTS_DIR"])
        await page.screenshot({
          path: path.resolve(process.env["SHOTS_DIR"], `${label}-${width}-${theme}.png`),
          animations: "disabled",
        });
    };
    await assertWidth();
    if (reduced) {
      assert.equal(await typing.count(), 0);
      assert.equal(await input.getAttribute("placeholder"), "Message OKI");
    } else {
      await page.getByRole("button", { name: "Что ты умеешь?", exact: true }).click();
      await page.getByTestId("assistant-start-capability-reply").waitFor();
      const names = [
        "Сделай Reels из моих видео",
        "Не знаю, о чём снять Reels",
        "Придумай заголовок под мою нишу",
        "Собери ролик без ручного монтажа",
        "Помоги снять первый Reels",
      ];
      // The first complete example may have appeared during initial load. Use one
      // full rotation to synchronize, then observe each phrase twice in order.
      for (const name of names) await typing.getByText(name, { exact: true }).waitFor();
      const box = await form.boundingBox();
      for (let round = 0; round < 2; round++) {
        for (const name of names) {
          await typing.getByText(name, { exact: true }).waitFor();
          assert.equal(await input.inputValue(), "");
          const hint = await typing.boundingBox();
          const field = await input.boundingBox();
          assert.ok(
            hint && field && hint.x >= field.x && hint.x + hint.width <= field.x + field.width + 2,
          );
          assert.ok(hint.y + hint.height <= field.y + field.height + 2, "hint must fit input");
          assert.equal((await form.boundingBox())?.height, box?.height);
        }
      }
      await assertWidth();
      await shoot("welcome-loop");
      await input.fill("Мой неизменный черновик");
      assert.equal(await typing.count(), 0);
      assert.equal(await input.inputValue(), "Мой неизменный черновик");
      await input.fill("");
      await typing.waitFor();
      await input.evaluate((element) =>
        element.dispatchEvent(
          new CompositionEvent("compositionstart", {
            bubbles: true,
          }),
        ),
      );
      await typing.waitFor({ state: "detached" });
      await input.evaluate((element) =>
        element.dispatchEvent(
          new CompositionEvent("compositionend", {
            bubbles: true,
          }),
        ),
      );
      await typing.waitFor();
    }
    await input.fill("Длинный запрос на проверочный ответ");
    assert.equal(await waiting.count(), 0);
    await input.press("Enter");
    await waiting.waitFor();
    assert.equal(await waiting.textContent(), lang === "en" ? "OKI is thinking…" : "OKI думает…");
    assert.equal(await announcer.textContent(), await waiting.textContent());
    assert.equal(
      await waiting
        .locator("span span")
        .first()
        .evaluate((element) => getComputedStyle(element).animationName),
      reduced ? "none" : "pulse",
    );
    await assertWidth();
    await shoot("oki-thinking");
    await page.evaluate(() => window.dispatchEvent(new Event("fixture-oki-reply")));
    await waiting.waitFor({ state: "detached" });
    assert.equal(await announcer.textContent(), "");
    await assertWidth();
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
    console.log(
      `OK ${width}px/${theme}: cold/refresh empty and saved history, loop or reduced motion, draft/IME, and real pending/resolved`,
    );
    await context.close();
  }));
} finally {
  await browser?.close();
  await server.close();
}
