#!/usr/bin/env node
/**
 * DIKA/OS QA suite.
 *
 * Usage:
 *   python3 -m http.server 8899 &      # serve the repository root
 *   node tests/qa.mjs
 *
 * Checks routes, metadata, internal links, public-safe content and asset
 * integrity over HTTP. If playwright-core is resolvable it also runs the
 * browser checks: responsive overflow, console errors, no-JS rendering,
 * reduced motion, keyboard access and terminal behaviour.
 */

import { execSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = (process.env.QA_BASE || "http://127.0.0.1:8899").replace(/\/$/, "");
const results = [];

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  const icon = ok ? "✓" : "✗";
  console.log(`${icon} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail || "");
  } catch (error) {
    record(name, false, error.message);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function fetchText(path) {
  const response = await fetch(BASE + path, { redirect: "follow" });
  return { status: response.status, text: await response.text(), response };
}

function attr(html, pattern) {
  const match = html.match(pattern);
  return match ? match[1] : null;
}

/* ------------------------------------------------------------------ */
/* expected output                                                     */
/* ------------------------------------------------------------------ */

const PUBLISHED = ["buka-ai", "rizzy", "kelapaku", "crystal-bar", "forsha-7", "valen"];
const GLOBAL_FORBIDDEN = [
  "GUSTAVO",
  "Coconut ERP",
  "AI City",
  "Venom",
  "DEEP WORK",
  "Plastic to Fuel",
  "DedSec"
];

const pages = [
  "/",
  "/projects/",
  ...PUBLISHED.map((slug) => `/projects/${slug}/`),
  "/id/",
  "/id/projects/",
  ...PUBLISHED.map((slug) => `/id/projects/${slug}/`),
  "/404.html"
];

const documents = new Map();

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

for (const path of pages) {
  await check(`route ${path} returns 200`, async () => {
    const { status, text } = await fetchText(path);
    assert(status === 200, `expected 200, received ${status}`);
    documents.set(path, text);
    return `${text.length} bytes`;
  });
}

await check("withheld project route returns 404", async () => {
  const { status } = await fetchText("/projects/gustavo/");
  assert(status === 404, `expected 404, received ${status}`);
});

for (const path of ["/sitemap.xml", "/robots.txt"]) {
  await check(`${path} is served`, async () => {
    const { status, text } = await fetchText(path);
    assert(status === 200, `expected 200, received ${status}`);
    return `${text.length} bytes`;
  });
}

/* ------------------------------------------------------------------ */
/* metadata                                                            */
/* ------------------------------------------------------------------ */

for (const [path, html] of documents) {
  if (path === "/404.html") continue;

  await check(`metadata on ${path}`, async () => {
    const title = attr(html, /<title>([^<]*)<\/title>/);
    assert(title && title.length > 8, "missing <title>");
    assert(/<meta name="description" content="[^"]{20,}"/.test(html), "missing meta description");
    assert(/<link rel="canonical" href="https:\/\/dikapersonal\.my\.id/.test(html), "missing canonical");
    assert(/property="og:image"/.test(html), "missing og:image");
    assert(/name="twitter:card"/.test(html), "missing twitter card");
    const expectedLang = path.startsWith("/id/") ? "id" : "en";
    assert(
      new RegExp(`<html lang="${expectedLang}">`).test(html),
      `html lang is not ${expectedLang}`
    );
    assert(
      /<link rel="alternate" hreflang="en" href="https:\/\/dikapersonal\.my\.id/.test(html),
      "missing en hreflang alternate"
    );
    assert(
      /<link rel="alternate" hreflang="id" href="https:\/\/dikapersonal\.my\.id/.test(html),
      "missing id hreflang alternate"
    );
    assert(/class="lang-switch"/.test(html), "missing language switch");

    const h1Count = (html.match(/<h1[\s>]/g) || []).length;
    assert(h1Count === 1, `expected exactly one h1, found ${h1Count}`);
    return `${title.trim()} [${expectedLang}]`;
  });
}

/* ------------------------------------------------------------------ */
/* internal links                                                      */
/* ------------------------------------------------------------------ */

await check("internal links resolve", async () => {
  const targets = new Set();
  for (const [path, html] of documents) {
    if (path === "/404.html") continue;
    for (const match of html.matchAll(/href="(\/[^"]*)"/g)) {
      const href = match[1].split("#")[0];
      if (!href || href.startsWith("//")) continue;
      if (/\.(webp|png|jpg|svg|woff2|css|js)$/.test(href)) continue;
      targets.add(href);
    }
  }

  const failures = [];
  for (const target of targets) {
    const { status } = await fetchText(target);
    if (status >= 400) failures.push(`${target} → ${status}`);
  }

  assert(failures.length === 0, failures.join(", "));
  return `${targets.size} links`;
});

await check("no external font requests", async () => {
  for (const [path, html] of documents) {
    if (/fonts\.googleapis|fonts\.gstatic/.test(html)) {
      throw new Error(`external font reference on ${path}`);
    }
  }
  return "fonts self-hosted";
});

/* ------------------------------------------------------------------ */
/* hero artwork                                                        */
/* ------------------------------------------------------------------ */

await check("no third-party script or style requests", async () => {
  const loaderRel = /rel="(stylesheet|preload|modulepreload|preconnect|dns-prefetch|prefetch)"/i;
  for (const [path, html] of documents) {
    if (/<script[^>]+src="https?:\/\//.test(html)) throw new Error(`external script on ${path}`);
    for (const tag of html.matchAll(/<link\b[^>]*>/g)) {
      if (!loaderRel.test(tag[0])) continue;
      if (/href="https?:\/\//.test(tag[0])) throw new Error(`external resource on ${path}`);
    }
  }
  return "everything self-hosted";
});

await check("hero uses the Themis image without a 3D runtime", async () => {
  for (const path of ["/", "/id/"]) {
    const html = documents.get(path) || "";
    assert(html.includes('class="hero-poster"'), `${path}: missing hero poster`);
    assert(!/<model-viewer/i.test(html), `${path}: model-viewer markup still present`);
    assert(!/viewer\.js/.test(html), `${path}: viewer.js still loaded`);
    assert(!/assets\/3d\//.test(html), `${path}: 3D asset still referenced`);
    assert(/class="art-ring"/.test(html) && /class="art-beam"/.test(html), `${path}: hero motion layers missing`);
  }
  return "image only + motion layers";
});

await check("hero artwork assets are served within budget", async () => {
  const poster = await fetch(`${BASE}/assets/themis-hero.webp`);
  assert(poster.status === 200, `poster status ${poster.status}`);
  const posterSize = (await poster.arrayBuffer()).byteLength;
  assert(posterSize < 260 * 1024, `poster is ${(posterSize / 1024).toFixed(0)} KB, over budget`);

  const variants = [];
  for (const variant of ["/assets/themis-hero-640.webp", "/assets/themis-hero-768.webp"]) {
    const res = await fetch(`${BASE}${variant}`);
    assert(res.status === 200, `${variant} status ${res.status}`);
    const size = (await res.arrayBuffer()).byteLength;
    assert(size < 180 * 1024, `${variant} is ${(size / 1024).toFixed(0)} KB, over budget`);
    variants.push(`${(size / 1024).toFixed(0)} KB`);
  }

  for (const asset of ["/css/lang.css", "/js/lang.js", "/js/motion.js"]) {
    const res = await fetch(`${BASE}${asset}`);
    assert(res.status === 200, `${asset} status ${res.status}`);
  }

  return `poster ${(posterSize / 1024).toFixed(0)} KB · variants ${variants.join(" / ")}`;
});

await check("hero uses Themis artwork", async () => {
  for (const path of ["/", "/id/"]) {
    const html = documents.get(path) || "";
    assert(html.includes("/assets/themis-hero.webp"), `${path}: missing Themis poster`);
    assert(html.includes("/assets/themis-hero-640.webp 640w"), `${path}: missing responsive poster`);
    assert(!/lex-01/i.test(html), `${path}: old Lex artwork still referenced`);
  }
  return "Themis responsive artwork";
});

/* ------------------------------------------------------------------ */
/* public-safe content                                                 */
/* ------------------------------------------------------------------ */

await check("no withheld project names in output", async () => {
  for (const [path, html] of documents) {
    for (const term of GLOBAL_FORBIDDEN) {
      if (html.includes(term)) throw new Error(`"${term}" found on ${path}`);
    }
  }
  return `${GLOBAL_FORBIDDEN.length} terms absent`;
});

await check("no credential-shaped strings in output", async () => {
  const patterns = [/ghp_[A-Za-z0-9]{20,}/, /sk-[A-Za-z0-9]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
  for (const [path, html] of documents) {
    for (const pattern of patterns) {
      if (pattern.test(html)) throw new Error(`secret-shaped string on ${path}`);
    }
  }
  return "clean";
});

await check("images have alt text", async () => {
  for (const [path, html] of documents) {
    for (const match of html.matchAll(/<img\b[^>]*>/g)) {
      if (!/\balt="/.test(match[0])) throw new Error(`image without alt on ${path}`);
    }
  }
  return "ok";
});

await check("sitemap only lists published pages", async () => {
  const { text } = await fetchText("/sitemap.xml");
  for (const term of GLOBAL_FORBIDDEN) {
    if (text.includes(term.toLowerCase())) throw new Error(`withheld content in sitemap: ${term}`);
  }
  for (const slug of PUBLISHED) {
    assert(text.includes(`/projects/${slug}/`), `missing ${slug} in sitemap`);
    assert(text.includes(`/id/projects/${slug}/`), `missing Indonesian ${slug} in sitemap`);
  }
  assert(text.includes("https://dikapersonal.my.id/id/"), "missing Indonesian home in sitemap");
  const count = (text.match(/<url>/g) || []).length;
  const expected = (PUBLISHED.length + 2) * 2;
  assert(count === expected, `expected ${expected} urls, found ${count}`);
  return `${count} urls`;
});

await check("Indonesian pages carry translated content", async () => {
  const home = documents.get("/id/") || "";
  assert(home.includes("aplikasi web yang andal"), "Indonesian hero heading missing");
  assert(home.includes("Proyek pilihan"), "Indonesian projects heading missing");
  const study = documents.get("/id/projects/buka-ai/") || "";
  assert(study.includes("Implementasi"), "Indonesian case-study section missing");
  const projects = documents.get("/id/projects/") || "";
  assert(projects.includes("Beranda"), "Indonesian breadcrumb missing");
  return "translated";
});

await check("robots.txt points at the sitemap", async () => {
  const { text } = await fetchText("/robots.txt");
  assert(/Sitemap: https:\/\/dikapersonal\.my\.id\/sitemap\.xml/.test(text), "missing sitemap line");
  return "ok";
});

/* ------------------------------------------------------------------ */
/* browser checks                                                      */
/* ------------------------------------------------------------------ */

async function loadPlaywright() {
  const candidates = [];

  if (process.env.PLAYWRIGHT_CORE) candidates.push(process.env.PLAYWRIGHT_CORE);

  try {
    const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
    candidates.push(join(globalRoot, "@playwright", "cli", "node_modules", "playwright-core"));
  } catch {
    /* npm not available — fall through */
  }

  for (const candidate of candidates) {
    try {
      const entry = candidate.endsWith(".js") ? candidate : join(candidate, "index.js");
      const loaded = await import(pathToFileURL(entry).href);
      if (loaded.chromium) return loaded;
      if (loaded.default && loaded.default.chromium) return loaded.default;
    } catch {
      /* try the next candidate */
    }
  }

  return null;
}

const playwright = await loadPlaywright();

if (!playwright) {
  record("browser checks", false, "playwright-core not resolvable — skipped (not a pass)");
} else {
  const browser = await playwright.chromium.launch({
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });

  async function contextWithPref(options = {}, lang = "en") {
    const context = await browser.newContext(options);
    await context.addInitScript((value) => {
      try {
        if (!localStorage.getItem("dika.lang")) localStorage.setItem("dika.lang", value);
      } catch (error) {
        /* storage unavailable */
      }
    }, lang);
    return context;
  }

  const viewports = [
    { width: 360, height: 800 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 }
  ];

  /* responsive: no horizontal overflow, no console errors */
  for (const viewport of viewports) {
    await check(`no overflow at ${viewport.width}px`, async () => {
      const context = await contextWithPref({ viewport });
      const page = await context.newPage();
      const errors = [];

      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      for (const route of ["/", "/id/"]) {
        await page.goto(BASE + route, { waitUntil: "load" });
        await page.waitForTimeout(250);

        const metrics = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth
        }));

        assert(
          metrics.scroll <= metrics.client + 1,
          `${route}: horizontal overflow ${metrics.scroll} > ${metrics.client}`
        );
        assert(errors.length === 0, `${route}: console errors: ${errors.join(" | ")}`);
      }

      await context.close();
      return `${viewport.width}px wide`;
    });
  }

  /* no-JS rendering */
  await check("content is readable without JavaScript", async () => {
    const context = await contextWithPref({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });

    const visible = await page.evaluate(() => {
      const heading = document.querySelector("h1");
      const opacity = heading ? getComputedStyle(heading).opacity : "0";
      const poster = document.querySelector(".hero-poster");
      return {
        text: heading ? heading.textContent.trim().slice(0, 20) : "",
        opacity,
        poster: poster ? getComputedStyle(poster).display : null,
        model: Boolean(document.querySelector("model-viewer"))
      };
    });

    await context.close();
    assert(visible.text.length > 0, "h1 missing without JS");
    assert(Number(visible.opacity) === 1, `h1 opacity is ${visible.opacity}`);
    assert(visible.poster !== "none", "hero poster is hidden without JavaScript");
    assert(visible.model === false, "model-viewer markup exists without JavaScript");
    return visible.text;
  });

  /* reduced motion */
  await check("reduced motion keeps content visible", async () => {
    const context = await contextWithPref({ reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });

    const hidden = await page.evaluate(() =>
      [...document.querySelectorAll(".reveal")].filter((el) => Number(getComputedStyle(el).opacity) < 1).length
    );

    await context.close();
    assert(hidden === 0, `${hidden} reveal elements still hidden`);
    return "all visible";
  });

  /* hero motion runs by default and stops under reduced motion */
  await check("hero animations run by default", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(700);

    const state = await page.evaluate(() => {
      const poster = document.querySelector(".hero-poster");
      const ring = document.querySelector(".art-ring");
      const beam = document.querySelector(".art-beam");
      const accent = document.querySelector(".hero h1 .line--accent");
      return {
        poster: poster ? getComputedStyle(poster).animationName : "",
        ring: ring ? getComputedStyle(ring).animationName : "",
        beam: beam ? getComputedStyle(beam).animationName : "",
        accent: accent ? getComputedStyle(accent).animationName : "",
        posterVisible: poster ? getComputedStyle(poster).display !== "none" : false
      };
    });

    await context.close();
    assert(state.posterVisible, "hero image is not visible");
    assert(state.poster.includes("ken-burns"), `poster animation is "${state.poster}"`);
    assert(state.ring.includes("ring-spin"), `ring animation is "${state.ring}"`);
    assert(state.beam.includes("art-beam"), `beam animation is "${state.beam}"`);
    assert(state.accent.includes("text-sheen"), `headline animation is "${state.accent}"`);
    return "drift, ring, beam, headline sheen";
  });

  await check("reduced motion keeps the hero image static", async () => {
    const context = await contextWithPref({ reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(500);

    const state = await page.evaluate(() => {
      const poster = document.querySelector(".hero-poster");
      const ring = document.querySelector(".art-ring");
      const beam = document.querySelector(".art-beam");
      return {
        posterDisplay: poster ? getComputedStyle(poster).display : null,
        posterAnimation: poster ? getComputedStyle(poster).animationName : null,
        ringDisplay: ring ? getComputedStyle(ring).display : null,
        beamDisplay: beam ? getComputedStyle(beam).display : null
      };
    });

    await context.close();
    assert(state.posterDisplay !== "none", "hero image is hidden under reduced motion");
    assert(state.posterAnimation === "none", `hero image still animating: ${state.posterAnimation}`);
    assert(state.ringDisplay === "none" && state.beamDisplay === "none", "hero motion layers still visible");
    return "static image";
  });

  /* keyboard access */
  await check("keyboard reaches navigation and terminal", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });

    await page.keyboard.press("Tab");
    const firstFocus = await page.evaluate(() => document.activeElement?.className || "");
    assert(/skip/.test(firstFocus), `first tab stop is "${firstFocus}"`);

    await page.keyboard.press("Tab");
    const secondFocus = await page.evaluate(() => document.activeElement?.textContent?.trim() || "");
    assert(secondFocus.length > 0, "second tab stop has no label");

    await page.focus("#term-input");
    await page.keyboard.type("help");
    await page.keyboard.press("Enter");
    const output = await page.textContent("[data-term-log]");
    assert(output.includes("Available commands"), "terminal did not answer help");

    await context.close();
    return `first stop: ${firstFocus}`;
  });

  /* terminal safety and navigation */
  await check("terminal rejects unknown commands", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });

    await page.fill("#term-input", "rm -rf /");
    await page.press("#term-input", "Enter");
    const output = await page.textContent("[data-term-log]");

    await page.fill("#term-input", "open gustavo");
    await page.press("#term-input", "Enter");
    const withheld = await page.textContent("[data-term-log]");

    await context.close();
    assert(output.includes("command not found"), "unknown command was not rejected");
    assert(withheld.includes("not published"), "withheld project was not blocked");
    return "safe";
  });

  await check("terminal opens a published project", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });

    await page.fill("#term-input", "open rizzy");
    await page.press("#term-input", "Enter");
    await page.waitForURL("**/projects/rizzy/", { timeout: 5000 });

    await context.close();
    return page.url();
  });

  await check("Indonesian terminal opens the localized case study", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/id/", { waitUntil: "load" });

    await page.focus("#term-input");
    await page.keyboard.type("help");
    await page.keyboard.press("Enter");
    const output = await page.textContent("[data-term-log]");
    assert(output.includes("Perintah yang tersedia"), "Indonesian terminal help missing");

    await page.fill("#term-input", "open buka-ai");
    await page.press("#term-input", "Enter");
    await page.waitForURL("**/id/projects/buka-ai/", { timeout: 5000 });

    await context.close();
    return page.url();
  });

  await check("clicking a project card opens its case study", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });

    const card = page.locator(".project-card").first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const box = await card.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForURL("**/projects/buka-ai/", { timeout: 5000 });

    const lede = await page.textContent(".cs-lede");
    const overview = await page.textContent(".cs-body");
    await context.close();
    assert(lede && lede.trim().length > 10, "case study lede missing");
    assert(overview && overview.includes("Overview"), "case study overview missing");
    return page.url();
  });

  /* first-visit language chooser */
  await check("first visit opens the bilingual language chooser", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForSelector("#langModal.is-open", { timeout: 2000 });

    const state = await page.evaluate(() => {
      const modal = document.getElementById("langModal");
      const idSpan = modal.querySelector(".lang-modal-title span[lang='id']");
      const enSpan = modal.querySelector(".lang-modal-title span[lang='en']");
      const idBox = idSpan.getBoundingClientRect();
      const enBox = enSpan.getBoundingClientRect();
      return {
        role: modal.getAttribute("role"),
        ariaModal: modal.getAttribute("aria-modal"),
        idText: idSpan.textContent.trim(),
        enText: enSpan.textContent.trim(),
        idTop: idBox.top,
        enTop: enBox.top,
        focusedInModal: modal.contains(document.activeElement),
        options: [...modal.querySelectorAll(".lang-option")].map((a) => ({
          lang: a.getAttribute("data-lang"),
          href: a.getAttribute("href")
        }))
      };
    });

    await context.close();
    assert(state.role === "dialog" && state.ariaModal === "true", "modal is not an aria dialog");
    assert(state.idText.length > 0 && state.enText.length > 0, "question is not bilingual");
    assert(state.idTop < state.enTop, "Indonesian question is not above the English one");
    assert(state.focusedInModal, "focus did not move into the language chooser");
    assert(
      state.options.length === 2 &&
        state.options[0].lang === "id" &&
        state.options[0].href === "/id/" &&
        state.options[1].lang === "en" &&
        state.options[1].href === "/",
      `unexpected options: ${JSON.stringify(state.options)}`
    );
    return `${state.idText} / ${state.enText}`;
  });

  await check("choosing Indonesian remembers the language", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForSelector("#langModal.is-open", { timeout: 2000 });
    await page.click('.lang-option[data-lang="id"]');
    await page.waitForURL("**/id/", { timeout: 5000 });
    const stored = await page.evaluate(() => localStorage.getItem("dika.lang"));
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(350);
    const hidden = await page.evaluate(() => document.getElementById("langModal").hidden);

    await context.close();
    assert(stored === "id", `stored language is ${stored}`);
    assert(hidden === true, "chooser reappeared after a choice was saved");
    return "stored id, dialog not shown again";
  });

  await check("Escape dismisses the chooser in the current language", async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForSelector("#langModal.is-open", { timeout: 2000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    const state = await page.evaluate(() => ({
      hidden: document.getElementById("langModal").hidden,
      stored: localStorage.getItem("dika.lang")
    }));

    await context.close();
    assert(state.hidden === true, "chooser stayed open after Escape");
    assert(state.stored === "en", `current language was not remembered (${state.stored})`);
    return "dismissed as en";
  });

  await check("header language switch remembers the new preference", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } }, "en");
    const page = await context.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(250);
    assert(await page.evaluate(() => document.getElementById("langModal").hidden), "chooser shown for returning visitor");
    await page.click(".lang-switch");
    await page.waitForURL("**/id/", { timeout: 5000 });
    const stored = await page.evaluate(() => localStorage.getItem("dika.lang"));

    await context.close();
    assert(stored === "id", `stored language is ${stored}`);
    return "stored id";
  });

  /* 404 page */
  await check("404 page renders with a way back", async () => {
    const context = await contextWithPref({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const response = await page.goto(BASE + "/404.html", { waitUntil: "load" });
    const status = response ? response.status() : 0;
    const link = await page.getAttribute('a[href="/"]', "href");
    const robots = await page.getAttribute('meta[name="robots"]', "content");
    await context.close();
    assert(link === "/", "no home link on 404 page");
    assert(robots === "noindex", "404 page should be noindex");
    return `status ${status}`;
  });

  await browser.close();
}

/* ------------------------------------------------------------------ */
/* summary                                                             */
/* ------------------------------------------------------------------ */

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);

if (failed.length) {
  console.error("\nFailures:");
  for (const failure of failed) console.error(`  ✗ ${failure.name} — ${failure.detail}`);
  process.exit(1);
}
