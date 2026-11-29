// 5.22.0 Get a song in one tap (UX-1, UX-2, UX-3, UX-5): every search result gets the whole song in the app; the words are
// looked up in widening steps and in a second library; a song with no words yet is kept and asked for again; nothing sends
// the player to a chord site to copy and paste. The song and its words are invented.
import test from "node:test";
import assert from "node:assert/strict";
import { skip, LIB, phone, useBrowser } from "./harness.mjs";
useBrowser();

const CHART = { found: true, title: "Harbor Lights (Remastered 2011)", artist: "The Cape Fear feat. Mara Lowe", album: "Northern Coast", duration: 222, key: "G", capo: 0, tuning: "standard", bpm: 90, strum: "D DU UDU",
  sections: [{ name: "Verse", chords: "G D Em C", repeat: 1 }, { name: "Chorus", chords: "C G D", repeat: 1 }], confidence: "high" };
const PLAIN = "grey boats lean on the harbor wall\nwaiting on a tide to call\n\nbring the lights home\nbring the long way round";
const V = { id: 1, trackName: "Harbor Lights", artistName: "The Cape Fear", albumName: "Northern Coast", duration: 221, instrumental: false, plainLyrics: PLAIN, syncedLyrics: "" };
const TRACK = { trackName: "Harbor Lights", artistName: "The Cape Fear", collectionName: "Northern Coast", trackViewUrl: "https://music.apple.com/us/album/a/1?i=5", trackTimeMillis: 221000, artworkUrl100: "https://is1-ssl.mzstatic.com/hl/100x100bb.jpg", releaseDate: "2019-01-01" };
const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "retry-after" };
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });

/* lrc(url) answers a LRCLIB call; ovh answers the second library (null: nothing there) */
async function setup(t, { lrc = () => [V], ovh = null, key = true, lib = LIB } = {}) {
  const calls = { ai: 0, lrc: [], ovh: [], out: [] };
  const page = await phone(t, { ...lib, settings: { ...lib.settings, countIn: false } }, { prepare: async p => {
    await p.route(/api\.anthropic\.com/, r => { calls.ai++; const placing = /You place a song's chords/.test(JSON.parse(r.request().postData() || "{}").system || ""); json(r, { content: [{ type: "text", text: JSON.stringify(placing ? { found: false } : CHART) }], stop_reason: "end_turn" }); });
    await p.route(/lrclib\.net\/api/, r => { const u = decodeURIComponent(r.request().url()); calls.lrc.push(u); const get = /\/api\/get\?/.test(u), ans = lrc(u); get ? (ans.length ? json(r, ans[0]) : json(r, {}, 404)) : json(r, ans); });
    await p.route(/api\.lyrics\.ovh/, r => { calls.ovh.push(decodeURIComponent(r.request().url())); ovh ? json(r, { lyrics: ovh }) : json(r, {}, 404); });
    await p.route(/api\.getsong\.co/, r => json(r, { search: [] }));
    await p.route(/itunes\.apple\.com/, r => json(r, { results: [TRACK] }));
    await p.route(/mzstatic\.com/, r => r.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("89504e470d0a1a0a", "hex") }));
    await p.route(/ultimate-guitar|chordify|google\.com\/search/, r => { calls.out.push(r.request().url()); r.fulfill({ status: 200, body: "x" }); });
    if (key) await p.addInitScript(() => { try { localStorage.setItem("tabs.apikey.v1", "sk-ant-test"); } catch { /* blocked */ } });
  } });
  return { page, calls };
}
const search = async (page, q) => { await page.click("#q").catch(() => {}); await page.fill("#q", q); await page.dispatchEvent("#q", "input"); await page.waitForTimeout(450); };
const stored = async page => { await page.waitForFunction(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.some(s => s.ai === "chart")); return page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.ai === "chart")); }; /* the one Get the song added, once it's saved */

test("UX-1, UX-2: a search result gets the whole song in three moves (search, the song's button, Add), with nothing opened outside the app", { skip: skip() }, async t => {
  const { page, calls } = await setup(t);
  const pages = []; page.context().on("page", p => pages.push(p));
  await search(page, "harbor lights");                                   /* move 1: type the name */
  await page.waitForSelector('[data-cat="0"]');
  const labels = await page.locator("#sr-cat .sr-act").allInnerTexts();
  assert.deepEqual([...new Set(labels)], ["Get the song"], "one action on every row");
  assert.doesNotMatch(await page.innerText("#sr-cat"), /Ultimate Guitar|Chordify|Get the chords/);
  await page.click('[data-cat="0"]');                                    /* move 2: the song's button */
  await page.waitForSelector("#gs-add", { timeout: 9000 });
  assert.equal(await page.locator(".cl-sheet, #cl-open").count(), 0, "no chart-link sheet");
  assert.match(await page.innerText(".gs-chart"), /grey boats lean on the harbor wall/, "the words are in");
  await page.click("#gs-add");                                           /* move 3: Add */
  await page.waitForSelector("#play");
  const s = await stored(page);
  assert.match(s.body, /grey boats lean/); assert.equal(s.wordsMissing, undefined);
  assert.equal(pages.length, 0, "no other page or app was opened"); assert.equal(calls.out.length, 0, "no chord site was asked for");
  /* coming back to the app no longer asks to paste */
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".panel.backpaste").count(), 0, "no Welcome back paste sheet");
});

test("UX-3: when the first lookups miss, the tidied title and first artist find the words (no \"(Remastered)\", no \"feat.\")", { skip: skip() }, async t => {
  const { page, calls } = await setup(t, { lrc: u => /track_name=Harbor Lights&artist_name=The Cape Fear$/.test(u) ? [V] : [] });
  await search(page, "harbor lights"); await page.click("#fc-ai");
  await page.waitForSelector("#gs-add", { timeout: 9000 });
  assert.match(await page.innerText(".gs-chart"), /grey boats lean on the harbor wall/);
  assert.ok(calls.lrc.some(u => /Remastered/.test(u)), "the title as the chart had it was asked first");
  assert.equal(calls.ovh.length, 0, "the second library isn't needed");
});

test("UX-3: when LRCLIB has nothing, the second library's words go in, and the sheet says where they came from", { skip: skip() }, async t => {
  const { page, calls } = await setup(t, { lrc: () => [], ovh: PLAIN });
  await search(page, "harbor lights"); await page.click("#fc-ai");
  await page.waitForSelector("#gs-add", { timeout: 9000 });
  assert.match(await page.innerText(".gs-chart"), /bring the lights home/);
  assert.match(await page.innerText(".cs-src"), /Lyrics from Lyrics\.ovh/);
  assert.match(calls.ovh[0], /\/v1\/The Cape Fear feat\. Mara Lowe\/Harbor Lights$/);
  await page.click("#gs-add"); await page.waitForSelector("#play");
  assert.equal((await stored(page)).words.src, "ovh");
});

test("UX-3: no library has the words: the song is kept with its chords, says Louie keeps looking, and the words go in when they turn up (Undo takes them out)", { skip: skip() }, async t => {
  let have = false;
  const { page } = await setup(t, { lrc: () => have ? [V] : [] });
  await search(page, "harbor lights"); await page.click("#fc-ai");
  await page.waitForSelector("#gs-add", { timeout: 9000 });
  assert.match(await page.innerText(".gs-pick"), /Louie couldn't find the words yet\. Add the song and he'll keep looking\./);
  await page.click("#gs-add"); await page.waitForSelector("#play");
  let s = await stored(page);
  assert.equal(s.wordsMissing, true); assert.doesNotMatch(s.body, /grey boats/);
  /* a day later the library has it: opening the song puts the words in */
  have = true;
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("tabs-v1")); d.songs.find(x => x.wordsMissing).wordsTried = Date.now() - 30 * 3600e3; delete d._savedAt; localStorage.setItem("tabs-v1", JSON.stringify(d)); });
  await page.reload(); await page.waitForSelector("#play");
  await page.waitForFunction(() => /Louie found the words to Harbor Lights/.test(document.getElementById("toast")?.innerText || ""), null, { timeout: 9000 });
  await page.waitForFunction(() => /grey boats lean/.test(JSON.parse(localStorage.getItem("tabs-v1")).songs.find(x => x.ai === "chart").body));
  s = await stored(page);
  assert.equal(s.wordsMissing, undefined);
  await page.click("#toast .tact");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(x => x.ai === "chart").wordsMissing === true);
});

test("UX-5: offline, search says getting a song needs a connection and offers no Get the song button", { skip: skip() }, async t => {
  const { page } = await setup(t);
  await page.evaluate(() => { Object.defineProperty(navigator, "onLine", { value: false, configurable: true }); });
  await search(page, "harbor lights");
  await page.waitForSelector("#sr-offline");
  assert.match(await page.innerText("#sr-offline"), /Getting a song needs a connection\. Your saved songs still play\./);
  assert.equal(await page.locator("#sr-cat .sr-act").count(), 0);
});

test("The removed copy-and-paste path is gone from the code: no chart-link sheet, no site buttons, no paste-on-return", { skip: skip() }, async t => {
  const { page } = await setup(t);
  const r = await page.evaluate(async () => { const f = await import("/findai.js"), a = await import("/app.js"); return { link: typeof f.chartLinkSheet, find: typeof f.findChartLink, expect: typeof a.expectPaste, card: typeof a.findCard }; });
  assert.deepEqual(r, { link: "undefined", find: "undefined", expect: "undefined", card: "undefined" });
});
