// 5.22.5: with a recording, the lit chord stays on the line at the reading line when the page and the chord clock disagree.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, settled, skip } from "./harness.mjs";
useBrowser();

const WORDS = ["I walked along the harbour in the grey of the morning", "When the boats came in and the gulls were calling", "It seemed the perfect time to leave the town behind me", "With the lamps still burning in the upstairs windows", "Your voice is a lantern in the window", "Your hands are a map I know by heart", "And you laugh while the ferry pulls away from the landing", "Until the lights are low"];
const CH = [["Am", "F"], ["C", "G"], ["Fmaj7", "Am"], ["G", "C"], ["Am", "F"], ["C", "G"], ["Am", "F"], ["C", "G"]];
const BODY = "[Verse]\n" + WORDS.map((w, i) => `${CH[i][0].padEnd(24)}${CH[i][1]}\n${w}`).join("\n");
const FAKE = `
  let t0 = 0, at = 0, on = false;
  window.mkMusic = { isAuthorized: true, storefrontId: "us", playbackRate: 1,
    get isPlaying() { return on; }, get currentPlaybackTime() { return on ? at + (performance.now() - t0) / 1000 : at; },
    setQueue: async () => {}, play: async () => { t0 = performance.now(); on = true; }, pause: () => { if (on) at += (performance.now() - t0) / 1000; on = false; },
    stop: () => { on = false; }, seekToTime: async s => { at = s; t0 = performance.now(); },
    addEventListener() {}, removeEventListener() {}, api: { music: async () => ({ data: { data: [] } }) } };
  window.MusicKit = { configure: async () => {}, getInstance: () => window.mkMusic, PlaybackStates: {} };
  document.dispatchEvent(new Event("musickitloaded"));`;

test("with a recording, the lit chord's line is the line at the reading line even when your sync point moves the page ahead of the lyric times", { skip: skip() }, async t => {
  const settings = { ...LIB.settings, v: 6, theme: "dark", plainPlay: false, countIn: false, appleMusic: true, appleMusicToken: "https://tabs-musickit.example.workers.dev/token" };
  delete settings.plainChords;
  /* each line timed 4 s apart from 1 s; a sync point says the page should already be half way down at 9 s, far ahead of the lyric times */
  const song = { id: "rec", title: "Lantern", artist: "Harbour Band", key: "Am", format: "chords", duration: 40, bpm: 90, body: BODY,
    listen: { url: "https://music.apple.com/us/album/x/123?i=456", length: 40 }, syncs: [[0.5, 9]] };
  const page = await phone(t, { ...LIB, songs: [song], settings });
  await page.route("https://*.workers.dev/**", r => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ token: "t.t.t", expires: 0 }) }));
  await page.route("https://js-cdn.music.apple.com/**", r => r.fulfill({ status: 200, contentType: "text/javascript", body: FAKE }));
  /* the lyric times, as LRCLIB gives them: each line 4 s after the one before, from 1 s */
  const lrc = WORDS.map((w, k) => `[00:${String(1 + k * 4).padStart(2, "0")}.00] ${w}`).join("\n");
  await page.route(/lrclib\.net/, r => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ id: 1, duration: 40, syncedLyrics: lrc }) }));
  await page.evaluate(() => { location.hash = "#/song/rec"; }); await page.waitForSelector("#play"); await settled(page);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("tabs-v1")).songs.find(x => x.id === "rec").timed?.at?.length >= 4, null, { timeout: 10000 });
  await page.click("#play");
  await page.waitForFunction(() => window.mkMusic.currentPlaybackTime > 8 && document.querySelector("#sheet .st-now"), null, { timeout: 20000 });
  await page.waitForTimeout(800); /* real timer: let the page catch up with the recording */
  const r = await page.evaluate(() => {
    const read = innerHeight * 0.4, rows = [...document.querySelectorAll("#sheet > .pr, #sheet > .ly")];
    let at = rows[0]; for (const el of rows) if (el.getBoundingClientRect().top <= read) at = el;
    const lit = document.querySelector("#sheet .tls.on")?.closest(".pr, .ly");
    const w = el => (el?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 30);
    return { same: lit === at, lit: w(lit), at: w(at) };
  });
  assert.ok(r.same, `the lit chord is on "${r.lit}", the line at the reading line is "${r.at}"`);
});
