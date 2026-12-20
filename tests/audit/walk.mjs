// The UX audit walk (playbook standards/ux-audit.md, layer 1): every journey in docs/audit/ux-audit.md, step by step, in demo
// mode (sample data, no real accounts, every network call answered here). Each step gets a check, a picture and the machine
// rule checks. A failed step is written down and the walk goes on. Run: node --test tests/audit/walk.mjs (AUDIT_OUT=dir).
// The songs and their words are invented.
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { LIB, SONG, phone, useBrowser, settled, skip, base } from "../e2e/harness.mjs";
useBrowser();
const OUT = process.env.AUDIT_OUT || "audit-out";
const CONFIGS = [
  { id: "390-dark", w: 390, h: 844, theme: "dark", set: "all" },
  { id: "390-light", w: 390, h: 844, theme: "light", set: "core" },
  { id: "375-dark", w: 375, h: 667, theme: "dark", set: "core" },
  { id: "430-light", w: 430, h: 932, theme: "light", set: "core" },
  { id: "375-light", w: 375, h: 667, theme: "light", set: "core" },
  { id: "430-dark", w: 430, h: 932, theme: "dark", set: "core" },
  /* big text: the iPhone's text size read as 28 px (accessibility size 1), as readSysText in app.js would set it */
  { id: "390-dark-big", w: 390, h: 844, theme: "dark", set: "core", big: 28 }
];
const ONLY = process.env.AUDIT_ONLY ? process.env.AUDIT_ONLY.split(",") : null; /* walk only these journeys, for a re-run */
const CORE = new Set(["J1", "J2", "J4", "J5", "J7", "J13", "J18", "J19"]);
const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "retry-after" };
const CHART = { found: true, title: "Harbor Lights", artist: "The Cape Fear", album: "Northern Coast", duration: 222, key: "G", capo: 0, tuning: "standard", bpm: 90, strum: "D DU UDU",
  sections: [{ name: "Verse", chords: "G D Em C", repeat: 1 }, { name: "Chorus", chords: "C G D", repeat: 1 }], confidence: "high" };
const WORDS = [{ id: 1, trackName: "Harbor Lights", artistName: "The Cape Fear", albumName: "Northern Coast", duration: 221, instrumental: false, plainLyrics: "grey boats lean on the harbor wall\nwaiting on a tide to call\n\nbring the lights home\nbring the long way round", syncedLyrics: "" }];
const TRACK = { trackName: "Harbor Lights", artistName: "The Cape Fear", collectionName: "Northern Coast", trackViewUrl: "https://music.apple.com/us/album/a/1?i=5", trackTimeMillis: 221000, artworkUrl100: "https://is1-ssl.mzstatic.com/hl/100x100bb.jpg", releaseDate: "2019-01-01" };
const played = (songs, days = 1) => songs.map((s, i) => ({ ...s, playLog: { total: i === 0 ? 6 : 2, last: Date.now() - days * 86400e3, days: {} } }));
const libFor = (theme, extra = {}) => ({ ...LIB, songs: played(LIB.songs), merch: { tconv: 1, lconv: 1, hlseen: 1 }, guitars: { seen: ["open"] }, ...extra, settings: { ...LIB.settings, v: 6, theme, playerName: "Sam", ...(extra.settings || {}) } });

/* The machine rule checks (section 6), on what is on screen now */
const RULES = () => {
  const vis = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && cs.visibility !== "hidden" && +cs.opacity > 0.05 && !el.closest("[hidden],[aria-hidden=true],[inert]"); };
  const top = el => { const r = el.getBoundingClientRect(), hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return hit && (el.contains(hit) || hit.contains(el)); };
  const name = el => (el.getAttribute("aria-label") || el.innerText || el.title || el.getAttribute("alt") || el.value || "").trim();
  const ctrls = [...document.querySelectorAll("button, a[href], [role=button], input:not([type=hidden]), select, textarea")].filter(el => vis(el) && top(el));
  const small = ctrls.filter(el => { const r = el.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map(el => { const r = el.getBoundingClientRect(); return `${name(el).slice(0, 28) || el.id || el.className.toString().slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
  const unnamed = ctrls.filter(el => !name(el)).map(el => el.id || el.className.toString().slice(0, 24));
  const texts = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { const t = n.nodeValue.trim(), p = n.parentElement; if (t.length > 1 && p && vis(p) && !p.closest("svg, script, style")) texts.push([t, p]); }
  const tiny = [...new Set(texts.filter(([, p]) => parseFloat(getComputedStyle(p).fontSize) < 11.5).map(([t, p]) => `${t.slice(0, 24)} ${parseFloat(getComputedStyle(p).fontSize)}px`))];
  const copy = [...new Set(ctrls.map(name).filter(t => /!|\bplease\b|\bclick\b|\bsimply\b|\bjust\b|\beasy\b/i.test(t)).map(t => t.slice(0, 40)))];
  const words = texts.filter(([, p]) => top(p)).map(([t]) => t).join(" ").split(/\s+/).filter(Boolean).length;
  const zoom = [...document.querySelectorAll("input:not([type=hidden]):not([type=file]):not([type=range]):not([type=checkbox]), textarea")].filter(vis).filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.id || el.name || "field");
  return { small, unnamed, tiny, copy, words, zoom, sideways: document.documentElement.scrollWidth > innerWidth + 1, controls: ctrls.length };
};

async function mocks(page, { words = WORDS, ai = true } = {}) {
  await page.route(/api\.anthropic\.com/, r => { const sys = JSON.parse(r.request().postData() || "{}").system || ""; const body = /You place a song's chords/.test(sys) ? { found: false } : /best-rated|chart on a chord site|rating/i.test(sys) ? { found: true, url: "https://tabs.ultimate-guitar.com/tab/x/harbor-lights-chords-1", site: "Ultimate Guitar", kind: "Chords", rating: 4.8, votes: 1200, difficulty: "novice" } : CHART; r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ content: [{ type: "text", text: JSON.stringify(body) }], stop_reason: "end_turn" }) }); });
  await page.route(/lrclib\.net/, r => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(/\/get\?/.test(r.request().url()) ? (words[0] || {}) : words) }));
  await page.route(/api\.getsong\.co/, r => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ search: [] }) }));
  await page.route(/itunes\.apple\.com/, r => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify({ results: [TRACK] }) }));
  await page.route(/api\.lyrics\.ovh/, r => r.fulfill({ status: 404, headers: cors, body: "{}" }));
  await page.route(/mzstatic\.com|ultimate-guitar|chordify|google\.com/, r => r.fulfill({ status: 200, contentType: "text/html", body: "<p>outside the app</p>" }));
  if (ai) await page.addInitScript(() => { try { localStorage.setItem("tabs.apikey.v1", "sk-ant-test"); } catch {} });
}

const CFG = process.env.AUDIT_CFG ? process.env.AUDIT_CFG.split(",") : null; /* walk only these configs */
for (const cfg of CONFIGS.filter(c => !CFG || CFG.includes(c.id))) test(`walk ${cfg.id}`, { skip: skip(), timeout: 900000 }, async t => {
  const dir = path.join(OUT, cfg.id); fs.mkdirSync(dir, { recursive: true });
  const rows = [];
  let page, errs = [], toasts = [];
  const open = async (lib, { home = true, mock = {}, noMock = false, mic } = {}) => {
    if (page) await page.context().close().catch(() => {});
    const prep = async p => {
      if (!noMock) await mocks(p, mock);
      if (cfg.big) await p.addInitScript(px => { const set = () => { const r = document.documentElement; if (!r) return void document.addEventListener("readystatechange", set, { once: true }); r.style.setProperty("--sys-px", px + "px"); r.dataset.ax = px >= 40 ? "3" : px >= 28 ? "1" : ""; }; let watched = false; const watch = () => { if (watched || !document.documentElement) return; watched = true; new MutationObserver(() => { if (document.documentElement.dataset.ax !== "1") set(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-ax"] }); }; set(); watch(); document.addEventListener("readystatechange", watch); }, cfg.big);
      /* the microphone: allowed gives a silent stream, denied refuses the way iOS does */
      if (mic) await p.addInitScript(m => { const md = navigator.mediaDevices || {}; Object.defineProperty(navigator, "mediaDevices", { value: md, configurable: true }); md.getUserMedia = async () => { if (m === "denied") throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" }); const ac = new AudioContext(), d = ac.createMediaStreamDestination(); return d.stream; }; }, mic);
    };
    page = await phone({ after() {} }, lib, { home, viewport: { width: cfg.w, height: cfg.h }, prepare: prep });
    errs = []; page.on("pageerror", e => errs.push(String(e).slice(0, 160)));
    await page.exposeFunction("__toast", m => toasts.push(m)).catch(() => {});
    await page.evaluate(() => { const t = document.getElementById("toast"); if (t) new MutationObserver(() => { if (t.classList.contains("show") && t.textContent.trim()) window.__toast(t.textContent.trim()); }).observe(t, { attributes: true, attributeFilter: ["class"] }); });
    await page.waitForTimeout(500); await settled(page).catch(() => {});
  };
  const go = async h => { await page.evaluate(h => { location.hash = h; }, h); await page.waitForTimeout(650); await settled(page).catch(() => {}); };
  const step = async (j, n, what, act, cost = 1, { limit = 12000, full = false } = {}) => {
    if (cfg.set === "core" && !CORE.has(j)) return;
    if (ONLY && !ONLY.includes(j)) return;
    const row = { j, n, what, ok: true, cost, note: "" }, t0 = Date.now();
    try { await Promise.race([act(), new Promise((_, no) => setTimeout(() => no(new Error("step timed out")), limit))]); }
    catch (e) { row.ok = false; row.note = String(e.message || e).split("\n")[0].slice(0, 160); }
    row.ms = Date.now() - t0;
    await page.waitForTimeout(350);
    try { row.rules = await page.evaluate(RULES); row.hash = await page.evaluate(() => location.hash); } catch { row.rules = null; }
    row.errors = errs.splice(0);
    row.toasts = toasts.splice(0);
    row.pic = `${j}-${String(n).padStart(2, "0")}.png`;
    await page.screenshot({ path: path.join(dir, row.pic), fullPage: full }).catch(() => {});
    rows.push(row);
  };
  const tap = sel => page.click(sel, { timeout: 5000 });
  const see = sel => page.waitForSelector(sel, { timeout: 6000 });
  const type = async q => { await page.click("#q").catch(() => {}); await page.fill("#q", q); await page.dispatchEvent("#q", "input"); await page.waitForTimeout(700); };

  /* J1 First run: an empty phone to the first useful moment (the first stop of Tour 1 is open) */
  await open({ songs: [], sets: [], trash: [], settings: { theme: cfg.theme } }, { mock: { ai: false } });
  await step("J1", 1, "First launch", async () => { await page.waitForSelector("#app > *"); }, 0);
  await step("J1", 2, "Answer what the first screen asks", async () => { const b = await page.$(".gm [data-k=genre], .rd-level button, .ob button, #ob-go"); if (b) await b.click(); else throw new Error("nothing asks; see the picture"); });
  await step("J1", 3, "Confirm", async () => { const b = await page.$("#gm-ok, .rd-level [data-new], .rd-level button"); if (b) await b.click(); });
  await step("J1", 4, "The Tour after the questions", async () => { await page.waitForTimeout(800); await see(".rn-neck, .rd-neck, #rd-bubble"); }, 0);
  await step("J1", 5, "Tap what glows", async () => { const b = await page.$(".rn-now button, #rn-go, .rn-nowbar button, .rd-node.now, [data-stop].now"); if (!b) throw new Error("no Start button found"); await b.click(); });
  await step("J1", 6, "The first lesson opens", async () => { await page.waitForTimeout(900); }, 0);

  /* J2 The core loop: open a song, play it as a show, pause, come back */
  await open(libFor(cfg.theme), { home: false });
  await step("J2", 1, "Songbook", async () => { await see(".list .row"); }, 0);
  await step("J2", 2, "Open a song", async () => { await tap('.list .row'); await see("#play"); });
  await step("J2", 3, "Play", async () => { await tap("#play"); await page.waitForTimeout(1500); });
  await step("J2", 4, "Pause (tap the page)", async () => { await page.mouse.click(cfg.w / 2, cfg.h / 2); await page.waitForTimeout(600); });
  await step("J2", 5, "Resume", async () => { await tap("#play"); await page.waitForTimeout(800); });
  await step("J2", 6, "Back to the Songbook", async () => { await page.mouse.click(cfg.w / 2, cfg.h / 2); await page.waitForTimeout(400); await go("#/library"); await see(".list .row"); });

  /* J3 Remove something, and Undo */
  await open(libFor(cfg.theme), { home: false });
  /* a song is deleted by a swipe left in the list (or from inside Edit); there is no Delete in the song's Tools */
  await step("J3", 1, "Look for Delete in the song's Tools", async () => { await tap(".list .row"); await see("#more"); await tap("#more"); await see(".menu"); await page.click('.menu [data-tab="song"]', { timeout: 4000 }); await page.waitForTimeout(400); if (!(await page.$('.menu [data-m="delete"]'))) throw new Error("no Delete in Tools; it is a swipe in the list, or inside Edit"); }, 3);
  await step("J3", 2, "Swipe a song left and tap Delete", async () => { await page.evaluate(() => { document.getElementById("layer").innerHTML = ""; }); await go("#/library"); await see(".list .row"); await page.evaluate(() => document.querySelector(".sw-del").click()); await see("#toast .tact"); }, 2);
  await step("J3", 3, "Undo", async () => { await tap("#toast .tact"); await page.waitForTimeout(500); if ((await page.$$(".list .row[data-id]")).length < 2) throw new Error("the song did not come back"); });
  await step("J3", 4, "Recently deleted", async () => { await go("#/trash"); }, 0);

  /* J4 Getting a new song by its name (the job Graham does most), with an AI key. Target: 3 moves, nothing pasted. */
  await open(libFor(cfg.theme), { home: false });
  await step("J4", 1, "Tap search", async () => { await tap("#q"); await page.waitForTimeout(500); }, 0);
  await step("J4", 2, "Type the name", async () => { await type("harbor lights cape fear"); await see("#sr-cat .sr-crow"); }, 1);
  await step("J4", 3, "Tap the song's Get the song", async () => { const pop = page.context().waitForEvent("page", { timeout: 1500 }).catch(() => null); await tap('[data-cat="0"]'); if (await pop) throw new Error("another page opened"); await see("#gs-add"); }, 1);
  await step("J4", 4, "Add to my songs", async () => { await tap("#gs-add"); await page.waitForTimeout(1200); }, 1);
  await step("J4", 5, "The song, with its words, ready to play", async () => { await see("#play"); if (!/grey boats lean/.test(await page.innerText("body"))) throw new Error("the words are not on the page"); }, 0);
  /* the same job when no lyric library has the words */
  await open(libFor(cfg.theme), { home: false, mock: { words: [] } });
  await step("J4", 6, "Get the song when no words are found", async () => { await type("harbor lights cape fear"); await tap('[data-cat="0"]'); await see("#gs-add"); }, 2);
  await step("J4", 7, "Add it with its chords", async () => { await tap("#gs-add"); await see("#play"); }, 1);
  /* and with no AI key */
  await open(libFor(cfg.theme), { home: false, mock: { ai: false } });
  await step("J4", 8, "Type the name with no AI key", async () => { await type("harbor lights cape fear"); await page.waitForTimeout(600); }, 2);
  await step("J4", 9, "Before typing: the ways to add", async () => { await go("#/library"); await page.fill("#q", "").catch(() => {}); await tap("#q"); await page.waitForTimeout(600); });

  /* J5 Finding a song again */
  await open(libFor(cfg.theme), { home: false });
  await step("J5", 1, "Search by title", async () => { await type("river"); await see(".list .row"); }, 2);
  await step("J5", 2, "Search by a word in the song", async () => { await type("lantern"); await page.waitForTimeout(400); }, 2);
  await step("J5", 3, "Search for nothing that matches", async () => { await type("zzzz"); await page.waitForTimeout(600); }, 2);
  await step("J5", 4, "Sort and filter", async () => { await page.click("#qcancel", { timeout: 3000 }).catch(() => {}); await go("#/library"); await page.waitForTimeout(300); const s = await page.$("#sort"); if (!s) throw new Error("no sort control"); await page.selectOption("#sort", { index: 1 }); await page.waitForTimeout(400); });

  /* J6 Settings: every page opens and comes back */
  await open(libFor(cfg.theme));
  await step("J6", 1, "Open Settings from Me", async () => { await go("#/you"); await page.click("#pf-gear, #pf-settings, [aria-label=Settings]", { timeout: 4000 }); await page.waitForTimeout(600); }, 2);
  const pages = cfg.set === "all" ? await page.$$eval("[data-page]", els => els.map(e => e.dataset.page)).catch(() => []) : [];
  let k = 2;
  for (const p of pages) { await step("J6", k++, `Settings: ${p}`, async () => { await page.click(`[data-page='${p}']`, { timeout: 4000 }); await page.waitForTimeout(450); }); await step("J6", k++, `Back from ${p}`, async () => { await page.click(".shead .sh-back, #back", { timeout: 4000 }); await page.waitForTimeout(350); }); }

  /* J7 Empty states */
  await open({ ...LIB, songs: [], settings: { ...LIB.settings, v: 6, theme: cfg.theme } }, { home: false, mock: { ai: false } });
  await step("J7", 1, "Songbook with no songs", async () => { await page.waitForTimeout(300); }, 0);
  await step("J7", 2, "Gigs with no songs", async () => { await go("#/tour"); }, 1);
  await step("J7", 3, "Rehearse with no songs", async () => { await go("#/practice"); }, 1);
  await step("J7", 4, "Me with nothing played", async () => { await go("#/you"); }, 1);
  await step("J7", 5, "Charts with nothing played", async () => { await go("#/charts"); }, 1);

  /* J8 Heavy and odd data */
  const odd = ["A title that is a whole paragraph long because somebody pasted the first verse into the title field and never came back to fix it", "Pneumonoultramicroscopicsilicovolcanoconiosisantidisestablishment", "Canción del río", "川の歌", "أغنية النهر", "Песня реки", "🎸🔥", "https://example.com/a-bare-link", ""];
  const heavy = [...Array(300)].map((_, i) => ({ id: "h" + i, title: odd[i] !== undefined ? odd[i] : `Song number ${i}`, artist: i % 7 ? "The Wanderers" : "", key: "A", format: "chords", body: SONG, duration: 30, playLog: { total: i % 5, last: Date.now() - i * 86400e3, days: {} } }));
  await open(libFor(cfg.theme, { songs: heavy }), { home: false });
  await step("J8", 1, "300 songs, odd titles", async () => { await see(".list .row"); }, 0);
  await step("J8", 2, "The paragraph title's song page", async () => { await go("#/song/h0"); await see("#play"); });
  await step("J8", 3, "The 57-letter word's song page", async () => { await go("#/song/h1"); await see("#play"); });
  await step("J8", 4, "Search in 300 songs", async () => { await go("#/library"); await type("number 29"); });
  await step("J8", 5, "Me with 300 songs", async () => { await go("#/you"); });

  /* J10 Coming back after two weeks away */
  await open(libFor(cfg.theme, { songs: played(LIB.songs, 15), streak: { days: 0 }, settings: { lastBackup: new Date(Date.now() - 40 * 86400e3).toISOString() } }));
  await step("J10", 1, "The Tour after 15 days away", async () => { await page.waitForTimeout(500); }, 0);
  await step("J10", 2, "Songbook after 15 days away", async () => { await go("#/library"); }, 1);
  await step("J10", 3, "Rehearse after 15 days away", async () => { await go("#/practice"); }, 1);

  /* J11 Learning how it works */
  await open(libFor(cfg.theme));
  await step("J11", 1, "Help from Me", async () => { await go("#/you"); await tap("#pf-r-help"); await page.waitForTimeout(600); }, 2);
  await step("J11", 2, "Tips and gestures", async () => { await tap("#s-tips"); await page.waitForTimeout(600); });

  /* J12 Offline, and a refused save */
  await open(libFor(cfg.theme), { home: false });
  await step("J12", 1, "Get a song while offline", async () => { await page.context().setOffline(true); await page.evaluate(() => { Object.defineProperty(navigator, "onLine", { value: false, configurable: true }); window.dispatchEvent(new Event("offline")); }); await type("harbor lights"); await page.waitForTimeout(600); }, 2);
  await step("J12", 2, "Play a saved song while offline", async () => { await go("#/song/a"); await tap("#play"); await page.waitForTimeout(800); }, 2);
  await page.context().setOffline(false).catch(() => {});

  /* J13 The Tour: a stop, its card, a piece of a song */
  await open(libFor(cfg.theme));
  await step("J13", 1, "The Tour", async () => { await see(".rn-neck"); }, 0);
  await step("J13", 2, "Tap the stop that glows", async () => { const id = await page.evaluate(() => (document.querySelector(".rd-node.cur, [data-stop].now") || document.querySelector("[data-stop]:not([data-kind=box])"))?.dataset.stop); if (!id) throw new Error("no stop to tap"); await page.evaluate(i => document.querySelector(`[data-stop="${i}"]`).scrollIntoView({ block: "center" }), id); await page.waitForTimeout(250); const bx = await page.locator(`[data-stop="${id}"]`).boundingBox(); await page.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await see(".rd-pop"); });
  await step("J13", 3, "Tap the card's main button", async () => { const b = await page.$(".rd-pop .btn.primary, .rd-pop .btn"); if (!b) throw new Error("the card has no button"); await b.click(); await page.waitForTimeout(1200); });
  await step("J13", 4, "What opened", async () => { await page.waitForTimeout(600); }, 0);
  await step("J13", 5, "Test up", async () => { await go("#/"); const b = await page.$("#rn-testup, [data-testup], .rn-testup"); if (!b) throw new Error("no Test up at the top of the Tour"); await b.click(); await page.waitForTimeout(600); });

  /* J14 to J17 The other tabs */
  await open(libFor(cfg.theme));
  await step("J14", 1, "Gigs", async () => { await tap("#tabs [data-tab=tour]"); await page.waitForTimeout(600); });
  await step("J14", 2, "Gigs, scrolled", async () => { await page.evaluate(() => window.scrollTo(0, 700)); }, 0);
  await step("J15", 1, "Rehearse", async () => { await tap("#tabs [data-tab=rehearse]"); await page.waitForTimeout(600); });
  await step("J15", 2, "Rehearse, scrolled", async () => { await page.evaluate(() => window.scrollTo(0, 700)); }, 0);
  await step("J16", 1, "Tuner from Me", async () => { await go("#/you"); await tap("#pf-r-tune"); await page.waitForTimeout(900); }, 2);
  await step("J16", 2, "Close the tuner", async () => { await page.click("#tn-done, #tn-x", { timeout: 4000 }); await page.waitForTimeout(400); });
  await step("J17", 1, "Me", async () => { await go("#/you"); }, 1);
  await step("J17", 2, "Me, scrolled", async () => { await page.evaluate(() => window.scrollTo(0, 800)); }, 0);
  await step("J17", 3, "Map from the fans count", async () => { await go("#/"); await page.click("#h-fans", { timeout: 4000 }); await page.waitForTimeout(700); }, 1);
  await step("J17", 4, "Merch", async () => { await go("#/merch"); }, 1);
  await step("J17", 5, "Charts", async () => { await go("#/charts"); }, 1);
  await step("J17", 6, "Support", async () => { await go("#/support"); }, 1);

  /* J18 Time replay (section 3): one phone, the clock moved forward, the app reopened each time; what it says after 0, 1, 3, 8, 15 and 32 days */
  const day0 = Date.now();
  const at = async d => { await page.context().clock.setFixedTime(new Date(day0 + d * 86400e3)); await page.reload(); await page.waitForFunction(() => document.getElementById("app")?.childElementCount > 0); await page.waitForTimeout(700); await settled(page).catch(() => {}); };
  await open(libFor(cfg.theme, { songs: played(LIB.songs, 0) }));
  let n18 = 1;
  for (const d of [0, 1, 3, 8, 15, 32]) {
    await step("J18", n18++, `Day ${d}: the Tour`, async () => { await at(d); await go("#/"); }, 0);
    await step("J18", n18++, `Day ${d}: Me`, async () => { await go("#/you"); }, 1);
  }
  await step("J18", n18++, "Day 32: Gigs (the month changed)", async () => { await go("#/tour"); }, 1);

  /* J19 First use (first-use-audit.md): a fresh phone through its first week, the microphone allowed and refused */
  for (const mic of ["allowed", "denied"]) {
    const base19 = mic === "allowed" ? 1 : 20;
    await open({ songs: [], sets: [], trash: [], settings: { theme: cfg.theme } }, { mock: { ai: false }, mic });
    await step("J19", base19, `Mic ${mic}: first launch`, async () => { await page.waitForSelector("#app > *"); }, 0);
    await step("J19", base19 + 1, `Mic ${mic}: answer the first question`, async () => { const b = await page.$(".gm [data-k=genre], .rd-level button, .ob button, #ob-go"); if (b) await b.click(); const ok = await page.$("#gm-ok, .rd-level [data-new]"); if (ok) await ok.click(); await page.waitForTimeout(700); });
    await step("J19", base19 + 2, `Mic ${mic}: the first stop`, async () => { const b = await page.$(".rd-node.cur, #rn-now-open, [data-stop].now"); if (!b) throw new Error("no first stop to tap"); await b.click(); await page.waitForTimeout(900); const go2 = await page.$(".rd-pop .btn.primary, .rd-pop .btn"); if (go2) { await go2.click(); await page.waitForTimeout(1200); } });
    await step("J19", base19 + 3, `Mic ${mic}: where listening starts`, async () => { await page.waitForTimeout(1500); }, 0);
    await step("J19", base19 + 4, `Mic ${mic}: the tuner, Allow microphone`, async () => { await go("#/you"); await tap("#pf-r-tune"); await page.waitForTimeout(800); await page.getByText("Allow microphone").first().click({ timeout: 3000 }); await page.waitForTimeout(1500); }, 3);
    await step("J19", base19 + 5, `Mic ${mic}: Rehearse, the first lesson`, async () => { await page.click("#tn-done, #tn-x", { timeout: 2000 }).catch(() => {}); await go("#/practice"); await page.waitForTimeout(500); const b = await page.$(".pr-go, .lesson .btn, .btn.primary"); if (b) { await b.click(); await page.waitForTimeout(1200); } await page.getByText("Start on the neck").first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(1500); }, 3);
    if (mic === "allowed") for (const [i, d] of [[7, 1], [8, 3], [9, 8]]) await step("J19", i, `First week, day ${d}: back on the Tour`, async () => { await at(d); await go("#/"); }, 0);
  }


  /* J20 Every screen (the inventory in docs/audit/ux-audit.md): each page of the app, full length, with songs in it */
  if (cfg.set === "all") {
    await open(libFor(cfg.theme));
    const setId = await page.evaluate(() => import(new URL("app.js", location.href)).then(m => m.data.sets?.[0]?.id || ""));
    const ROUTES = [["#/", "Tour"], ["#/library", "Songbook"], ["#/song/a", "A song"], ["#/tour", "Gigs"], ["#/practice", "Rehearse"], ["#/practice/neck", "The neck"], ["#/you", "Me"], ["#/you/chords", "Me: Chords"], ["#/you/stats", "Me: Your stats"], ["#/playmap", "Map"], ["#/charts", "Charts"], ["#/merch", "Merch"], ["#/merch/looks", "Merch: looks"], ["#/support", "Support"], ["#/settings", "Settings"], ["#/trash", "Recently deleted"], ["#/gestures", "Tips and gestures"], ["#/sketch", "Sketch"], ...(setId ? [["#/set/" + setId, "A set"]] : []), ["#/duel/nonsense", "A broken duel link"], ["#/import/nonsense", "A broken share link"], ["#/nowhere", "An unknown address"]];
    let n20 = 1;
    for (const [h, label] of ROUTES) await step("J20", n20++, `Screen: ${label} (${h})`, async () => { await go(h); await page.waitForTimeout(400); }, 0, { full: true });
  }

  /* J21 Every row of a song's Tools, opened the way a person would */
  if (cfg.set === "all") {
    await open(libFor(cfg.theme), { home: false });
    await go("#/song/a"); await see("#more");
    const tabs21 = ["play", "practice", "song"]; let n21 = 1;
    const close21 = async () => { await page.keyboard.press("Escape").catch(() => {}); await page.evaluate(() => import(new URL("dial.js", location.href)).then(m => m.closeDial?.()).catch(() => {})); await page.waitForTimeout(200); await page.evaluate(() => { document.querySelectorAll(".dial").forEach(e => e.remove()); document.querySelectorAll(".ask, .menu").forEach(e => e.remove()); document.getElementById("layer").innerHTML = ""; }); await page.waitForTimeout(250); if (!/#\/song\/a/.test(await page.evaluate(() => location.hash))) { await go("#/song/a"); await see("#more"); } };
    for (const tb of tabs21) {
      await page.evaluate(() => document.getElementById("more")?.click()); await see(".menu").catch(() => {}); await page.click(`.menu [data-tab="${tb}"]`, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300);
      const ids = await page.$$eval(".menu [data-m]", els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height > 0).map(e => e.dataset.m)).catch(() => []);
      await step("J21", n21++, `Tools: the ${tb} tab`, async () => {}, 2);
      await close21();
      for (const id of ids) {
        await step("J21", n21++, `Tools, ${tb}: ${id}`, async () => { await page.evaluate(() => document.getElementById("more")?.click()); await see(".menu"); await page.click(`.menu [data-tab="${tb}"]`, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(250); await page.evaluate(id => { const b = [...document.querySelectorAll(`.menu [data-m="${id}"]`)].find(e => e.offsetParent); if (!b) throw new Error("row not shown"); b.click(); }, id); await page.waitForTimeout(900); }, 3);
        await close21();
      }
    }
  }

  /* J22 Every other sheet and question card (the inventory), reached by its button where there is one */
  if (cfg.set === "all") {
    let n22 = 1;
    const viaCode = async (label, mod, call) => { await step("J22", n22++, `Sheet: ${label}`, async () => { await page.evaluate(([mod, call]) => Promise.all([import(new URL(mod, location.href)), import(new URL("app.js", location.href))]).then(([m, a]) => { const song = a.data.songs[0]; const [fn, kind] = call.split(":"), A = { none: [], song: [song], q: ["harbor lights"], words: [{ title: "Harbor Lights" }, { title: "Harbor Lights" }, () => {}], paste: ["G D Em C\ngrey boats lean on the harbor wall"], bad: ["nonsense"], songcb: [song, () => {}], cb: [() => {}], opts: [{}], songtrue: [song, true] }[kind]; return m[fn](...A); }), [mod, call]); await page.waitForTimeout(900); }, 0); await page.keyboard.press("Escape").catch(() => {}); await page.evaluate(() => { document.querySelectorAll(".ask, .menu, .tn, #tuner").forEach(e => e.remove()); document.getElementById("layer").innerHTML = ""; }); };
    const viaTap = async (label, h, sel, cost = 2) => { await step("J22", n22++, `Sheet: ${label}`, async () => { await go(h); await page.evaluate(s => { const el = document.querySelector(s); if (!el) throw new Error("no button: " + s); el.scrollIntoView({ block: "center" }); el.click(); }, sel); await page.waitForTimeout(900); }, cost); await page.keyboard.press("Escape").catch(() => {}); await page.evaluate(() => { document.querySelectorAll(".ask").forEach(e => e.remove()); document.getElementById("layer").innerHTML = ""; }); };
    await open(libFor(cfg.theme, { trash: [{ type: "song", item: { ...LIB.songs[0], id: "z1" }, deletedAt: new Date(Date.now() - 86400e3).toISOString() }] }));
    await viaTap("Your gig streak (the flame)", "#/", "#h-streak", 1);
    await viaTap("Test up", "#/", "#rn-testup", 1);
    await viaTap("Your name", "#/you", "#pf-name");
    await viaTap("Milestones", "#/you", "#pf-miles");
    await viaTap("A chord stamp", "#/you/chords", "[data-stamp]", 3);
    await viaTap("A guitar in the shop", "#/merch", ".mc [data-gt]", 2);
    await viaTap("Try it on", "#/merch", ".mc [data-id]", 2);
    await step("J22", n22++, "Sheet: About this song (the link under the title)", async () => { await go("#/song/a"); await page.getByText("about this song").first().click({ timeout: 4000 }); await page.waitForTimeout(900); }, 2); await page.keyboard.press("Escape").catch(() => {}); await page.evaluate(() => { document.getElementById("layer").innerHTML = ""; });
    await viaTap("About the map", "#/playmap", "#tm-info", 2);
    await viaTap("Plant your flag", "#/playmap", "#tm-flag", 2);
    await viaTap("Delete for good (Recently deleted)", "#/trash", "[data-forget]", 3);
    await viaTap("Delete all (Recently deleted)", "#/trash", "#t-empty", 3);
    for (const [label, mod, call] of [
      ["More", "hud.js", "openMore:none"], ["Tuner", "tuner.js", "openTuner:none"], ["Tune-up check", "tuneup.js", "tuneUpCheck:song"],
      ["Get the song", "findai.js", "getSong:q"], ["Chord chart with AI", "findai.js", "chartSheet:q"], ["Add the words", "findai.js", "wordsSheet:words"], ["What can I play next?", "findai.js", "nextSongs:none"],
["Shared with you (a good link is not made here; a broken one)", "share.js", "renderImport:bad"], ["Play together", "share.js", "duetSheet:song"],
      ["Add to set", "sets.js", "addToSet:song"], ["Listen", "listen.js", "listenSheet:songtrue"], ["YouTube video", "youtube.js", "youtubeSheet:song"],
      ["Make it easier", "aitools.js", "easierSheet:song"], ["Spark tone", "aitools.js", "toneSheet:song"], ["Language practice", "german.js", "germanSheet:songcb"], ["Learn a language", "german.js", "langPicker:cb"],
      ["Your guitarist", "maker.js", "makerSheet:opts"], ["Let me hear you (mic)", "opening.js", "micSheet:cb"], ["Build your guitar", "builder.js", "openBuilder:none"]
    ]) await viaCode(label, mod, call);
    /* the Show complete screen at the end of a gig: a short song played through */
    await open(libFor(cfg.theme, { songs: [{ ...LIB.songs[0], id: "g", duration: 14 }], settings: { plainPlay: false } }), { home: false });
    await step("J22", n22++, "Show complete (the end of a gig)", async () => { await go("#/song/g"); await tap("#play"); await page.waitForSelector(".gc", { timeout: 42000 }); }, 1, { limit: 45000, full: true });
  }



  await page.context().close().catch(() => {});
  fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify(rows, null, 1));
  void base; void t;
});
