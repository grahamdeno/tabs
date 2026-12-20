// Chromatic idle: "Listening" is a status word, not a 96px note letter, and it
// stays inside the phone with "Play a note" under it, never on top of it.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, skip, FAKE_MIC } from "./harness.mjs";

useBrowser();

const boxes = () => {
  const n = document.getElementById("tn-n");
  const say = document.getElementById("tn-say");
  const nr = n.getBoundingClientRect();
  const sr = say.getBoundingClientRect();
  const overlap = !(nr.right <= sr.left || sr.right <= nr.left || nr.bottom <= sr.top || sr.bottom <= nr.top);
  return {
    note: n.textContent, say: say.textContent,
    font: parseFloat(getComputedStyle(n).fontSize),
    live: document.querySelector(".tn-note").classList.contains("live"),
    noteBox: { l: nr.left, r: nr.right, t: nr.top, b: nr.bottom, w: nr.width },
    sayBox: { l: sr.left, r: sr.right, t: sr.top, b: sr.bottom },
    vw: innerWidth,
    overflowX: document.documentElement.scrollWidth > innerWidth + 1,
    overlap
  };
};

async function openTuner(page, mode) {
  await page.evaluate(async m => {
    const lib = JSON.parse(localStorage.getItem("tabs-v1"));
    lib.settings.tunerMode = m;
    localStorage.setItem("tabs-v1", JSON.stringify(lib));
    const app = await import("/app.js");
    app.openTuner("standard");
  }, mode);
  await page.waitForSelector("#tn-n");
  await page.waitForFunction(() => document.getElementById("tn-say")?.textContent);
}

for (const theme of ["dark", "light"]) {
  for (const size of [{ width: 393, height: 852 }, { width: 375, height: 667 }]) {
    test(`Chromatic idle Listening fits the phone and does not overlap Play a note (${theme}, ${size.width}x${size.height})`, { skip: skip() }, async t => {
      const page = await phone(t, { ...LIB, settings: { ...LIB.settings, theme, tunerMode: "chromatic", micExplained: true, tipsSeen: { ...LIB.settings.tipsSeen, tuner: true } } }, { ...size, prepare: p => p.addInitScript(FAKE_MIC) });
      await openTuner(page, "chromatic");
      await page.waitForFunction(() => document.getElementById("tn-n")?.textContent === "Listening" && document.getElementById("tn-say")?.textContent === "Play a note");
      const idle = await page.evaluate(boxes);
      assert.equal(idle.note, "Listening");
      assert.equal(idle.say, "Play a note");
      assert.ok(idle.font < 96, `idle Listening is ${idle.font}px, not the note-letter size`);
      assert.ok(idle.noteBox.l >= 0 && idle.noteBox.r <= idle.vw, `Listening sits inside the viewport (${idle.noteBox.l}..${idle.noteBox.r} of ${idle.vw})`);
      assert.ok(idle.sayBox.l >= 0 && idle.sayBox.r <= idle.vw, `Play a note sits inside the viewport`);
      assert.equal(idle.overflowX, false, "no horizontal overflow");
      assert.equal(idle.overlap, false, "Listening does not overlap Play a note");
      assert.ok(idle.sayBox.t >= idle.noteBox.b - 1, "Play a note sits under Listening");

      await page.evaluate(() => { window.__hz = 277.18; }); /* C#4 */
      await page.waitForFunction(() => document.querySelector(".tn-note")?.classList.contains("live") && /C/.test(document.getElementById("tn-n").textContent));
      const live = await page.evaluate(boxes);
      assert.ok(live.live, "a heard note is live");
      assert.ok(live.font >= 96, `the heard note stays the big letter (${live.font}px)`);
      assert.ok(live.noteBox.l >= 0 && live.noteBox.r <= live.vw, "the heard note sits inside the viewport");
      assert.equal(live.overflowX, false, "no horizontal overflow while a note is heard");
      assert.equal(live.overlap, false, "the heard note does not overlap the advice");
    });
  }
}

for (const theme of ["dark", "light"]) {
  test(`Guitar idle Listening fits the phone and does not overlap the string cue (${theme})`, { skip: skip() }, async t => {
    const page = await phone(t, { ...LIB, settings: { ...LIB.settings, theme, tunerMode: "acoustic", micExplained: true, tipsSeen: { ...LIB.settings.tipsSeen, tuner: true } } }, { width: 393, height: 852, prepare: p => p.addInitScript(FAKE_MIC) });
    await openTuner(page, "acoustic");
    await page.waitForFunction(() => document.getElementById("tn-n")?.textContent === "Listening");
    const idle = await page.evaluate(boxes);
    assert.equal(idle.note, "Listening");
    assert.match(idle.say, /Play the E string|Play a string/);
    assert.ok(idle.noteBox.l >= 0 && idle.noteBox.r <= idle.vw, `Listening sits inside the viewport (${idle.noteBox.l}..${idle.noteBox.r} of ${idle.vw})`);
    assert.equal(idle.overflowX, false, "no horizontal overflow");
    assert.equal(idle.overlap, false, "Listening does not overlap the string cue");

    await page.evaluate(() => { window.__hz = 82.41; });
    await page.waitForFunction(() => document.getElementById("tn-n")?.textContent === "E");
    const live = await page.evaluate(boxes);
    assert.ok(live.font >= 96, "the heard string letter stays big");
    assert.ok(live.noteBox.l >= 0 && live.noteBox.r <= idle.vw, "the heard letter sits inside the viewport");
    assert.equal(live.overlap, false, "the heard letter does not overlap the advice");
  });
}
