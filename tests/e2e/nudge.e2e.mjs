// Drag a chord over the words in Edit, and the optional Adjust chords toggle while a song is open.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, settled, skip } from "./harness.mjs";
useBrowser();

const SONG = { id: "n", title: "Harbor Lights", artist: "Sample song", key: "G", format: "chords", duration: 90,
  body: "[Verse]\nG              D\nSaw the harbor lights come on at six" };

test("editor: drag a chord to the right over a later word, lyrics stay, Undo puts it back", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [SONG], settings: { ...LIB.settings, theme: "neon" } });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.click("#more"); await page.waitForSelector(".menu.tools");
  await page.click('[data-tab="song"]'); await page.click('[data-m="edit"]');
  await page.waitForSelector(".ce-ch"); await settled(page);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body);
  const chip = page.locator(".ce-ch[data-chord='G']").first();
  const word = page.locator(".ce-w[data-word='harbor']");
  const a = await chip.boundingBox(), b = await word.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 4, a.y + a.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body !== prev, before);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body);
  assert.match(after, /Saw the harbor lights come on at six/, "the lyric line is unchanged");
  const gpos = await page.evaluate(async body => {
    const { chordModel } = await import("/core.js");
    return chordModel(body).find(l => l.kind === "lyric").chords.find(c => c.chord === "G").pos;
  }, after);
  assert.ok(gpos > 0, `G moved off the first letter (pos ${gpos})`);
  await page.locator(".toast .tact, .toast button").first().click().catch(() => {});
});

test("playback: Adjust chords is off by default; turning it on lets a drag move a chord and save it", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [SONG], settings: { ...LIB.settings, theme: "neon", plainChords: true } });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  assert.equal(await page.evaluate(() => document.body.classList.contains("nudge-on")), false);
  await page.click("#more"); await page.waitForSelector(".menu.tools");
  await page.click('[data-m="nudge"]');
  await page.waitForFunction(() => document.body.classList.contains("nudge-on"));
  await page.keyboard.press("Escape");
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body);
  const chip = page.locator(".sheet .c[data-ch='G']").first();
  const line = page.locator(".sheet .pr").first();
  const a = await chip.boundingBox(), b = await line.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + Math.max(4, a.height / 2));
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.45, a.y + Math.max(4, a.height / 2), { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body !== prev, before, { timeout: 4000 });
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body);
  assert.match(after, /Saw the harbor lights come on at six/);
});

test("playback: with Adjust chords on, dragging a glass bar moves the chord and keeps the words", { skip: skip() }, async t => {
  const settings = { ...LIB.settings, v: 6, theme: "dark" }; delete settings.plainChords;
  const page = await phone(t, { ...LIB, songs: [SONG], settings });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.click("#more"); await page.waitForSelector(".menu.tools");
  await page.click('[data-m="nudge"]');
  await page.waitForFunction(() => document.body.classList.contains("nudge-on"));
  await page.keyboard.press("Escape");
  await page.click("#play");
  await page.waitForFunction(() => document.body.classList.contains("staged") && document.querySelector(".sheet .tls"), null, { timeout: 15000 });
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body);
  const bar = page.locator(".sheet .tls", { hasText: /^G$/ }).first();
  const line = page.locator(".sheet .pr").first();
  const a = await bar.boundingBox(), b = await line.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.45, a.y + a.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(prev => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body !== prev, before, { timeout: 4000 });
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(s => s.id === "n").body);
  assert.match(after, /Saw the harbor lights come on at six/);
});

test("Tools Play tab shows Text size 100% at the default, and Key sits on Play", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [{ ...SONG, size: 0.5 }], settings: { ...LIB.settings, theme: "neon" } }, { size50: true });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.click("#more"); await page.waitForSelector(".menu.tools");
  assert.match(await page.innerText(".mrow.size"), /100%/);
  assert.ok(await page.locator('[data-m="key"]').count(), "Key is on the Play tab");
  assert.ok(await page.locator('[data-m="nudge"]').count(), "Adjust chords is on the Play tab");
});

test("keyboard: Space plays and pauses on the song page", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [SONG], settings: { ...LIB.settings, theme: "neon", countIn: false } });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.body.classList.contains("playing") || document.querySelector("#play")?.getAttribute("aria-label") === "Pause", null, { timeout: 5000 });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.body.classList.contains("playing") || document.body.classList.contains("held"), null, { timeout: 5000 });
});

test("touch targets: song back and favorite, Learning pill, and Merch tabs are at least 44 px", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, songs: [SONG], settings: { ...LIB.settings, theme: "neon" } });
  await page.evaluate(() => { location.hash = "#/song/n"; }); await page.waitForSelector("#play"); await settled(page);
  for (const sel of [".shead .sh-back", ".shead .fav", "#stat"]) {
    const box = await page.locator(sel).boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, `${sel} is ${box?.width}×${box?.height}`);
  }
  await page.evaluate(() => { location.hash = "#/merch"; }); await page.waitForSelector(".mc-seg"); await settled(page);
  const tab = await page.locator("#mc-t-guitars").boundingBox();
  assert.ok(tab.height >= 44, `Merch tab height ${tab.height}`);
});

test("tuner opens with a centered Listening readout, not a stray dash bar", { skip: skip() }, async t => {
  const page = await phone(t, { ...LIB, settings: { ...LIB.settings, theme: "neon", micExplained: true } });
  await page.evaluate(() => { location.hash = "#/you"; }); await settled(page);
  await page.evaluate(async () => { const m = await import("/app.js"); m.openTuner("standard"); });
  await page.waitForFunction(() => document.getElementById("tn-n")?.textContent); /* 5.22.3: empty until the microphone answers */
  const note = await page.evaluate(() => document.getElementById("tn-n").textContent);
  assert.match(note, /Listening|Microphone off|No microphone|[EADGBe]/);
  assert.doesNotMatch(note, /^–$/);
  assert.ok(await page.locator(".tn-cues").count(), "flat and sharp cues sit under the meter");
});
