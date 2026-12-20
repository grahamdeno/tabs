// Playback after the glass-bar pass: count-in order, bars stay above the words, chords advance in order.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, settled, skip } from "./harness.mjs";
useBrowser();

const SONG = {
  id: "z", title: "Night Signal", artist: "The Low Tide", key: "Em", format: "chords", duration: 36, bpm: 96,
  body: `[Intro]
Em      C       G       D
Em      C       G       D

[Verse]
Em              C
Low lights on the empty pier
G               D
Soft rain on the harbour wall
Em              C
Quiet streets and shuttered shops
G               D
Who is waiting by the door

[Verse]
Em              C
Keep the lantern by the stair
G               D
Hold the line until the dawn
Em              C
Boots and thunder down the lane
G               D
Stay until the dark is gone`
};

async function gigPage(t) {
  const settings = { ...LIB.settings, v: 6, theme: "dark", countIn: true, plainPlay: false };
  delete settings.plainChords;
  const page = await phone(t, { ...LIB, songs: [SONG], settings }, { viewport: { width: 393, height: 852 }, deviceScaleFactor: 3 });
  await page.evaluate(() => { location.hash = "#/song/z"; });
  await page.waitForSelector("#play");
  await settled(page);
  return page;
}

test("count-in numbers appear in order with no skipped or repeated beats", { skip: skip() }, async t => {
  const page = await gigPage(t);
  await page.evaluate(() => {
    window.__counts = [];
    const note = () => {
      const n = document.querySelector("#st-open .so-n")?.textContent || document.querySelector(".countin")?.textContent || "";
      if (n && window.__counts[window.__counts.length - 1] !== n) window.__counts.push(n);
    };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, characterData: true });
    const loop = () => { note(); if (document.body.classList.contains("playing") || window.__counts.length) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await page.click("#play");
  await page.waitForFunction(() => (window.__counts || []).includes("4"), null, { timeout: 10000 });
  await page.waitForFunction(() => document.body.classList.contains("playing") && !document.querySelector("#st-open, .countin"), null, { timeout: 8000 });
  const counts = await page.evaluate(() => window.__counts);
  assert.deepEqual(counts, ["1", "2", "3", "4"], `count-in sequence was ${counts.join(",")}`);
});

test("every chord bar stays above its lyric line for the whole song", { skip: skip() }, async t => {
  const page = await gigPage(t);
  await page.click("#play");
  await page.waitForFunction(() => document.body.classList.contains("playing") && !document.querySelector("#st-open, .countin"), null, { timeout: 12000 });
  const bad = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 28000) {
    const snap = await page.evaluate(() => {
      const issues = [];
      for (const line of document.querySelectorAll("#sheet > .pr, #sheet > .crow")) {
        const bar = line.querySelector(":scope > .tlb");
        if (!bar) { if (line.querySelector(".c[data-ch]")) issues.push({ kind: "missing-bar", text: line.innerText.replace(/\s+/g, " ").slice(0, 40) }); continue; }
        if (line.firstElementChild !== bar) issues.push({ kind: "order", first: line.firstElementChild?.className });
        const lyric = line.querySelector(".w, .l");
        if (lyric && bar.getBoundingClientRect().top > lyric.getBoundingClientRect().top + 1) {
          issues.push({ kind: "below", text: line.innerText.replace(/\s+/g, " ").slice(0, 40), bar: bar.getBoundingClientRect().top, lyric: lyric.getBoundingClientRect().top });
        }
        if (document.body.classList.contains("staged") && (line.classList.contains("st-now") || line.classList.contains("st-next"))) {
          const vis = getComputedStyle(bar).visibility, h = bar.getBoundingClientRect().height;
          if (vis === "hidden" || h < 8) issues.push({ kind: "hidden", text: line.innerText.replace(/\s+/g, " ").slice(0, 40), vis, h });
        }
      }
      return issues;
    });
    if (snap.length) { bad.push(...snap); break; }
    const done = await page.evaluate(() => /Boots and thunder/.test(document.querySelector("#sheet > .st-now")?.innerText || ""));
    if (done) break;
    await page.waitForTimeout(40);
  }
  assert.deepEqual(bad, [], "a chord bar left its place above the words");
});

test("the teal sweep advances chord by chord, even when a 10-in-a-row callout shows", { skip: skip() }, async t => {
  const page = await gigPage(t);
  await page.evaluate(() => {
    window.__chords = [];
    window.__callout = false;
    const note = () => {
      if (document.querySelector(".co")) window.__callout = true;
      const on = document.querySelector("#sheet .tls.on b")?.textContent || "";
      const now = document.querySelector("#sheet > .st-now");
      const line = now ? [...document.querySelectorAll("#sheet > .pr, #sheet > .crow")].indexOf(now) : -1;
      const key = line + ":" + on;
      if (on && window.__chords[window.__chords.length - 1]?.key !== key) window.__chords.push({ key, line, on });
    };
    const loop = () => { note(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  await page.click("#play");
  await page.waitForFunction(() => document.body.classList.contains("playing") && !document.querySelector("#st-open, .countin"), null, { timeout: 12000 });
  await page.waitForFunction(() => window.__callout, null, { timeout: 40000 });
  const afterCallout = await page.evaluate(() => window.__chords.length);
  await page.waitForFunction(n => window.__chords.length >= n + 2, afterCallout, { timeout: 20000 });
  const seen = await page.evaluate(() => window.__chords);
  const names = seen.map(x => x.on);
  assert.ok(names.length >= 12, `saw only ${names.join(" ")}`);
  assert.equal(await page.evaluate(() => window.__callout), true, "the 10-in-a-row callout appeared");
  assert.equal(names[0], "Em");
  assert.ok(names.includes("C") && names.includes("G") && names.includes("D"), `missing a chord in ${names.join(" ")}`);
  const skipped = [];
  for (let i = 1; i < names.length; i++) if (names[i] !== names[i - 1] && !(names[i - 1] === "D" && names[i] === "Em") && !((names[i - 1] === "Em" && names[i] === "C") || (names[i - 1] === "C" && names[i] === "G") || (names[i - 1] === "G" && names[i] === "D"))) skipped.push(names[i - 1] + ">" + names[i]);
  assert.deepEqual(skipped, [], `sweep skipped chords: ${skipped.join(", ")} (${names.join(" ")})`);
  const vanished = await page.evaluate(() => {
    const now = document.querySelector("#sheet > .st-now .tlb");
    return !now || getComputedStyle(now).visibility === "hidden";
  });
  assert.equal(vanished, false, "the current line's chord bar stayed on the page");
});

test("active chord bars stay above their lyrics on every line, including the first line of a section", { skip: skip() }, async t => {
  const settings = { ...LIB.settings, v: 6, theme: "headliner", countIn: false, plainPlay: false };
  delete settings.plainChords;
  const page = await phone(t, { ...LIB, songs: [SONG], settings }, { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, colorScheme: "dark" });
  await page.evaluate(() => { location.hash = "#/song/z"; });
  await page.waitForSelector("#play");
  await settled(page);
  await page.click("#play");
  await page.waitForFunction(() => document.body.classList.contains("playing") && document.querySelector("#sheet > .st-now .tlb"));
  const seen = new Set();
  const bad = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 22000) {
    const snap = await page.evaluate(() => {
      const line = document.querySelector("#sheet > .st-now");
      const bar = line?.querySelector(":scope > .tlb");
      const lyrics = [...(line?.querySelectorAll(".l") || [])];
      if (!line || !bar || !lyrics.length) return null;
      const br = bar.getBoundingClientRect();
      const hits = lyrics.filter(l => {
        const lr = l.getBoundingClientRect();
        return !(br.bottom <= lr.top + 0.5 || lr.bottom <= br.top || br.right <= lr.left || lr.right <= br.left);
      }).map(l => l.textContent);
      return { key: line.innerText.replace(/\s+/g, " ").slice(0, 48), afterSec: line.previousElementSibling?.classList.contains("sec"), gap: Math.min(...lyrics.map(l => l.getBoundingClientRect().top - br.bottom)), hits, h: br.height };
    });
    if (snap && !seen.has(snap.key)) {
      seen.add(snap.key);
      if (snap.hits.length || snap.gap < 4 || snap.h < 8) bad.push(snap);
    }
    if (seen.size >= 6) break;
    await page.waitForTimeout(50);
  }
  assert.ok(seen.size >= 4, `only saw ${seen.size} active lines`);
  assert.deepEqual(bad, [], "an active chord bar overlapped or sat on its lyrics");
});

test("the 10-in-a-row callout does not hide the active chord bar", { skip: skip() }, async t => {
  const settings = { ...LIB.settings, v: 6, theme: "headliner", countIn: false, plainPlay: false };
  delete settings.plainChords;
  const page = await phone(t, { ...LIB, songs: [SONG], settings }, { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, colorScheme: "dark" });
  await page.evaluate(() => { location.hash = "#/song/z"; });
  await page.waitForSelector("#play");
  await settled(page);
  await page.addStyleTag({ content: ":root { --safe-t: 59px; --safe-b: 34px; }" });
  await page.click("#play");
  await page.waitForFunction(() => document.body.classList.contains("playing") && !document.querySelector("#st-open, .countin"), null, { timeout: 12000 });
  await page.waitForSelector(".co", { timeout: 40000 });
  const got = await page.evaluate(() => {
    const bar = document.querySelector("#sheet > .st-now .tlb");
    const co = document.querySelector(".co");
    const br = bar?.getBoundingClientRect();
    const cr = co?.getBoundingClientRect();
    const s = bar ? getComputedStyle(bar) : null;
    const covers = !!(br && cr && !(br.bottom <= cr.top || cr.bottom <= br.top || br.right <= cr.left || cr.right <= br.left));
    return {
      opacity: s ? parseFloat(s.opacity) : 0,
      vis: s?.visibility,
      w: br?.width || 0,
      h: br?.height || 0,
      covers
    };
  });
  assert.ok(got.opacity > 0, `active bar opacity ${got.opacity}`);
  assert.equal(got.vis, "visible");
  assert.ok(got.w > 0 && got.h > 0, `active bar rect ${got.w}x${got.h}`);
  assert.equal(got.covers, false, "the streak callout covered the active chord bar");
});
