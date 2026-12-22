// 5.22.4: a gig over an album cover in Light, and the line you're on after the sheet changes height.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, settled, skip } from "./harness.mjs";
useBrowser();

const GRAY = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNgYGAAAAAEAAHI6uv5AAAAAElFTkSuQmCC", "base64");
const BODY = "[Verse]\nC        G\nWhen the evening lamps were lit along the water\nFmaj7          Am      G\nIt seemed the perfect time to walk along the harbour\n\n[Chorus]\nAm      F\nYour voice is a lantern in the window\nC          G\nYour hands are a map I know\nAm          F\nAnd you laugh while the ferry pulls away from the landing\nC        G\nUntil the lights are low";
const rr = (theme, more = {}) => { const s = { ...LIB.settings, v: 6, theme, ...more }; delete s.plainChords; return s; };

test("Light, a gig over an album cover: dark glass bars, a white song name, and the chord card in the Dark look", { skip: skip() }, async t => {
  const song = { id: "l", title: "Lantern", artist: "Harbour Band", key: "C", format: "chords", duration: 40, bpm: 90, body: BODY,
    listen: { url: "https://music.apple.com/us/album/x/1?i=2", art: "https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg" } };
  const page = await phone(t, { ...LIB, songs: [song], settings: rr("light", { plainPlay: false, countIn: false }) });
  await page.route("https://is1-ssl.mzstatic.com/**", r => r.fulfill({ status: 200, contentType: "image/png", body: GRAY }));
  await page.evaluate(() => { location.hash = "#/song/l"; }); await page.reload(); await page.waitForSelector("#play");
  await page.waitForSelector("body.covered #gg-cover.in"); await settled(page);
  await page.click("#play"); await page.waitForSelector("body.gigging #play");
  const look = await page.evaluate(() => ({
    bar: getComputedStyle(document.querySelector("#sheet .tls")).backgroundColor,
    head: getComputedStyle(document.querySelector(".gg-head b")).color,
    card: getComputedStyle(document.getElementById("gg-shape")).backgroundColor
  }));
  assert.equal(look.bar, "rgba(26, 25, 24, 0.78)", "the bars are the Dark glass");
  assert.equal(look.head, "rgb(255, 255, 255)", "the song name is white");
  assert.equal(look.card, "rgb(31, 29, 27)", "the chord card is the Dark card");
});

test("the line you're on follows the sheet when its height changes after it was drawn", { skip: skip() }, async t => {
  const song = { id: "m", title: "Lantern", artist: "Harbour Band", key: "C", format: "chords", duration: 60, bpm: 90, body: BODY + "\n\n" + BODY.replace("[Verse]", "[Verse 2]").replace("[Chorus]", "[Chorus 2]") };
  const page = await phone(t, { ...LIB, songs: [song], settings: rr("dark", { countIn: false }) });
  await page.evaluate(() => { location.hash = "#/song/m"; }); await page.waitForSelector("#play"); await settled(page);
  await page.click("#play");
  await page.waitForFunction(() => scrollY > 150, null, { timeout: 20000 });
  /* the sheet gets shorter after it was drawn, the way a gig's layout or a late font can change it */
  await page.addStyleTag({ content: "#sheet > .ly, #sheet > .pr, #sheet > .sec { margin: 0 !important; padding-top: 0 !important; padding-bottom: 0 !important; font-size: 11px !important; line-height: 1 !important; } #sheet .tlb { height: 14px !important; min-height: 0 !important; }" });
  await page.waitForTimeout(400); /* real timer: let the page settle */
  const r = await page.evaluate(() => {
    const line = innerHeight * 0.4, lines = [...document.querySelectorAll("#sheet > .ly, #sheet > .pr")];
    let want = lines[0];
    for (const el of lines) if (el.getBoundingClientRect().top <= line) want = el;
    const cur = document.querySelector("#sheet > .cur:not(.cur2)");
    return { same: cur === want, cur: cur?.textContent.slice(0, 30), want: want?.textContent.slice(0, 30) };
  });
  assert.ok(r.same, `the line you're on (${r.cur}) is the one at the reading line (${r.want})`);
});
