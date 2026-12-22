// 5.22.3: the fixes from the review of the glass-bar and drag-chord pass.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, settled, skip, FAKE_MIC } from "./harness.mjs";
useBrowser();

const SONG = { id: "n", title: "Night Signal", artist: "The Low Tide", key: "Em", format: "chords", duration: 30, bpm: 96,
  body: "[Verse]\nEm              Em          C\nLow lights on the empty pier\nG               D\nSoft rain on the harbour wall" };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n"));
const rr = (theme, more = {}) => { const s = { ...LIB.settings, v: 6, theme, ...more }; delete s.plainChords; return s; };
/* WCAG contrast of two "rgb(r, g, b)" or "#rrggbb" colours */
const contrast = (a, b) => {
  const rgb = c => c.startsWith("#") ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  const lum = c => { const [r, g, bl] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test("Light: the song bar's length, Loop and Tools read against the cream bar; Dark keeps its cream words", { skip: skip() }, async t => {
  for (const theme of ["light", "dark"]) {
    const page = await phone(t, { ...LIB, songs: [SONG], settings: rr(theme) });
    await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
    const cols = await page.evaluate(() => [...document.querySelectorAll(".player.rr-amp small")].map(e => [e.textContent.trim(), getComputedStyle(e).color]));
    assert.ok(cols.length >= 3, "the bar has its three words");
    for (const [word, c] of cols) {
      if (theme === "light") assert.ok(contrast(c, "#E4D2A8") >= 4.5, `${word} is ${contrast(c, "#E4D2A8").toFixed(2)}:1 on the cream bar`);
      else assert.equal(c, "rgb(234, 219, 192)", `${word} stays cream in Dark`);
    }
    await page.close();
  }
});

test("Gig: Next names the next different chord (Em, Em, C reads Next C) just above the bar you're playing", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [SONG], settings: rr("dark", { countIn: false, plainPlay: false }) });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.click("#play");
  await page.waitForFunction(() => document.getElementById("gg-next") && document.querySelector("#sheet .tls.on b")?.textContent === "Em", null, { timeout: 15000 });
  const r = await page.evaluate(() => {
    const n = document.getElementById("gg-next"), bar = document.querySelector("#sheet .tls.on").closest(".tlb");
    const a = n.getBoundingClientRect(), b = bar.getBoundingClientRect();
    return { text: n.textContent, on: document.querySelector("#sheet .tls.on b").textContent, bottom: a.bottom, barTop: b.top, right: a.right, barRight: b.right };
  });
  assert.equal(r.text, "NEXTC", `while ${r.on} plays the cue reads ${r.text}`);
  assert.ok(r.bottom <= r.barTop + 2, "the cue sits above the bar");
  assert.ok(Math.abs(r.right - r.barRight) <= 2, "lined up with the bar's right end");
});

test("an unmarked song says Mark as learning in a dashed pill, and VoiceOver reads the same words", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [SONG], settings: rr("light") });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#stat"); await settled(page);
  const pill = await page.evaluate(() => { const s = document.getElementById("stat"); return { text: s.textContent, label: s.getAttribute("aria-label"), border: getComputedStyle(s).borderStyle }; });
  assert.equal(pill.text, "Mark as learning");
  assert.match(pill.label, /^Mark as learning/);
  assert.equal(pill.border, "dashed");
  await page.click("#stat");
  await page.waitForFunction(() => document.getElementById("stat").textContent === "Learning");
  assert.match(await page.getAttribute("#stat", "aria-label"), /^Learning/);
});

test("Tuner: with the microphone blocked the heading says Microphone off, never Listening; the cue words sit on the Chromatic dial", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, settings: rr("dark", { micExplained: true, tunerMode: "chromatic", tipsSeen: { ...LIB.settings.tipsSeen, tuner: true } }) }, {
    prepare: p => p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error("no"), { name: "NotAllowedError" }); }; }) });
  await page.evaluate(async () => (await import("/app.js")).openTuner("standard"));
  await page.waitForFunction(() => document.getElementById("tn-n")?.textContent === "Microphone off");
  await page.waitForTimeout(600); /* real timer: nothing later puts Listening back */
  assert.equal(await page.evaluate(() => document.getElementById("tn-n").textContent), "Microphone off");
  assert.match(await page.evaluate(() => document.getElementById("tn-say").textContent), /Settings/);
  const cues = await page.evaluate(() => ({ dial: [...document.querySelectorAll(".tn-dial text")].map(x => x.textContent), above: getComputedStyle(document.querySelector(".tn-cues")).display }));
  for (const w of ["Flat, tune up", "In tune", "Sharp, tune down"]) assert.ok(cues.dial.includes(w), `${w} is on the dial`);
  assert.equal(cues.above, "none", "the row above the dial is gone in Chromatic");
});

test("Tuner: with the microphone on and nothing heard it says Listening", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, settings: rr("light", { micExplained: true, tunerMode: "chromatic", tipsSeen: { ...LIB.settings.tipsSeen, tuner: true } }) }, { prepare: p => p.addInitScript(FAKE_MIC) });
  await page.evaluate(async () => (await import("/app.js")).openTuner("standard"));
  await page.waitForFunction(() => document.getElementById("tn-n")?.textContent === "Listening");
});

test("dragging a chord keeps the song's loop, and Undo puts the sheet back with the loop still there", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [{ ...SONG, loop: { a: 1, b: 2, build: false } }], settings: rr("dark") });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.evaluate(async () => (await import("/nudge.js")).setNudgeOn(true));
  const before = (await saved(page)).body;
  const bar = await page.locator("#sheet .tls").first().boundingBox();
  await page.mouse.move(bar.x + 20, bar.y + bar.height / 2); await page.mouse.down();
  await page.mouse.move(bar.x + 120, bar.y + bar.height / 2, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body !== prev, before);
  assert.deepEqual((await saved(page)).loop, { a: 1, b: 2, build: false }, "the loop is kept");
  await page.locator(".toast button").first().click();
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body === prev, before);
  assert.deepEqual((await saved(page)).loop, { a: 1, b: 2, build: false }, "still there after Undo");
});

test("Edit: Move right and Move left put a chord on the next or previous word without dragging; words unchanged, Undo works", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [{ ...SONG, loop: { a: 1, b: 2, build: false } }], settings: { ...LIB.settings, theme: "neon" } });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.click("#more"); await page.waitForSelector(".menu.tools");
  await page.click('[data-tab="song"]'); await page.click('[data-m="edit"]');
  await page.waitForSelector(".ce-ch[data-chord='Em']"); await settled(page);
  /* the second Em, over the middle of the line, has a word on each side */
  const posOf = body => page.evaluate(async b => { const { chordModel } = await import("/core.js"); return [...chordModel(b).find(l => l.kind === "lyric").chords].sort((x, y) => x.pos - y.pos)[1].pos; }, body);
  const em2 = () => page.locator(".ce-ch[data-chord='Em']").nth(1);
  const start = (await saved(page)).body, p0 = await posOf(start);
  await em2().click(); await page.waitForSelector("#ce-right");
  await page.click("#ce-right");
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body !== prev, start);
  const moved = (await saved(page)).body, p1 = await posOf(moved);
  const words = "Low lights on the empty pier";
  assert.ok(moved.includes(words), "the words are unchanged");
  assert.ok(p1 === 0 || words[p1 - 1] === " ", `Em sits at the start of a word (${p1})`);
  assert.ok(p1 > p0, `Em moved right (${p0} to ${p1})`);
  assert.deepEqual((await saved(page)).loop, { a: 1, b: 2, build: false }, "the loop is kept");
  await em2().click(); await page.waitForSelector("#ce-left");
  await page.click("#ce-left");
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body !== prev, moved);
  assert.ok(await posOf((await saved(page)).body) < p1, "Move left goes back a word");
  await page.locator(".toast button").first().click();
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body === prev, moved);
});

test("Tab bar: the marks on the unlit knobs are light in Dark and Light", { skip: skip() }, async t => {
  for (const theme of ["light", "dark"]) {
    const page = await phone(t, { ...LIB, songs: [SONG], settings: rr(theme) }, { home: true });
    await page.waitForSelector("#tabs .tb-ic"); await settled(page);
    const c = await page.evaluate(() => getComputedStyle(document.querySelector('#tabs a:not([aria-current]) .tb-ic')).color);
    assert.equal(c, "rgba(246, 238, 224, 0.8)", `${theme}: ${c}`);
    await page.close();
  }
});
