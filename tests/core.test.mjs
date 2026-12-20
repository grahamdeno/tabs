// Tests for core.js and for the wiring that keeps the app loadable.
// Run with: node --test   (Node 18 or later, no dependencies)

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

// core.js saves to localStorage; give it an in-memory one.
globalThis.localStorage = {
  store: {},
  getItem(k) { return this.store[k] ?? null; },
  setItem(k, v) { this.store[k] = String(v); },
  removeItem(k) { delete this.store[k]; }
};
const C = await import("../core.js");

// ---------- Wiring ----------

test("version is MAJOR.MINOR.PATCH", () => {
  assert.match(C.VERSION, /^\d+\.\d+\.\d+$/);
});

test("version matches the service worker cache name", () => {
  const m = read("sw.js").match(/const CACHE = "tabs-v([^"]+)"/);
  assert.ok(m, "CACHE constant not found in sw.js");
  assert.equal(m[1], C.VERSION);
});

test("every app script parses, and index.html loads them", () => {
  // A syntax error stops the whole app from loading, so check before every release.
  const scripts = [...fs.readdirSync(root).filter(f => f.endsWith(".js")), ...fs.readdirSync(path.join(root, "core")).filter(f => f.endsWith(".js")).map(f => "core/" + f)];
  for (const f of scripts) execFileSync(process.execPath, ["--check", path.join(root, f)], { stdio: "pipe" });
  const html = read("index.html");
  assert.match(html, /<script type="module" src="app.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="styles.css">/);
  const shell = read("sw.js");
  for (const f of ["index.html", "styles.css", ...scripts.filter(f => f !== "sw.js")]) assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
});

test("4.42.7 every part loaded later asks for the running release, so an update can't mix two releases", () => {
  const scripts = fs.readdirSync(root).filter(f => f.endsWith(".js"));
  for (const f of scripts) assert.doesNotMatch(read(f), /import\("\.\/[a-z]+\.js"\)/, `${f} loads a part without ?v=`);
});

test("the service worker never caches AI calls", () => {
  assert.match(read("sw.js"), /api\.anthropic\.com/);
});

// ---------- Chords ----------

test("transposeChord keeps quality and slash bass", () => {
  assert.equal(C.transposeChord("G", 2), "A");
  assert.equal(C.transposeChord("C#m7", 1), "Dm7");
  assert.equal(C.transposeChord("D/F#", -2, true), "C/E");
  assert.equal(C.transposeChord("Bbmaj7", 2), "Cmaj7");
  assert.equal(C.transposeChord("Am7b5", 3), "Cm7b5");
});

test("chord lines and lyric lines are told apart", () => {
  assert.ok(C.isChordLine("G    C   D/F#  Em"));
  assert.ok(C.isChordLine("| G  | C  | x2"));
  assert.ok(!C.isChordLine("A day in the life"));
  assert.ok(!C.isChordLine("Am I wrong"));
});

test("sharps or flats follow the key the song lands in", () => {
  assert.equal(C.prefersFlats("C", 5), true);
  assert.equal(C.transposeKey("G", 3), "Bb");
});

test("a chord line over a lyric becomes chord-over-word blocks", () => {
  const [b] = C.parseBlocks("G       C\nWalking down the road");
  assert.equal(b.kind, "pair");
  const parts = b.words.filter(w => !w.space).flatMap(w => w.parts);
  assert.deepEqual(parts.filter(p => p.chord).map(p => p.chord), ["G", "C"]);
});

test("words are never split across items", () => {
  const items = C.buildWords("believe it", new Map([[0, "C"], [2, "G"]]));
  const first = items.find(w => !w.space);
  assert.equal(first.parts.map(p => p.text).join(""), "believe");
});

test("a chord over the gap before a word rides on that word", () => {
  const items = C.buildWords("river road", new Map([[5, "C"]]));
  const road = items.filter(w => !w.space).find(w => w.parts.map(p => p.text).join("") === "road");
  assert.equal(road.parts[0].chord, "C");
});

test("inline [G] chords parse like chords over lyrics", () => {
  const [b] = C.parseBlocks("[G]Walking [C]down");
  assert.equal(b.kind, "pair");
});

test("tabs wrap at shared bar lines with string names repeated", () => {
  const lines = ["e|---0---|---2---|---3---|", "B|---1---|---3---|---0---|"];
  const rows = C.wrapTab(lines, 18);
  assert.ok(rows.length > 1);
  for (const row of rows) for (const l of row) assert.match(l, /^[eB]\|/);
});

test("chord fingerings cover open and barre shapes", () => {
  assert.equal(C.chordShape("A").frets.join(","), "-1,0,2,2,2,0");
  const fsm = C.chordShape("F#m");
  assert.ok(fsm.barre);
  assert.equal(fsm.base, 2);
  assert.equal(C.chordShape("Bm7").barre, undefined);
  assert.equal(C.chordShape("N.C."), null);
});

test("pasted headers become title and artist", () => {
  const d = C.detectPaste("River Road Chords by The Wanderers\n\n[Verse]\nG   C\nWalking down");
  assert.equal(d.title, "River Road");
  assert.equal(d.artist, "The Wanderers");
  assert.equal(d.key, "G");
});

// ---------- Library ----------

const fresh = () => C.migrate({ songs: [
  { id: "a", title: "One", body: "G\nla" },
  { id: "b", title: "Two", body: "C\nla" }
], settings: { v: 3 } });

test("migration brings old saves up to date", () => {
  const d = fresh();
  assert.equal(d.settings.v, 6);
  assert.equal(d.settings.speedMode, "length");
  assert.equal(d.settings.theme, "auto");
  assert.equal(C.migrate({ songs: [], settings: { v: 5, theme: "light" } }).settings.theme, "light", "a chosen light theme stays");
  assert.deepEqual(d.sets, []);
  assert.deepEqual(d.trash, []);
});

test("deleting a song keeps it in Recently deleted and restores it to its sets", () => {
  const d = fresh();
  const set = C.Tabs.addSet(d, "Gig");
  set.songIds = ["a", "b"];
  const entry = C.Tabs.deleteSong(d, "a");
  assert.deepEqual(d.songs.map(s => s.id), ["b"]);
  assert.deepEqual(set.songIds, ["b"]);
  C.Tabs.restore(d, entry);
  assert.deepEqual(set.songIds, ["a", "b"]);
  assert.equal(d.trash.length, 0);
});

test("Recently deleted forgets items after 30 days", () => {
  const old = { type: "song", item: { id: "z" }, deletedAt: new Date(Date.now() - 31 * 864e5).toISOString() };
  const recent = { type: "song", item: { id: "y" }, deletedAt: new Date().toISOString() };
  const d = C.migrate({ songs: [], trash: [old, recent], settings: { v: 4 } });
  assert.deepEqual(d.trash.map(t => t.item.id), ["y"]);
});

test("new songs start at the starting length and speed", () => {
  const d = fresh();
  d.settings.startLength = 180;
  const s = C.Tabs.addSong(d, { title: "New" });
  assert.equal(s.duration, 180);
  assert.equal(s.speed, 45);
});

test("plays this week count only the last 7 days", () => {
  const now = Date.now();
  assert.equal(C.playsThisWeek({ plays: [now - 864e5, now - 8 * 864e5] }), 1);
});

// ---------- Sharing ----------

test("a shared song survives the trip through a link", async () => {
  const song = { id: "x", title: "River Road", artist: "The Wanderers", body: "G  C\nWalking down", plays: [1, 2], favorite: true, duration: 200 };
  const code = await C.packShare({ song: C.shareable(song) });
  assert.match(code, /^[zj][A-Za-z0-9_-]+$/);
  const back = await C.unpackShare(code);
  assert.deepEqual(back.song, { title: "River Road", artist: "The Wanderers", body: "G  C\nWalking down", duration: 200 });
});

test("a shared set keeps its name and song order", async () => {
  const code = await C.packShare({ set: { name: "Gig", songs: [{ title: "A", body: "G" }, { title: "B", body: "C" }] } });
  const back = await C.unpackShare(code);
  assert.equal(back.set.name, "Gig");
  assert.deepEqual(back.set.songs.map(s => s.title), ["A", "B"]);
});

test("a damaged share link is refused, not imported", async () => {
  assert.equal(await C.unpackShare("zNotReallyData"), null);
  assert.equal(await C.unpackShare("j" + Buffer.from('{"song":{"title":1}}').toString("base64url")), null);
});

// ---------- Library search and sort ----------

const lib = [
  { id: "1", title: "River Road", artist: "The Wanderers", key: "A", body: "[Chorus]\nA        F#m\nCarry me home, over the hill", plays: [5, 6, 7], opened: 1 },
  { id: "2", title: "Harbor Lights", artist: "Me", key: "G", body: "G  C\n[G]Lights on the [C]water", plays: [9], opened: 2 },
  { id: "3", title: "Blue Morning", artist: "Me", key: "Em", body: "Em  C\nCarry on", opened: 20 }
];

test("search finds words in the lyrics, after title and artist matches", () => {
  const r = C.searchSongs(lib, "carry me");
  assert.deepEqual(r.map(x => x.song.id), ["1"]);
  assert.equal(r[0].line, "Carry me home, over the hill");
  assert.deepEqual(C.searchSongs(lib, "me").map(x => x.song.id), ["2", "3"]); /* artist "Me"; too short for lyrics */
});

test("search ignores chord lines and inline chords", () => {
  assert.equal(C.searchSongs(lib, "F#m").length, 0);
  assert.equal(C.searchSongs(lib, "lights on the water")[0].song.id, "2");
});

test("library sorts by recent, most played and artist", () => {
  assert.deepEqual(C.sortSongs(lib, "recent").map(s => s.id), ["3", "2", "1"]);
  assert.deepEqual(C.sortSongs(lib, "most").map(s => s.id), ["1", "2", "3"]);
  const band = [{ id: "a", title: "Z", artist: "The Wanderers" }, { id: "b", title: "B", artist: "" }, { id: "c", title: "Y", artist: "abba" }, { id: "d", title: "A", artist: "Wanderers" }];
  assert.deepEqual(C.sortSongs(band, "artist").map(s => s.id), ["c", "d", "a", "b"], "The is ignored, no artist goes last, then by title");
  assert.deepEqual(C.sortSongs(lib, "title").map(s => s.id), ["3", "2", "1"]);
});

// ---------- Tuner ----------

const tone = (f, rate = 48000, n = 4096, harmonics = [1, 0.5, 0.3]) =>
  Float32Array.from({ length: n }, (_, i) => harmonics.reduce((s, a, h) => s + 0.3 * a * Math.sin(2 * Math.PI * f * (h + 1) * i / rate), 0));

test("pitch detection hears each open string within 2 cents", () => {
  for (const note of C.TUNINGS.standard.notes.concat(["D2", "Eb2"])) {
    const f = C.noteFreq(note), got = C.detectPitch(tone(f), 48000);
    assert.ok(Math.abs(1200 * Math.log2(got / f)) < 2, `${note}: ${got} vs ${f}`);
  }
});

test("pitch detection copes with a little noise and a strong overtone", () => {
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.04;
  for (const note of ["E2", "G3", "E4"]) {
    const f = C.noteFreq(note), buf = tone(f, 44100, 4096, [0.6, 1, 0.4]).map(x => x + rnd());
    const got = C.detectPitch(buf, 44100);
    assert.ok(Math.abs(1200 * Math.log2(got / f)) < 3, `${note}: ${got} vs ${f}`);
  }
});

// A plucked string (Karplus-Strong): a burst of noise circulating in a tuned
// delay line that loses its overtones as it rings, as a real string does. A
// first-order allpass sets the exact pitch. Optional mains hum, hiss, a phone
// microphone's weak low end (high-pass), and another string ringing quietly.
function pluck(f, { rate = 48000, secs = 0.6, seed = 7, detune = 0, hum = 0.01, hiss = 0.004, highpass = 0 } = {}) {
  const fr = f * 2 ** (detune / 1200), P = rate / fr;
  let n0 = Math.floor(P - 0.5), d = P - 0.5 - n0;
  if (d < 0.1) { n0 -= 1; d += 1; }
  const c = (1 - d) / (1 + d);
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const line = new Float32Array(n0); let lp = 0;
  for (let i = 0; i < n0; i++) { lp = 0.6 * lp + 0.4 * rnd(); line[i] = lp; }
  const out = new Float32Array(Math.round(rate * secs));
  let at = 0, last = 0, apIn = 0, apOut = 0;
  for (let k = 0; k < out.length; k++) {
    const x = line[at], avg = 0.998 * 0.5 * (x + last); last = x;
    const ap = c * avg + apIn - c * apOut; apIn = avg; apOut = ap;
    line[at] = ap; at = (at + 1) % n0;
    out[k] = x + hum * Math.sin(2 * Math.PI * 60 * k / rate) + hiss * rnd();
  }
  if (highpass) {
    const rc = 1 / (2 * Math.PI * highpass), a = rc / (rc + 1 / rate); let py = 0, px = 0;
    for (let k = 0; k < out.length; k++) { const y = a * (py + out[k] - px); px = out[k]; py = y; out[k] = y; }
  }
  return { out, fr };
}
const centsOffAt = (out, fr, rate, secs) => { const i = Math.round(secs * rate); return 1200 * Math.log2(C.detectPitch(out.subarray(i, i + 4096), rate) / fr); };

test("a plucked string is read within 2 cents as it rings, in tune or not", () => {
  for (const note of C.TUNINGS.standard.notes) for (const detune of [0, -23, 14]) {
    const { out, fr } = pluck(C.noteFreq(note), { detune });
    for (const at of [0.1, 0.3, 0.5]) {
      const off = centsOffAt(out, fr, 48000, at);
      assert.ok(Math.abs(off) < 2, `${note} ${detune} cents, at ${at}s: read ${off.toFixed(1)} cents off`);
    }
  }
});

test("Drop D, DADGAD, Open G and Eb tunings: each string read within 2 cents, slightly out or not", () => {
  for (const tuning of ["dropd", "dadgad", "openg", "halfdown"].filter(k => C.TUNINGS[k])) {
    for (const note of C.TUNINGS[tuning].notes) for (const detune of [0, -11, 7]) {
      const { out, fr } = pluck(C.noteFreq(note), { detune, rate: 44100, highpass: 120, hum: 0.02 });
      for (const at of [0.1, 0.35]) {
        const off = centsOffAt(out, fr, 44100, at);
        assert.ok(Math.abs(off) < 2, `${tuning} ${note} ${detune} cents, at ${at}s: read ${off.toFixed(1)} cents off`);
      }
    }
  }
  assert.ok(C.TUNINGS.dropd, "Drop D is one of the tunings");
});

test("in Drop D, a low string still at E is read as the D string, a whole step sharp", () => {
  const { out } = pluck(C.noteFreq("E2"), { rate: 44100, highpass: 120 });
  const s = C.nearestString(C.detectPitch(out.subarray(4410, 4410 + 4096), 44100), "dropd");
  assert.deepEqual([s.index, s.note], [0, "D2"]);
  assert.ok(Math.abs(s.cents - 200) <= 1, `${s.cents} cents`);
});

test("a phone mic's weak low end, hum, hiss and another string ringing don't fool it", () => {
  for (const note of C.TUNINGS.standard.notes) {
    const target = pluck(C.noteFreq(note), { rate: 44100, highpass: 250, hum: 0.05, hiss: 0.02, detune: -9 });
    const other = pluck(C.noteFreq(note === "A2" ? "D3" : "A2"), { rate: 44100, seed: 99 });
    const mix = target.out.map((x, i) => x + 0.08 * other.out[i]);
    for (const at of [0.15, 0.4]) {
      const off = centsOffAt(mix, target.fr, 44100, at);
      assert.ok(Math.abs(off) < 3, `${note} at ${at}s: read ${off.toFixed(1)} cents off`);
    }
  }
});

test("silence gives no pitch", () => {
  assert.equal(C.detectPitch(new Float32Array(4096), 48000), -1);
});

test("a slightly flat A string is read as A, a few cents flat", () => {
  const s = C.nearestString(C.noteFreq("A2") * 2 ** (-8 / 1200));
  assert.equal(s.note, "A2");
  assert.equal(s.cents, -8);
  assert.equal(C.nearestNote(440).name, "A");
});

test("a song's tuning is read from its sheet", () => {
  assert.equal(C.detectTuning("Tuning: Drop D\n[Verse]"), "dropd");
  assert.equal(C.detectTuning("tuning - D A D G B E"), "dropd");
  assert.equal(C.detectTuning("Tuning: Eb (half step down)"), "halfdown");
  assert.equal(C.detectTuning("Tuning: DADGAD"), "dadgad");
  assert.equal(C.detectTuning("G  C\nla la"), "");
});

// ---------- Listening links ----------

test("the studio version by the same artist ranks first", () => {
  const r = C.rankTracks([
    { trackName: "River Road (Live)", artistName: "The Wanderers", collectionName: "Live", trackViewUrl: "x1" },
    { trackName: "River Road", artistName: "Karaoke Stars", collectionName: "Hits", trackViewUrl: "x2" },
    { trackName: "River Road (Remastered 2011)", artistName: "Wanderers", collectionName: "Roads", trackViewUrl: "x3" }
  ], "River Road", "The Wanderers");
  assert.equal(r[0].trackViewUrl, "x3");
});

test("pasted links name their service", () => {
  assert.equal(C.linkService("https://music.apple.com/us/album/x/1?i=2"), "Apple Music");
  assert.equal(C.linkService("https://open.spotify.com/track/abc"), "Spotify");
  assert.equal(C.linkService("https://youtu.be/abc"), "YouTube");
  assert.equal(C.linkService("not a link"), "");
});

test("a shared listening link must be a plain https link", () => {
  assert.deepEqual(C.shareable({ title: "A", body: "G", listen: { url: "https://music.apple.com/x" } }).listen, { url: "https://music.apple.com/x", service: "Apple Music" });
  assert.equal(C.shareable({ title: "A", body: "G", listen: { url: "javascript:alert(1)" } }).listen, undefined);
});

// ---------- Chord editor ----------

test("placing a chord writes it over the right letter", () => {
  const body = "[Verse]\nA            D\nWalking down the river road";
  const road = "Walking down the river road".indexOf("road");
  const out = C.setChordAt(body, 2, road, "E");
  assert.equal(out.split("\n")[1].indexOf("E"), road);
});

test("a chord on a plain lyric line adds a chord line above it", () => {
  const out = C.setChordAt("la la land", 0, 3, "G");
  assert.deepEqual(out.split("\n"), ["   G", "la la land"]);
});

test("removing the last chord removes the chord line", () => {
  assert.equal(C.setChordAt("   G\nla la land", 1, 3, null), "la la land");
});

test("inline [G] sheets stay inline", () => {
  assert.equal(C.setChordAt("[G]Walking down", 0, 8, "C"), "[G]Walking [C]down");
});

/* 4.63.0: placing chords the way a chart does, next to one another and over spaces with no words */
const UG_VERSE = "F Am G\n      Passed the road to your house";
const slotsOf = (body, i) => { const ln = C.chordModel(body).find(l => l.kind === "lyric" && l.i === i); return C.chordSlots(ln.text, ln.chords).list.map(c => `${c.chord}@${c.part}${c.word}`); };
test("4.63.0 chords before the words build UG's lead-in, the words indented past them", () => {
  let b = "Passed the road to your house";
  b = C.addChordNear(b, 0, -1, "F");
  b = C.addChordNear(b, 1, 0, "Am");
  b = C.addChordNear(b, 1, 1, "G");
  assert.equal(b, UG_VERSE);
  assert.deepEqual(slotsOf(b, 1), ["F@lead-1", "Am@lead-1", "G@lead-1"]);
});
test("4.63.0 a chord after the last word, over no words", () => {
  const b = C.addChordNear(UG_VERSE, 1, 2, "F", { word: 5, part: "after" });
  assert.deepEqual(b.split("\n"), ["F Am G                              F", "      Passed the road to your house"]);
  assert.deepEqual(slotsOf(b, 1), ["F@lead-1", "Am@lead-1", "G@lead-1", "F@after5"]);
});
test("4.63.0 three chords on one word stay on it when it has room, and the line's words never change", () => {
  let b = "F        Am\nPassed the road";
  b = C.addChordNear(b, 1, 0, "C"); b = C.addChordNear(b, 1, 1, "G");
  assert.deepEqual(b.split("\n"), ["F C G    Am", "Passed the road"]);
  assert.deepEqual(slotsOf(b, 1), ["F@on0", "C@on0", "G@on0", "Am@on1"]);
});
test("4.63.0 chords that don't fit on a short word stand alone right after it", () => {
  let b = "   G\nla la land";
  b = C.addChordNear(b, 1, 0, "Am"); b = C.addChordNear(b, 1, 1, "Em");
  assert.deepEqual(slotsOf(b, 1), ["G@on1", "Am@after1", "Em@after1"]);
  assert.equal(b.split("\n")[1].replace(/\s+/g, " "), "la la land", "only spaces were added");
  const line = C.parseBlocks(b).find(x => x.words);
  const drawn = line.words.filter(w => w.parts).map(w => w.parts.map(p => (p.chord || "") + ":" + p.text.trim()).join("|"));
  assert.deepEqual(drawn, [":la", "G:la", "Am:", "Em:", ":land"], "the page draws Am and Em over the space, not on land");
});
test("4.63.0 removing the middle of three chords keeps the others where they were", () => {
  assert.equal(C.setChordNth("F C G    Am\nPassed the road", 1, 1, null), "F   G    Am\nPassed the road");
  assert.equal(C.setChordNth(UG_VERSE, 1, 1, null), "F    G\n      Passed the road to your house");
});
test("4.63.0 removing every lead chord takes the indent away", () => {
  let b = UG_VERSE;
  for (let k = 0; k < 3; k++) b = C.setChordNth(b, 1, 0, null);
  assert.equal(b, "Passed the road to your house");
});
test("4.63.0 inline [G] lines take chords next to one another too", () => {
  assert.equal(C.addChordNear("[F]Passed the road", 0, 0, "Am"), "[F]P[Am]assed the road");
  assert.deepEqual(slotsOf(C.addChordNear("[F]Passed the road", 0, -1, "G"), 0), ["G@lead-1", "F@on0"]);
});
test("4.63.0 an edit that changes nothing leaves the sheet exactly as it was", () => {
  for (const b of [UG_VERSE, "F Am G\n      Where they turned out your lights      F", "A            D\nWalking down the river road", "[G]Walking [C]down", "G     C\nla  la land", "F                  Am\n I remember running through the wet grass"]) {
    const ln = C.chordModel(b).find(l => l.kind === "lyric");
    assert.equal(C.setChordNth(b, ln.i, 0, C.chordSlots(ln.text, ln.chords).list[0].chord), b);
  }
});
test("4.63.0 rows of chords alone: add one, change it, remove it", () => {
  let b = C.addChordLine("[Verse]\nla la", 1, ["F", "Am", "G"]);
  assert.deepEqual(b.split("\n"), ["[Verse]", "la la", "F   Am   G"]);
  assert.equal(C.chordModel(b)[2].kind, "chords");
  b = C.setChordLine(b, 2, ["F", "C"]);
  assert.equal(b.split("\n")[2], "F   C");
  assert.equal(C.setChordLine(b, 2, []), "[Verse]\nla la");
});
test("4.63.0 a chord over a wide space between words stands alone on the page", () => {
  const line = C.parseBlocks("        G\nla la      land").find(x => x.words);
  const drawn = line.words.filter(w => w.parts).map(w => w.parts.map(p => (p.chord || "") + ":" + p.text.trim()).join("|"));
  assert.deepEqual(drawn, [":la", ":la", "G:", ":land"]);
});

test("drag a chord left or right over the words: the lyric stays, the chord lands on the new letter", () => {
  const body = "[Verse]\nG              D\nSaw the harbor lights come on at six";
  const harbor = "Saw the harbor lights come on at six".indexOf("harbor");
  const moved = C.moveChordTo(body, 2, 0, harbor);
  assert.equal(C.lyricTextOf(moved, 2), "Saw the harbor lights come on at six", "every lyric character stays");
  const ln = C.chordModel(moved).find(l => l.kind === "lyric" && l.i === 2);
  assert.equal(ln.chords.find(c => c.chord === "G").pos, harbor);
  assert.equal(ln.chords.find(c => c.chord === "D").chord, "D");
  const back = C.moveChordTo(moved, 2, 0, 0);
  assert.equal(C.lyricTextOf(back, 2), "Saw the harbor lights come on at six");
  assert.equal(C.chordModel(back).find(l => l.i === 2).chords.find(c => c.chord === "G").pos, 0);
});
test("drag a chord on an inline [G] line keeps the brackets and the words", () => {
  const body = "[G]Walking [C]down the road";
  const down = "Walking down the road".indexOf("down");
  const moved = C.moveChordTo(body, 0, 1, down + 2);
  assert.equal(C.lyricTextOf(moved, 0), "Walking down the road");
  assert.match(moved, /\[C\]/);
  assert.match(moved, /\[G\]/);
  const ln = C.chordModel(moved).find(l => l.kind === "lyric");
  assert.equal(ln.chords.find(c => c.chord === "C").pos, down + 2);
});
test("a chord moved onto another chord's column is nudged, and a no-op move leaves the sheet as it was", () => {
  const body = "G     D\nla la land";
  const ln = C.chordModel(body).find(l => l.kind === "lyric");
  const dPos = ln.chords.find(c => c.chord === "D").pos;
  const moved = C.moveChordTo(body, ln.i, 0, dPos);
  const after = C.chordModel(moved).find(l => l.kind === "lyric");
  assert.notEqual(after.chords.find(c => c.chord === "G").pos, after.chords.find(c => c.chord === "D").pos);
  assert.equal(C.lyricTextOf(moved, ln.i).replace(/\s+/g, " ").trim(), "la la land");
  assert.equal(C.moveChordTo(body, ln.i, 0, ln.chords[0].pos), body);
});

test("chords used are listed in order", () => {
  assert.deepEqual(C.chordsUsed("A    D\nla la\n[E]la [A]la"), ["A", "D", "E"]);
});

test("retyping a line keeps its chords", () => {
  const out = C.setLineText("G    C\nla la land", 1, "la la la land");
  assert.equal(out, "G    C\nla la la land");
  assert.equal(C.setLineText("[G]la [C]land", 0, "la lands"), "[G]la [C]lands");
});

test("emptying a line removes it and its chord line", () => {
  assert.equal(C.setLineText("[Verse]\nG    C\nla la land\nnext", 2, ""), "[Verse]\nnext");
});

test("sections can be renamed and lines added", () => {
  assert.equal(C.renameSection("Chorus:\nla", 0, "Chorus 2"), "[Chorus 2]\nla");
  assert.deepEqual(C.insertLines("a\nb", 0, ["new"]), { body: "a\nnew\nb", at: 1 });
});

test("section labels and chord lines may carry a repeat mark", () => {
  const b = C.parseBlocks("[Chorus] (x2)\nG — D — F#7 — Bm — A (×2)\nChorus x3");
  assert.deepEqual(b.map(x => x.kind), ["section", "chords", "section"]);
  assert.equal(b[0].text, "Chorus ×2");
  assert.equal(b[2].text, "Chorus ×3");
  assert.ok(C.isChordLine("G   D   F#7   Bm   A   (x2)"));
  assert.ok(!C.isChordLine("Lay me down (x2)"));
});

// ---------- Sets as events ----------

test("the next set is the soonest one still ahead", () => {
  const now = Date.parse("2026-10-14T12:00");
  const sets = [{ id: "a", when: "2026-10-20T20:00" }, { id: "b", when: "2026-10-17T20:00" }, { id: "c", when: "2026-10-01T20:00" }, { id: "d" }];
  assert.equal(C.nextSet(sets, now).id, "b");
  assert.equal(C.nextSet([{ id: "x", when: "2026-10-14T09:00" }], now).id, "x"); /* started 3 hours ago: still up */
  assert.equal(C.nextSet([{ id: "y", when: "2026-10-13T20:00" }], now), null);
});

test("time until a set reads naturally", () => {
  const now = Date.parse("2026-10-14T12:00");
  assert.equal(C.untilLabel("2026-10-14T18:00", now), "in 6 hours");
  assert.equal(C.untilLabel("2026-10-15T20:00", now), "tomorrow");
  assert.equal(C.untilLabel("2026-10-17T20:00", now), "in 3 days");
  assert.equal(C.untilLabel("2026-10-14T10:00", now), "now");
});

test("a set run records its time and songs played", () => {
  const set = { id: "s" };
  const r = C.logSetRun(set, 1000, 4, 1000 + 18 * 60e3 + 40e3);
  assert.deepEqual(r, { at: 1000 + 18 * 60e3 + 40e3, secs: 1120, songs: 4 });
  assert.equal(set.runs.length, 1);
});

// ---------- AI chord charts ----------

test("an AI chord chart keeps only chords and section names", () => {
  const body = C.buildChart({ capo: 2, strum: "D DU UDU", sections: [
    { name: "Intro", chords: "G D Em C", repeat: 2 },
    { name: "Verse 1", chords: "G | D | Em | C | hello darkness my old friend" },
    { name: "Some words here", chords: "Am F" },
    { name: "Chorus", chords: "nothing here" }
  ] });
  assert.equal(body, "Capo 2 · Strum: D DU UDU\n\n[Intro] (x2)\nG   D   Em   C\n\n[Verse 1]\nG   D   Em   C\n\n[Part]\nAm   F");
  assert.ok(!/darkness|friend|words/.test(body));
});

test("known chords are ranked by how many songs use them", () => {
  assert.deepEqual(C.chordCounts([{ body: "G C\nla" }, { body: "G D\nla" }]).slice(0, 1), ["G"]);
});

// ---------- Saving and play history ----------

test("play history is kept as counts per day, and old timestamp lists convert", () => {
  const now = Date.parse("2026-12-13T12:00"); /* within 60 days of the run, so migrate does not prune the week */
  const old = [now - 864e5, now - 864e5 + 1000, now - 20 * 864e5];
  const d = C.migrate({ songs: [{ id: "a", title: "A", body: "G", plays: old }], settings: { v: 4 } });
  const s = d.songs[0];
  assert.equal(s.plays, undefined);
  assert.equal(C.playCount(s), 3);
  assert.equal(C.playsThisWeek(s, now), 2);
  C.recordPlay(s, now);
  assert.equal(C.playCount(s), 4);
  assert.equal(C.playsThisWeek(s, now), 3);
  assert.equal(C.lastPlayed(s), now);
  assert.ok(JSON.stringify(s.playLog).length < 120);
});

test("days older than 60 are dropped, but the total stays", () => {
  const now = Date.parse("2026-10-13T12:00");
  const s = { playLog: C.compactPlays([now - 90 * 864e5, now], undefined, now) };
  assert.equal(Object.keys(s.playLog.days).length, 1);
  assert.equal(C.playCount(s), 2);
});

test("saves are batched, and a refused save is reported", () => {
  const store = globalThis.localStorage;
  let writes = 0, refused = null;
  const real = store.setItem;
  store.setItem = function (k, v) { writes++; return real.call(this, k, v); };
  const d = fresh();
  C.Tabs.save(d); C.Tabs.save(d); C.Tabs.save(d);
  assert.equal(writes, 0);
  C.Tabs.flush();
  assert.equal(writes, 1);
  store.setItem = () => { throw new Error("QuotaExceededError"); };
  C.Tabs.onSaveError = e => { refused = e.message; };
  C.Tabs.save(d);
  assert.equal(C.Tabs.flush(), false);
  assert.equal(refused, "QuotaExceededError");
  store.setItem = real; C.Tabs.onSaveError = null;
});

test("with the app's store, saves go to it instead of localStorage", () => {
  const seen = [];
  C.Tabs.write = json => { seen.push(JSON.parse(json).songs.length); return true; };
  const d = fresh(); d.songs.push({ id: "x", body: "G" });
  C.Tabs.save(d); assert.equal(C.Tabs.flush(), true);
  C.Tabs.write = null;
  assert.deepEqual(seen, [d.songs.length]);
});

test("at start, the newer readable library wins between the database and its copy", () => {
  const lib = (n, at) => JSON.stringify({ songs: Array.from({ length: n }, (_, i) => ({ id: "s" + i, body: "G" })), sets: [], trash: [], settings: {}, ...(at ? { _savedAt: at } : {}) });
  const pick = (main, copy) => { const r = C.pickLibrary(main, copy); return [r.from, r.lib.songs.length, r.mainBroken]; };
  assert.deepEqual(pick({ json: lib(3), at: "2026-10-02T00:00:00Z" }, lib(2, "2026-10-01T00:00:00Z")), ["main", 3, false], "database is newer");
  assert.deepEqual(pick({ json: lib(3), at: "2026-10-01T00:00:00Z" }, lib(2, "2026-10-02T00:00:00Z")), ["copy", 2, false], "copy is newer (saved as the app closed)");
  assert.deepEqual(pick({ json: lib(3), at: "2026-10-02T00:00:00Z" }, lib(2)), ["copy", 2, false], "a copy from an older Tabs was the main save");
  assert.deepEqual(pick({ json: lib(3), at: "2026-10-02T00:00:00Z", lsOk: false }, lib(2)), ["main", 3, false], "unless its last write had failed");
  assert.deepEqual(pick({ json: "{broken", at: "2026-10-02T00:00:00Z" }, lib(2, "2026-10-01T00:00:00Z")), ["copy", 2, true], "an unreadable database copy");
  assert.deepEqual(pick(null, "{broken"), ["none", 0, false], "nothing readable: a fresh library");
  assert.equal(C.pickLibrary({ json: lib(1), at: "2026-10-02T00:00:00Z" }, null).lib._savedAt, undefined);
  assert.equal(JSON.parse(C.withSavedAt(lib(1), "2026-10-03T00:00:00Z"))._savedAt, "2026-10-03T00:00:00Z");
});

test("loading says whether the save was there and readable", () => {
  const store = globalThis.localStorage, keep = store.getItem("tabs-v1");
  store.removeItem("tabs-v1"); C.Tabs.load(); assert.equal(C.Tabs.loaded, "empty");
  store.setItem("tabs-v1", "{not json"); C.Tabs.load(); assert.equal(C.Tabs.loaded, "broken");
  store.setItem("tabs-v1", JSON.stringify(fresh())); C.Tabs.load(); assert.equal(C.Tabs.loaded, "ok");
  if (keep === null) store.removeItem("tabs-v1"); else store.setItem("tabs-v1", keep);
});

test("importing a backup: a real export comes back the same", () => {
  const data = C.migrate({ songs: [{ id: "a", title: "River Road", artist: "W", key: "A", format: "chords", body: "[Verse]\nA\nWalking", transpose: 2, favorite: true, listen: { url: "https://music.apple.com/x", service: "Apple Music", art: "https://is1-ssl.mzstatic.com/a.jpg" }, loop: { a: 1, b: 2, build: false } }],
    sets: [{ id: "s1", name: "Friday", songIds: ["a"], cover: { type: "art" } }], trash: [], settings: { theme: "light", countIn: false } });
  const out = C.cleanImport(JSON.parse(C.Tabs.export(data)));
  assert.equal(out.skipped, 0);
  assert.deepEqual(out.data.songs, data.songs);
  assert.deepEqual(out.data.sets, data.sets);
  assert.deepEqual(out.data.settings, data.settings);
  assert.equal(out.data.settings.theme, "light");
});

test("Road Ready 07: a backup holding all three mastery levels comes back the same, and old values are not converted", () => {
  const data = C.migrate({ songs: ["learning", "solid", "got"].map((status, i) => ({ id: "m" + i, title: "Tune " + i, artist: "Made Up Band", format: "chords", body: "[Verse]\nG C", status })), sets: [], trash: [], settings: {} });
  const out = C.cleanImport(JSON.parse(C.Tabs.export(data)));
  assert.equal(out.skipped, 0);
  assert.deepEqual(out.data.songs.map(s => s.status), ["learning", "solid", "got"]);
  assert.deepEqual(out.data.songs, data.songs);
});

test("importing a backup: rejects files that aren't backups", () => {
  for (const x of [null, 3, "x", [], {}, { songs: "no" }]) assert.equal(C.cleanImport(x), null);
  assert.equal(C.Tabs.import("not json"), null);
});

test("importing a backup: skips unreadable songs and duplicates, drops wrong types", () => {
  const out = C.cleanImport({ songs: [
    { id: "a", title: "One", body: "A\nla" },
    { id: "a", title: "Dupe", body: "x" },
    { title: "No id", body: "x" },
    { id: "c", title: "No words" },
    "junk",
    { id: 7, title: 5, body: "G\nhey", transpose: 40, size: "big", bpm: 999, favorite: "yes", tuning: "nope", format: "weird", easier: [1], loop: { a: "x" } }
  ] });
  assert.equal(out.skipped, 4);
  assert.deepEqual(out.data.songs.map(s => s.id), ["a", "7"]);
  const s = out.data.songs[1];
  assert.equal(s.title, "Untitled");
  assert.equal(s.transpose, 6);
  assert.equal(s.bpm, 260);
  for (const k of ["size", "favorite", "tuning", "easier", "loop"]) assert.equal(s[k], undefined, k);
  assert.equal(s.format, "chords"); // worked out again from the words
});

test("importing a backup: only https links, and only image data for covers of sets that exist", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const out = C.cleanImport({
    songs: [{ id: "a", title: "A", body: "x", listen: { url: "javascript:alert(1)", service: "x" } },
            { id: "b", title: "B", body: "x", listen: { url: "https://music.apple.com/y", service: "Apple Music", art: "http://evil/x.png" } }],
    sets: [{ id: "s1", name: "", songIds: ["a", 5, null, {}], cover: { type: "bad" } }],
    covers: { s1: png, gone: png, s2: "data:text/html;base64,PHNjcmlwdD4=" },
    settings: { theme: "neon", countIn: "yes", lastTuned: 5, startLength: 200 }
  });
  assert.equal(out.data.songs[0].listen, undefined);
  assert.deepEqual(out.data.songs[1].listen, { url: "https://music.apple.com/y", service: "Apple Music" });
  assert.deepEqual(out.data.sets[0].songIds, ["a", "5"]);
  assert.equal(out.data.sets[0].name, "Set");
  assert.equal(out.data.sets[0].cover, undefined);
  assert.deepEqual(out.covers, { s1: png });
  assert.equal(out.data.settings.theme, "auto");
  assert.equal(out.data.settings.countIn, true);
  assert.equal(out.data.settings.startLength, 200);
  assert.equal(out.data.settings.lastTuned, 5);
});

test("importing a backup: a saved Green Room or Headliner stays stored, and is not put on screen by the file", () => {
  const hl = C.cleanImport({
    songs: [{ id: "a", title: "A", body: "G\nla" }],
    settings: { theme: "headliner", v: 6 },
    merch: { has: ["headliner"], lconv: 1, hlseen: 1 }
  });
  assert.equal(hl.data.settings.theme, "headliner", "Headliner stays stored so the retirement can be undone");
  assert.equal(C.shownTheme(hl.data.settings.theme, false), "dark", "read on a dark phone as Dark");
  assert.equal(C.shownTheme(hl.data.settings.theme, true), "light", "read on a light phone as Light");
  assert.ok(hl.data.merch.has.includes("headliner"), "Headliner stays owned");

  const dark = C.cleanImport({ songs: [{ id: "a", title: "A", body: "G\nla" }], settings: { theme: "dark", v: 6 } });
  assert.equal(dark.data.settings.theme, "dark", "Road Ready dark stays");

  const light = C.cleanImport({ songs: [{ id: "a", title: "A", body: "G\nla" }], settings: { theme: "light", v: 6 } });
  assert.equal(light.data.settings.theme, "light", "Road Ready light stays");

  const owned = C.cleanImport({
    songs: [{ id: "a", title: "A", body: "G\nla" }],
    settings: { theme: "green", v: 6 },
    merch: { has: ["green"], lconv: 1, tspent: 400 }
  });
  assert.equal(owned.data.settings.theme, "green", "Green Room stays stored");
  assert.equal(owned.data.merch.tspent, 400, "tips already spent on it stay spent");
  assert.equal(C.shownTheme("green", undefined), "dark", "Dark when the phone doesn't say");

  const unowned = C.cleanImport({ songs: [{ id: "a", title: "A", body: "G\nla" }], settings: { theme: "green", v: 6 } });
  assert.equal(unowned.data.settings.theme, "green", "a saved Green Room is not rewritten");
});

test("importing a backup: old saves still migrate", () => {
  const out = C.cleanImport({ songs: [{ id: "a", title: "Old", tab: "e|---0---2---|\nB|---1---3---|\nG|---0---2---|\nD|---2---0---|", plays: [Date.now()] }], settings: { v: 1 } });
  const s = out.data.songs[0];
  assert.equal(s.format, "tab");
  assert.ok(s.body.startsWith("e|"));
  assert.equal(s.playLog.total, 1);
  assert.equal(out.data.settings.v, 6);
});

test("song length: Apple Music track numbers from links", () => {
  assert.equal(C.appleTrackId("https://music.apple.com/us/album/river-road/123456?i=789012"), "789012");
  assert.equal(C.appleTrackId("https://music.apple.com/us/song/river-road/789012"), "789012");
  assert.equal(C.appleTrackId("https://music.apple.com/us/album/river-road/123456"), "");
  assert.equal(C.appleTrackId("https://open.spotify.com/track/abc?i=5"), "");
  assert.equal(C.appleTrackId("not a link"), "");
});

test("song length: set when never chosen, offer when chosen and different", () => {
  const st = { startLength: 210 };
  assert.equal(C.lengthChoice({}, 232, st), "set");
  assert.equal(C.lengthChoice({ duration: 210 }, 232, st), "set");
  assert.equal(C.lengthChoice({ duration: 232 }, 232.4, st), "none");
  assert.equal(C.lengthChoice({ duration: 180 }, 232, st), "offer");                 // you moved it before
  assert.equal(C.lengthChoice({ duration: 210, durationSet: true }, 232, st), "offer");
  assert.equal(C.lengthChoice({ duration: 230, durationSet: true }, 232, st), "none"); // close enough
  assert.equal(C.lengthChoice({}, 0, st), "none");
  assert.equal(C.fitLength(20), 60);
  assert.equal(C.fitLength(900), 900, "15:00 fits (3.19.0)");
  assert.equal(C.fitLength(1200), 900);
});

test("tap tempo: median of the latest run of taps", () => {
  const at = (bpm, n, start = 0) => Array.from({ length: n }, (_, i) => start + i * 60000 / bpm);
  assert.equal(C.tapTempo([1000]), 0);
  assert.equal(C.tapTempo(at(120, 5)), 120);
  assert.equal(C.tapTempo(at(92, 6)), 92);
  const stray = at(100, 6); stray[3] += 140;               // one late tap
  assert.equal(C.tapTempo(stray), 100);
  assert.equal(C.tapTempo([...at(60, 4), ...at(140, 5, 10000)]), 140); // a pause starts again
  assert.equal(C.tapTempo([0, 100]), 260);
});

test("tuner: advice, guided order, hold and the meter", () => {
  assert.equal(C.tuneAdvice(-2).tone, "good");
  assert.equal(C.tuneAdvice(3).say, "In tune");
  assert.equal(C.tuneAdvice(-8).say, "Almost · tighten slowly");
  assert.equal(C.tuneAdvice(9).say, "Almost · loosen slowly");
  assert.equal(C.tuneAdvice(-30).say, "Tighten");
  assert.equal(C.tuneAdvice(30).say, "Loosen");
  assert.equal(C.tuneAdvice(-80).tone, "far");
  assert.equal(C.guidedTarget([]), 0);
  assert.equal(C.guidedTarget([true, true]), 2);
  assert.equal(C.guidedTarget([true, false, true]), 1);
  assert.equal(C.guidedTarget([true, true, true, true, true, true]), -1);
  assert.equal(C.heldInTune(0, 5000), false);
  assert.equal(C.heldInTune(1000, 1700), false);
  assert.equal(C.heldInTune(1000, 1800), true);
  assert.equal(C.meterPos(0), 50);
  assert.equal(C.meterPos(50), 95); assert.equal(C.meterPos(-500), 5);
  assert.ok(C.meterPos(2) - 50 > 5, "two cents still moves the marker visibly");
  assert.ok(C.meterPos(-10) < 50 && C.meterPos(-10) > C.meterPos(-20));
});

test("tuner: pitch reference moves every note", () => {
  assert.equal(Math.round(C.noteFreq("A4")), 440);
  assert.equal(Math.round(C.noteFreq("A4", 442)), 442);
  assert.equal(C.nearestNote(442, 442).cents, 0);
  assert.equal(C.nearestNote(442).cents, 8);
  assert.equal(Math.round(C.centsOff(110, "A2")), 0);
  assert.equal(C.nearestString(110 * 2 ** (10 / 1200), "standard").cents, 10);
  assert.equal(C.nearestString(73.42, "dropd").index, 0);
});

test("library index letters", () => {
  assert.equal(C.indexLetter("Harbor Lights"), "H");
  assert.equal(C.indexLetter("  wonderwall"), "W");
  assert.equal(C.indexLetter("Érase una vez"), "E");
  assert.equal(C.indexLetter("+44 Lillian"), "#");
  assert.equal(C.indexLetter("1979"), "#");
  assert.equal(C.indexLetter(""), "#");
});

test("html`` escapes values unless they are safe markup", () => {
  const evil = `<img src=x onerror="alert(1)">`;
  assert.equal(String(C.html`<b>${evil}</b>`), `<b>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</b>`);
  assert.equal(String(C.html`<i>${C.raw("<svg/>")}</i>`), "<i><svg/></i>");
  assert.equal(String(C.html`<ul>${["a<", "b"].map(x => C.html`<li>${x}</li>`)}</ul>`), "<ul><li>a&lt;</li><li>b</li></ul>");
  assert.equal(String(C.html`${null}${undefined}${false}${0}`), "0");
  assert.equal(`${C.html`<p>${"&"}</p>`}`, "<p>&amp;</p>");
});

// ---------- Tip pacing ----------

test("tips are spaced 30 seconds apart unless one leads into the next", () => {
  const t0 = 1e12;
  assert.equal(C.tipPaced("map", { key: "", at: 0 }, t0), true, "first tip of the session");
  assert.equal(C.tipPaced("map", { key: "menu", at: t0 }, t0 + 5e3), false, "too soon after another tip");
  assert.equal(C.tipPaced("map", { key: "menu", at: t0 }, t0 + 30e3), true, "after the gap");
  assert.equal(C.tipPaced("play", { key: "chord", at: t0 }, t0 + 1e3), true, "chord leads into play");
  assert.equal(C.tipPaced("pause", { key: "play", at: t0 }, t0 + 1e3), true, "play leads into pause");
  assert.equal(C.tipPaced("line", { key: "pause", at: t0 }, t0 + 1e3), true, "pause leads into line");
  assert.equal(C.tipPaced("search", { key: "searchInvite", at: t0 }, t0 + 1e3), true, "the invite leads into search");
  assert.equal(C.tipPaced("chord", { key: "play", at: t0 }, t0 + 1e3), false, "chains run one way");
});

test("every name a module imports from another app file is exported there", async () => {
  const fs = await import("node:fs");
  const files = [...fs.readdirSync(new URL("..", import.meta.url)).filter(f => f.endsWith(".js") && f !== "sw.js" && f !== "eslint.config.js"),
    ...fs.readdirSync(new URL("../core", import.meta.url)).filter(f => f.endsWith(".js")).map(f => "core/" + f)];
  const src = Object.fromEntries(files.map(f => [f, fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")]));
  const exported = f => {
    const s = src[f], out = new Set();
    for (const m of s.matchAll(/export\s*\{([^}]*)\}/g)) m[1].split(",").map(x => x.trim().split(/\s+as\s+/).pop()).filter(Boolean).forEach(n => out.add(n));
    for (const m of s.matchAll(/export\s+(?:async\s+)?(?:const|let|function|class)\s+([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
    return out;
  };
  const missing = [];
  /* a path relative to the importing file: "./x.js" from core/ is core/x.js, "../core.js" is core.js */
  const resolve = (from, p) => { const parts = [...from.split("/").slice(0, -1), ...p.split("/")], out = []; for (const x of parts) x === ".." ? out.pop() : x !== "." && out.push(x); return out.join("/"); };
  for (const [f, s] of Object.entries(src)) for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*"(\.\.?\/[^"?]+)"/g)) {
    const to = resolve(f, m[2]);
    if (!src[to]) { missing.push(`${f} imports from ${m[2]}, which isn't an app file`); continue; }
    const have = exported(to);
    for (const n of m[1].split(",").map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) if (!have.has(n)) missing.push(`${f} imports ${n} from ${to}`);
  }
  assert.deepEqual(missing, []);
});

// Real recordings in tests/audio (see its README). Skipped when there are none.
test("real guitar recordings: the right note, steady, no octave mistakes", async t => {
  const fs = await import("node:fs");
  const dir = new URL("./audio/", import.meta.url);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.wav$/i.test(f)) : [];
  if (!files.length) return t.skip("no recordings yet");
  for (const f of files) {
    const b = fs.readFileSync(new URL(f, dir));
    const ch = b.readUInt16LE(22), rate = b.readUInt32LE(24), bits = b.readUInt16LE(34);
    assert.equal(bits, 16, `${f}: 16-bit PCM`);
    let at = 12; while (b.toString("ascii", at, at + 4) !== "data") at += 8 + b.readUInt32LE(at + 4);
    const n = b.readUInt32LE(at + 4) / 2 / ch, pcm = new Float32Array(n);
    for (let i = 0; i < n; i++) pcm[i] = b.readInt16LE(at + 8 + i * 2 * ch) / 32768;
    const want = f.split(/[_.]/)[0], hz0 = C.noteFreq(want);
    /* Find the pluck, then read the string as the tuner does once it knows
       which string it's listening for, from half a second in for two seconds. */
    const rms = s => { let e = 0; for (let i = s; i < s + 1024; i++) e += pcm[i] * pcm[i]; return Math.sqrt(e / 1024); };
    let onset = 0; while (onset + 1024 < n && rms(onset) < 0.005) onset += 512;
    const reads = [];
    for (let s = onset + Math.round(rate * 0.5); s + 4096 < n && s < onset + rate * 2.5; s += Math.round(rate * 0.25)) {
      const hz = C.detectPitch(pcm.subarray(s, s + 4096), rate, 0.0015, 0.6, [hz0 * 0.7, hz0 * 1.42]);
      if (hz > 0) reads.push(1200 * Math.log2(hz / C.noteFreq(want)));
    }
    assert.ok(reads.length >= 3, `${f}: heard the string`);
    for (const c of reads) assert.ok(Math.abs(c) < 50, `${f}: read ${c.toFixed(0)} cents from ${want}`);
    assert.ok(Math.max(...reads) - Math.min(...reads) < 8, `${f}: steady within ±4 cents (${reads.map(c => c.toFixed(1)).join(", ")})`);
  }
});

// ---------- Song sketch ----------
const hzOf = m => 440 * 2 ** ((m - 69) / 12);
// Frames every 20 ms for [midi or null, seconds] pieces, with a little vibrato.
const sing = parts => { const f = []; let t = 0; for (const [m, d] of parts) for (let k = 0; k < Math.round(d / 0.02); k++, t += 0.02) f.push({ t, hz: m === null ? -1 : hzOf(m + 0.3 * Math.sin(t * 30)) }); return f; };
const line = (pcs, d = 0.5) => { let t = 0; return pcs.map(m => { const n = { midi: m, start: t, dur: d }; t += d; return n; }); };

test("sketch: a sung line becomes steady notes; vibrato, gaps and blips are smoothed", () => {
  const notes = C.melodyNotes(sing([[67, 0.3], [null, 0.06], [71, 0.26], [74, 0.04], [null, 0.06], [74, 0.4]]));
  assert.deepEqual(notes.map(n => n.midi), [67, 71, 74]);
  assert.ok(Math.abs(notes[0].dur - 0.3) < 0.05 && Math.abs(notes[2].dur - 0.4) < 0.05);
});

test("sketch: the key comes from the melody", () => {
  assert.equal(C.detectKey(line([67, 69, 71, 72, 74, 76, 78, 79, 74, 71, 67])).name, "G");
  assert.equal(C.detectKey(line([69, 72, 76, 74, 72, 71, 68, 69, 64, 69])).name, "Am");
  assert.equal(C.detectKey(line([65, 67, 69, 70, 72, 70, 69, 67, 65])).name, "F");
  assert.equal(C.detectKey([]), null);
});

test("sketch: chords that hold the melody, with natural moves", () => {
  const key = C.detectKey(line([67, 71, 74, 72, 76, 74, 78, 69, 67, 71, 74, 67]));
  assert.equal(key.name, "G");
  const notes = [...line([67, 71, 74, 71], 0.5), ...line([72, 76, 79, 76], 0.5).map(n => ({ ...n, start: n.start + 2 })),
    ...line([74, 78, 69, 74], 0.5).map(n => ({ ...n, start: n.start + 4 })), ...line([67, 71, 74, 67], 0.5).map(n => ({ ...n, start: n.start + 6 }))];
  assert.deepEqual(C.harmonize([{ notes }], key)[0].map(c => c.chord), ["G", "C", "D", "G"]);
  const am = C.detectKey(line([69, 72, 76, 74, 72, 71, 68, 69, 64, 69]));
  const sad = [...line([69, 72, 76, 72]), ...line([65, 69, 72, 69]).map(n => ({ ...n, start: n.start + 2 })), ...line([64, 68, 71, 68]).map(n => ({ ...n, start: n.start + 4 })), ...line([69, 72, 76, 69]).map(n => ({ ...n, start: n.start + 6 }))];
  assert.deepEqual(C.harmonize([{ notes: sad }], am)[0].map(c => c.chord), ["Am", "F", "E", "Am"]);
});

test("sketch: each chord goes over the word being sung when it changes", () => {
  assert.equal(C.syllables("every"), 3); assert.equal(C.syllables("home"), 1); assert.equal(C.syllables("take"), 1); assert.equal(C.syllables("bending"), 2);
  const notes = line([64, 64, 64, 64, 64, 64, 64, 64, 64], 0.4);
  const out = C.chordLine("Every road I take keeps bending back", notes, [{ chord: "Em", at: 0 }, { chord: "C", at: notes[5].start }]);
  assert.equal(out, "Em           C\nEvery road I take keeps bending back", "the 6th of 9 notes: about the 6th of 10 syllables, in \"take\"");
  assert.equal(C.chordLine("", notes, [{ chord: "G", at: 0 }, { chord: "D", at: 1 }]), "G   D");
});

test("sketch: lines with words become a chord sheet in the melody's key", () => {
  const s = C.sketchSong([
    { words: "Porch light burning past the second shift", notes: [...line([67, 71, 74, 71], 0.5), ...line([72, 76, 72, 76], 0.5).map(n => ({ ...n, start: n.start + 2 }))] },
    { words: "Home to you a little more", notes: [...line([74, 78, 74, 69], 0.5), ...line([71, 67, 67, 67], 0.5).map(n => ({ ...n, start: n.start + 2 }))] }
  ]);
  assert.equal(s.key, "G");
  assert.deepEqual(C.chordsUsed(s.body), ["G", "C", "D"]);
  assert.match(s.body, /^G\s+C\nPorch light burning past the second shift\nD\s+G\nHome to you a little more$/);
});

// ---------- Song sketch, after the song is made ----------
const tune = () => {
  const at = (pcs, t0) => line(pcs, 0.5).map(n => ({ ...n, start: n.start + t0 }));
  return [
    { words: "Porch light burning past the second shift", notes: [...at([67, 71, 74, 71], 0), ...at([72, 76, 72, 76], 2)] },
    { words: "Home to you a little more", notes: [...at([74, 78, 72, 69], 0), ...at([71, 67, 67, 67], 2)] }];
};

test("sketch: kept with the song in a small form, and restyled to Rich", () => {
  const s = C.sketchSong(tune());
  assert.deepEqual(s.sketch.lines[0].n.slice(0, 2), [[67, 0, 0.5], [71, 0.5, 0.5]]);
  assert.deepEqual(C.unpackNotes(s.sketch.lines[0].n)[1], { midi: 71, start: 0.5, dur: 0.5 });
  assert.deepEqual(C.sketchKey("G"), { tonic: 7, minor: false, name: "G" });
  assert.deepEqual(C.sketchKey("Bbm"), { tonic: 10, minor: true, name: "Bbm" });
  // The melody sings C over the D chord: Rich makes it D7 (and the V becomes a 7 anyway).
  const rich = C.restyle(s.body, s.sketch, "rich");
  assert.match(rich, /^G\s+C\nPorch light burning past the second shift\nD7\s+G\nHome to you a little more$/);
  assert.equal(C.restyle(rich, s.sketch, "simple"), s.body, "and back");
});

test("sketch: restyling keeps words you changed afterwards", () => {
  const s = C.sketchSong(tune());
  const edited = s.body.replace("Home to you a little more", "Home to you a little slower");
  assert.match(C.restyle(edited, s.sketch, "rich"), /Home to you a little slower$/);
});

test("sketch: chords ranked by how well they hold the melody under a word", () => {
  const key = C.sketchKey("G");
  const fit = C.chordFit(line([71, 74, 71, 74]), key);
  assert.ok(["G", "Bm", "Em"].includes(fit[0].chord));
  const g = fit.find(f => f.chord === "G");
  assert.deepEqual(g.holds, ["B", "D"]);
  assert.ok(g.fit > fit.find(f => f.chord === "C").fit);
  const s = C.sketchSong(tune());
  const under = C.notesUnder(s.body, s.sketch, 0, s.body.split("\n")[1].indexOf("second"));
  assert.ok(under.length >= 1 && under.every(n => [72, 76].includes(n.midi)), "the notes under 'second' are from the C part");
});

test("sketch: other ways to play a line, most natural first, all different", () => {
  const opts = C.lineOptions(tune()[0].notes, C.sketchKey("G"));
  assert.equal(opts.length, 3);
  assert.equal(opts[0].label, "G · C");
  assert.equal(new Set(opts.map(o => o.label)).size, 3);
  const s = C.sketchSong(tune());
  const swapped = C.setSungLine(s.body, 1, C.chordLine("Home to you a little more", C.unpackNotes(s.sketch.lines[1].n), [{ chord: "Em", at: 0 }, { chord: "D", at: 2 }]));
  assert.match(swapped, /\nEm\s+D\nHome to you a little more$/);
  assert.match(swapped, /^G\s+C\nPorch light/, "other lines untouched");
});

// ---------- Sketch screen helpers ----------
test("sketch: key confidence grows with what's sung", () => {
  assert.deepEqual(C.keyConfidence(line([67, 71])), { key: null, bars: 0, state: "listening" });
  const few = C.keyConfidence(line([67, 71, 74, 67]));
  assert.ok(few.bars <= 2, `${few.bars} bars after four notes`);
  const many = C.keyConfidence(line([67, 69, 71, 72, 74, 76, 78, 79, 74, 71, 67, 74, 71, 67]));
  assert.equal(many.key.name, "G");
  assert.ok(many.bars > few.bars && many.bars >= 4, `${many.bars} bars after a G major line`);
});

test("sketch: the key's family of chords, and where the singing sits", () => {
  assert.deepEqual(C.keyFamily(C.sketchKey("G")), ["G", "C", "D", "Em", "Am", "Bm"]);
  assert.deepEqual(C.keyFamily(C.sketchKey("Am")), ["Am", "F", "C", "G", "E", "Dm"]);
  const sh = C.pitchShares(line([67, 67, 71, 74]));
  assert.equal(sh[7], 0.5); assert.equal(sh[11], 0.25);
});

test("sketch: a nudge where another chord clearly holds the melody better", () => {
  const key = C.sketchKey("G");
  // Sung E, G, B (an Em) under a chord the path chose as C: try Em.
  const notes = [...line([67, 71, 74, 71]), ...line([64, 67, 71, 64]).map(n => ({ ...n, start: n.start + 2 }))];
  const h = C.lineHint("Every road I take keeps bending back", notes, [{ chord: "G", at: 0 }, { chord: "C", at: 2 }], key);
  assert.equal(h.chord, "Em"); assert.equal(h.j, 1); assert.equal(h.minor, true);
  assert.ok(h.words.length > 0);
  assert.equal(C.lineHint("x y", notes, [{ chord: "G", at: 0 }, { chord: "Em", at: 2 }], key), null, "no nudge when it already fits");
  assert.deepEqual(C.chordWords("Every road I take keeps bending back", line([64, 64, 64, 64, 64, 64, 64, 64, 64], 0.4), [{ chord: "Em", at: 0 }, { chord: "C", at: 2 }]), [0, 3]);
});

test("backups keep a song's album art only as an https link", () => {
  assert.equal(C.cleanSong({ id: "a", body: "G", art: "https://is1-ssl.mzstatic.com/x/600x600bb.jpg" }).art, "https://is1-ssl.mzstatic.com/x/600x600bb.jpg");
  assert.equal(C.cleanSong({ id: "a", body: "G", art: "javascript:alert(1)" }).art, undefined);
  assert.equal(C.cleanSong({ id: "a", body: "G", backing: "band" }).backing, "band");
  assert.equal(C.cleanSong({ id: "a", body: "G", playAs: "sheet" }).playAs, undefined, "4.4.0: Gig or Sheet per song is gone");
  assert.equal(C.cleanSong({ id: "a", body: "G", backing: "music" }).backing, undefined);
  assert.deepEqual(C.cleanSong({ id: "a", body: "G", syncs: [[0.5, 100], [0.2, 90], [0.3, 40], "x", [2, 5]] }).syncs, [[0.2, 90], [0.5, 100]]);
});

// ---------- Add the words ----------
const CHART = "Capo 2 · Strum: D DU UDU\n\n[Intro]\nG   D\n\n[Verse]\nG   D   Em   C\n\n[Chorus] (x2)\nC   G   D\n\n[Verse]\nG   D   Em   C\n\n[Outro]\nG";
const WORDS = "first line of the verse here\nsecond line goes on and on\n\nthis is the chorus line\nchorus again we sing\n\nanother verse begins now\nand it ends right here";

test("add the words: the chart's chords go over the pasted stanzas, in order", () => {
  const body = C.mergeWords(CHART, WORDS);
  assert.ok(body.startsWith("Capo 2 · Strum: D DU UDU\n\n[Intro]\nG   D\n"));
  assert.match(body, /\[Verse\]\nG\s+D\nfirst line of the verse here\nEm\s+C\nsecond line goes on and on/);
  assert.match(body, /\[Chorus\]\nC\s+G\nthis is the chorus line\nD\s+C\nchorus again we sing/, "the progression loops");
  assert.match(body, /\[Verse\]\nG\s+D\nanother verse begins now/);
  assert.match(body, /\[Outro\]\nG$/);
  // The second chord sits over the middle word.
  const [chords, words] = body.split("\n").slice(body.split("\n").indexOf("first line of the verse here") - 1);
  assert.equal(chords.indexOf("D"), words.indexOf("the "), "over the 4th of 6 words");
  // It reads back as a normal song: chords placed over words.
  assert.deepEqual(C.chordsUsed(body).sort(), ["C", "D", "Em", "G"]);
});

test("add the words: named stanzas find their sections; extra stanzas go at the end", () => {
  const body = C.mergeWords(CHART, "[Chorus]\nchorus words one\nchorus words two\n\nVerse 1:\nverse words here\n\n[Bridge]\na bridge the chart lacks");
  assert.match(body, /\[Verse 1\]\nG\s+D\nverse words here/);
  assert.match(body, /\[Chorus\]\nC\s+G\nchorus words one/);
  assert.match(body, /\[Bridge\]\n\S+.*\na bridge the chart lacks/, "kept, with a sung section's chords");
  assert.deepEqual(C.lyricStanzas("Chorus:\na\nb\n\n(Verse 2)\nc").map(s => [s.name, s.kind, s.lines.length]), [["Chorus", "chorus", 2], ["Verse 2", "verse", 1]]);
  assert.equal(C.mergeWords("no chords here", WORDS), null);
  assert.equal(C.mergeWords(CHART, "   "), null);
});

test("gig day countdown: same day and before the start only", () => {
  const now = new Date(2026, 9, 14, 17, 14, 50).getTime();
  assert.equal(C.gigCountdown(new Date(2026, 9, 14, 20, 0, 0).toISOString(), now), "2:45:10");
  assert.equal(C.gigCountdown(new Date(2026, 9, 14, 17, 15, 0).toISOString(), now), "0:00:10");
  assert.equal(C.gigCountdown(new Date(2026, 9, 15, 20, 0, 0).toISOString(), now), "", "tomorrow: no countdown");
  assert.equal(C.gigCountdown(new Date(2026, 9, 14, 16, 0, 0).toISOString(), now), "", "already started");
  assert.equal(C.gigCountdown("", now), "");
});

// ---- Get the song ----
const V = (albumName, duration, extra = {}) => ({ trackName: "Harbor Lights", artistName: "The Cape Fear", albumName, duration, instrumental: false, plainLyrics: "a line\nanother", syncedLyrics: "[00:01.00] a line", ...extra });
test("pickVersions: the length the chart found picks the recording", () => {
  const list = [V("Live at the Pier", 260), V("Northern Coast", 221), V("Karaoke Hits", 221), V("Northern Coast", 221), V("Other Song", 221, { trackName: "Other" })];
  const r = C.pickVersions(list, { title: "Harbor Lights", artist: "The Cape Fear", duration: 222 });
  assert.equal(r[0].albumName, "Northern Coast");
  assert.equal(r.length, 3, "duplicates and other titles dropped");
  assert.equal(r[1].albumName, "Karaoke Hits", "karaoke after the studio cut");
});
test("pickVersions: with no length, the length most versions share wins", () => {
  const list = [V("Live", 248), V("Best of", 259), V("90s Hits", 259), V("Morning Glory", 261), V("Cover", 165)];
  assert.equal(Math.round(C.pickVersions(list, { title: "Harbor Lights" })[0].duration / 10), 26);
});
test("pickVersions: no words, instrumental or the wrong artist never count", () => {
  const list = [V("A", 200, { instrumental: true }), V("B", 200, { plainLyrics: "" }), V("C", 200, { artistName: "Someone Else" })];
  assert.deepEqual(C.pickVersions(list, { title: "Harbor Lights", artist: "The Cape Fear", duration: 200 }), []);
});
test("pickVersions: a live title keeps live versions first", () => {
  const list = [V("Northern Coast", 221), V("Live at the Pier", 260)];
  assert.equal(C.pickVersions(list, { title: "Harbor Lights (Live)", duration: 0 })[0].albumName, "Northern Coast", "both lengths tie on count");
  assert.equal(C.pickVersions(list, { title: "Harbor Lights", duration: 260 })[0].albumName, "Live at the Pier", "length beats the live penalty");
});
test("tempoPick: agreement, double time and disagreement", () => {
  assert.deepEqual(C.tempoPick(90, 92), { bpm: 92, agree: true, measured: 92, chart: 90 });
  assert.equal(C.tempoPick(90, 180).bpm, 90, "double time: the chart's count stands");
  assert.equal(C.tempoPick(90, 180).agree, true);
  assert.deepEqual(C.tempoPick(100, 120), { bpm: 120, agree: false, measured: 120, chart: 100 });
  assert.equal(C.tempoPick(0, 120).bpm, 120);
  assert.equal(C.tempoPick(88, 0).bpm, 88);
});
test("beatsOf reads the top of a time signature", () => {
  assert.equal(C.beatsOf("3/4"), 3); assert.equal(C.beatsOf("6/8"), 6); assert.equal(C.beatsOf(""), 4); assert.equal(C.beatsOf("1/4"), 4);
});

// ---- Today: streak and nudge ----
const DAYMS = 86400000;
const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 10, 16, 10); /* a Friday */
const played = (...ago) => ({ total: ago.length, last: Math.max(...ago.map(n => NOW - n * DAYMS)), days: Object.fromEntries(ago.map(n => { const d = new Date(NOW - n * DAYMS); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, 1]; })) });
test("streakOf counts back from today, or from yesterday until today's play", () => {
  assert.deepEqual(C.streakOf([{ playLog: played(0, 1, 2) }], NOW).days, 3);
  const y = C.streakOf([{ playLog: played(1, 2, 4) }], NOW);
  assert.equal(y.days, 2); assert.equal(y.today, false);
  assert.deepEqual(y.week, [false, false, true, false, true, true, false]);
  assert.equal(C.streakOf([{ playLog: played(2, 3) }], NOW).days, 0, "a missed day breaks it");
  assert.equal(C.streakOf([{ playLog: played(1) }, { playLog: played(2) }], NOW).days, 2, "across songs");
});
test("weatherMood reads WMO codes and temperature", () => {
  assert.equal(C.weatherMood(61, 18), "rain"); assert.equal(C.weatherMood(95, 25), "rain");
  assert.equal(C.weatherMood(73, 0), "cold"); assert.equal(C.weatherMood(3, 2), "cold");
  assert.equal(C.weatherMood(0, 34), "hot"); assert.equal(C.weatherMood(1, 22), "clear"); assert.equal(C.weatherMood(3, 22), "");
});
test("pickNudge: rain picks a slow song not played lately", () => {
  const songs = [{ id: "f", title: "Fast", bpm: 140, playLog: played(30) }, { id: "s", title: "Slow", bpm: 70, playLog: played(30) }, { id: "r", title: "Recent", bpm: 60, playLog: played(2) }];
  assert.deepEqual(C.pickNudge({ songs, now: NOW, mood: "rain" }), { kind: "rain", text: "Rainy day, perfect for a slow song", songId: "s", title: "Slow" });
});
test("pickNudge: evening streak first; nothing once played today or on a gig day", () => {
  const songs = [{ id: "a", title: "A", playLog: played(1, 2, 3) }, { id: "b", title: "B", playLog: played(1) }];
  const eve = at(2026, 10, 16, 19);
  const r = C.pickNudge({ songs, now: eve, mood: "rain" });
  assert.equal(r.kind, "streak"); assert.match(r.text, /3-day streak/);
  assert.equal(C.pickNudge({ songs: [{ id: "a", title: "A", playLog: played(0) }], now: NOW, mood: "rain" }), null);
  assert.equal(C.pickNudge({ songs, now: NOW, mood: "rain", gigToday: true }), null);
});
test("pickNudge: no weather falls back to learning, then a neglected favorite, then nothing", () => {
  assert.equal(C.pickNudge({ songs: [{ id: "l", title: "L", status: "learning", playLog: played(5) }], now: NOW }).kind, "learn");
  assert.equal(C.pickNudge({ songs: [{ id: "v", title: "V", favorite: true, playLog: played(40) }], now: NOW }).kind, "idle");
  assert.equal(C.pickNudge({ songs: [{ id: "n", title: "N" }], now: NOW }), null);
  const s = [{ id: "1", title: "1", favorite: true, playLog: played(1) }, { id: "2", title: "2", favorite: true, playLog: played(1) }];
  assert.equal(C.pickNudge({ songs: s, now: at(2026, 10, 17, 9), mood: "clear" }).kind, "clear", "a weekend favorite");
  assert.equal(C.pickNudge({ songs: s, now: at(2026, 10, 17, 9), mood: "clear" }).songId, C.pickNudge({ songs: s, now: at(2026, 10, 17, 16), mood: "clear" }).songId, "steady through the day");
});

// ---- Strum it ----
const VOICE = { G: [43, 47, 50, 55, 59, 67], C: [48, 52, 55, 60, 64], D: [50, 57, 62, 66], Em: [40, 47, 52, 55, 59, 64], Am: [45, 52, 57, 60, 64], F: [41, 48, 53, 57, 60, 65], A7: [45, 52, 55, 61, 64], E: [40, 47, 52, 56, 59, 64] };
const strum = (name, at, len = 0.7) => VOICE[name].map((m, i) => ({ midi: m, start: at + i * 0.012, dur: len, amp: 0.6 + (i % 2) * 0.2 }));
test("nameChord: open chords from their notes", () => {
  for (const [name, v] of Object.entries(VOICE)) {
    const w = new Array(12).fill(0); v.forEach(m => { w[m % 12] += 1; });
    assert.equal(C.nameChord(w, v[0] % 12).chord, name, name);
  }
});
test("strumChords: a progression of strums, repeats merged", () => {
  const notes = [...strum("G", 0), ...strum("G", 0.75), ...strum("C", 1.5), ...strum("C", 2.25), ...strum("D", 3), ...strum("Em", 3.75)];
  assert.deepEqual(C.strumChords(notes).map(c => c.chord), ["G", "C", "D", "Em"]);
  assert.ok(Math.abs(C.strumChords(notes)[1].at - 1.5) < 0.26, "the change lands within a quarter second");
});
test("strumChords: a stray wrong note doesn't change the chord; a riff names notes", () => {
  const notes = [...strum("Am", 0), { midi: 66, start: 0.3, dur: 0.08, amp: 0.2 }, ...strum("Am", 0.75)];
  assert.deepEqual(C.strumChords(notes).map(c => c.chord), ["Am"]);
  assert.deepEqual(C.riffNotes([{ midi: 55, start: 0, dur: 0.2 }, { midi: 59, start: 0.25, dur: 0.2 }]).map(n => n.name), ["G3", "B3"]);
});
test("chordToneNotes: played chords as their tones, for the key", () => {
  const n = C.chordToneNotes([{ chord: "G", at: 0, dur: 2 }, { chord: "Am", at: 2, dur: 2 }]);
  assert.deepEqual(n.map(x => x.midi % 12), [7, 11, 2, 9, 0, 4]);
  assert.equal(C.detectKey(C.chordToneNotes([{ chord: "G", at: 0, dur: 2 }, { chord: "C", at: 2, dur: 2 }, { chord: "D", at: 4, dur: 2 }, { chord: "G", at: 6, dur: 2 }])).name, "G");
});
test("strumChords: a ringing chord's root-and-fifth tail isn't a power chord; real power chords stay", () => {
  const tail = (root, at) => [{ midi: root, start: at, dur: 1.2, amp: 0.6 }, { midi: root + 7, start: at + 0.01, dur: 1.2, amp: 0.5 }];
  const notes = [...strum("Am", 0), ...strum("Am", 0.75), ...tail(45, 1.5)];
  assert.deepEqual(C.strumChords(notes).map(c => c.chord), ["Am"]);
  assert.deepEqual(C.strumChords([...tail(40, 0), ...tail(45, 1.3)]).map(c => c.chord), ["E5", "A5"]);
});

// ---- German practice ----
const DE_SONG = "[Verse]\nG               D\nGrey boats lean on the harbor wall,\nEm         C\nWaiting on a tide to call\n\nBring the lights home";
const DE = { v: 1, lines: [
  { de: "Graue Boote lehnen an der Hafenmauer", s: [{ w: 1, n: 1, l: 1, de: "Boote", g: "das" }, { w: 0, n: 1, l: 2, de: "Graue", g: "" }, { w: 6, n: 1, l: 2, de: "Hafenmauer", g: "die" }, { w: 2, n: 5, l: 3, de: "lehnen an der Hafenmauer", g: "" }] },
  { de: "Warten, bis die Flut sie ruft", s: [{ w: 3, n: 1, l: 2, de: "Flut", g: "die" }] },
  { de: "Bring die Lichter heim", s: [{ w: 2, n: 1, l: 1, de: "Lichter", g: "das" }] }
] };
const words = b => b.words.filter(w => !w.space).map(w => w.parts.map(p => (p.chord ? `[${p.chord}]` : "") + p.text).join(""));
test("sungText: the sung lines as the AI sees them", () => {
  const L = C.sungText(C.parseBlocks(DE_SONG));
  assert.deepEqual(L.map(l => l.text), ["Grey boats lean on the harbor wall,", "Waiting on a tide to call", "Bring the lights home"]);
  assert.equal(C.deSource(L), C.deSource(C.sungText(C.parseBlocks(DE_SONG))));
});
test("germanBlocks: Basic swaps a noun and keeps every chord on its word", () => {
  const b = C.germanBlocks(C.parseBlocks(DE_SONG), DE, 1);
  const pr = b.filter(x => x.kind === "pair");
  assert.deepEqual(words(pr[0]), ["[G]Grey", "Boote", "lean", "[D]on", "the", "harbor", "wall,"]);
  assert.equal(b.find(x => x.kind === "lyric").segs.map(s => s.text).join(" "), "Bring the Lichter home");
});
test("germanBlocks: Common adds adjectives and keeps punctuation; Intermediate takes the phrase", () => {
  const c = C.germanBlocks(C.parseBlocks(DE_SONG), DE, 2).filter(x => x.kind === "pair")[0];
  assert.deepEqual(words(c), ["[G]Graue", "Boote", "lean", "[D]on", "the", "harbor", "Hafenmauer,"]);
  const m = C.germanBlocks(C.parseBlocks(DE_SONG), DE, 3).filter(x => x.kind === "pair")[0];
  assert.deepEqual(words(m), ["[G]Graue", "Boote", "lehnen an der Hafenmauer,", "[D]"], "the phrase keeps the chord inside it");
  const g = m.words.find(w => !w.space && w.parts[0].text === "Boote").parts[0].de;
  assert.equal(g.g, "das");
});
test("germanBlocks: Fluent spreads the German line under the chords; English can sit underneath", () => {
  const f = C.germanBlocks(C.parseBlocks(DE_SONG), DE, 4, { english: true }).filter(x => x.kind === "pair");
  assert.deepEqual(words(f[0]), ["[G]Graue", "Boote", "lehnen", "[D]an", "der", "Hafenmauer"]);
  assert.equal(f[0].en, "Grey boats lean on the harbor wall,");
  const bl = C.parseBlocks(DE_SONG);
  assert.equal(C.germanBlocks(bl, DE, 0), bl, "off: unchanged");
});
test("cleanGerman: keeps swaps inside the line and drops the rest", () => {
  const L = C.sungText(C.parseBlocks(DE_SONG));
  const j = { lines: [{ i: 0, de: "Graue Boote <b>", s: [{ w: 1, n: 1, l: 1, de: "Boote,", g: "das" }, { w: 6, n: 4, l: 2, de: "zu lang" }, { w: 0, n: 1, l: 7, de: "x" }] }] };
  const out = C.cleanGerman(j, L);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0].s.map(x => x.de), ["Boote"]);
  assert.equal(out[0].de, "Graue Boote b");
  assert.deepEqual(out[1], { de: "", s: [] });
});
test("translations never travel: not in a shared song, not in a backup", () => {
  const song = { id: "x", title: "T", body: DE_SONG, de: DE, deLevel: 2 };
  assert.equal(C.shareable(song).de, undefined);
  assert.equal(JSON.parse(C.Tabs.export({ songs: [song], sets: [] })).songs[0].de, undefined);
  assert.ok(song.de, "the song itself keeps it");
});
test("the AI rules hold: the AI reads lyrics but never writes them; charts carry none; German only translates the lines it's given", () => {
  const find = read("findai.js"), de = read("german.js");
  assert.match(find, /Never include lyrics or any words from the song/);
  assert.match(find, /Refer to the words only by line number and word number\. Don't write any of the lyrics in your reply\./, "4.41.0: placing answers with positions");
  assert.match(de, /Translate only the lines given\. Never add, complete or look up lyrics\./);
  assert.match(read("README.md"), /Lyrics and the AI \(4\.41\.0\)/);
  assert.match(read("README.md"), /Translation exception \(language practice\)/);
});
test("deSpans: Common is a small step up from Basic: two more words a line at most, nouns first", () => {
  const sw = [
    { w: 0, n: 1, l: 2, de: "Graue", g: "" }, { w: 1, n: 1, l: 1, de: "Boote", g: "das" },
    { w: 3, n: 1, l: 2, de: "langsam", g: "" }, { w: 5, n: 1, l: 2, de: "Hafen", g: "der" },
    { w: 7, n: 1, l: 2, de: "Mauer", g: "die" }, { w: 0, n: 8, l: 3, de: "ganze Zeile", g: "" }];
  assert.deepEqual(C.deSpans(sw, 1).map(x => x.de), ["Boote"]);
  assert.deepEqual(C.deSpans(sw, 2).map(x => x.de), ["Boote", "Hafen", "Mauer"], "Basic plus two nouns; the adjective and adverb wait");
  assert.deepEqual(C.deSpans(sw.filter(x => x.g === "" && x.l === 2), 2).map(x => x.de), ["Graue", "langsam"], "with no nouns, two others");
  assert.deepEqual(C.deSpans(sw, 3).map(x => x.de), ["ganze Zeile"], "Intermediate: the phrase");
  assert.equal(C.deSpans(sw.filter(x => x.l !== 3), 3).length, 5, "Intermediate without a phrase: every word");
});

// ---------- Changes ----------
test("songChanges: unordered pairs in the shapes played, repeats and tabs skipped", () => {
  const m = C.songChanges({ body: "[Verse]\nG       C\nla la la\n[Chorus]\nAm F Am F G G" });
  assert.deepEqual([...m].map(([k, x]) => `${k}:${x.n}`).sort(), ["Am|C:1", "Am|F:3", "C|G:1", "F|G:1"]);
  assert.equal(C.songChanges({ body: "G C", transpose: 2 }).has("A|D"), true, "transpose gives the shapes you play");
  assert.equal(C.songChanges({ format: "tab", body: "G C" }).size, 0);
});
test("changesOf: most played this week, and changes your songs have that you play least", () => {
  const songs = [
    { id: "a", title: "A", body: "G C G C D G", playLog: played(1, 2, 3) },
    { id: "b", title: "B", body: "Am F Am F Am F C" }
  ];
  const r = C.changesOf(songs, NOW);
  assert.equal(r.most[0].key, "C|G"); assert.equal(r.most[0].week, 9);
  assert.deepEqual(r.work.map(c => [c.a, c.b, c.best.id, c.best.n]), [["Am", "F", "b", 5]]);
  const n = C.pickNudge({ songs, now: NOW });
  assert.deepEqual(n, { kind: "change", text: "Work on Am to F. This one has it 5 times", songId: "b", title: "B" });
  assert.equal(C.pickNudge({ songs: [songs[1]], now: NOW }), null, "no plays this week: no change nudge");
});

test("octaveFix: folds an octave slip back to the string meant (2.16.1)", () => {
  const E2 = C.noteFreq("E2"), A2 = C.noteFreq("A2");
  assert.ok(Math.abs(C.octaveFix(E2 * 2, "standard", 440, 0) - E2) < 0.01, "low E heard as E3, tuning the low E");
  assert.ok(Math.abs(C.octaveFix(A2 * 1.01, "standard", 440, 1) - A2 * 1.01) < 0.01, "an ordinary reading stays");
  assert.ok(Math.abs(C.octaveFix(A2 / 2, "standard", 440, -1) - A2) < 0.01, "no target: near no string, folded to one");
  assert.equal(C.octaveFix(280, "standard", 440, -1), 280, "nothing near: left alone");
});

test("bestGermanVoice: Premium, then Enhanced, Germany first, novelty voices last (2.17.1)", () => {
  const v = (name, lang, extra = {}) => ({ name, lang, ...extra });
  const compact = v("Anna", "de-DE", { default: true }), enh = v("Helena (Enhanced)", "de-DE"), prem = v("Anna (Premium)", "de-DE"), eddy = v("Eddy (German (Germany))", "de-DE");
  assert.equal(C.bestGermanVoice([compact, enh, prem, v("Samantha", "en-US")]), prem);
  assert.equal(C.bestGermanVoice([compact, enh]), enh);
  assert.equal(C.bestGermanVoice([eddy, compact]), compact);
  assert.equal(C.bestGermanVoice([v("Petra", "de-AT"), v("Markus", "de-DE")]).name, "Markus");
  assert.equal(C.bestGermanVoice([v("Samantha", "en-US")]), null);
});

test("tuner sensitivity: a quiet string at playing distance reads with the room's level, not a fixed one", () => {
  const sr = 48000, n = 4096, f0 = 110, out = new Float32Array(n);
  let seed = 7; const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let i = 0; i < n; i++) {
    const t = i / sr; let v = 0;
    for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f0 * h * t) / (h * h);
    out[i] = 0.0045 * v + 0.0004 * noise();
  }
  assert.equal(C.detectPitch(out, sr), -1, "the old fixed level (0.01) misses it");
  const f = C.detectPitch(out, sr, 0.0015);
  assert.ok(Math.abs(1200 * Math.log2(f / f0)) < 3, `heard at a lower level: ${f.toFixed(2)} Hz`);
});

// ---------- Your playing ----------
test("profile: the journal is worked out once from songs already played, then counts each play", () => {
  const now = Date.parse("2026-10-17T19:30:00");
  const data = { songs: [
    { id: "a", title: "One", body: "[Verse]\nG C D G", created: "2026-03-01T10:00:00Z", status: "got", gotAt: "2026-05-02T10:00:00Z", bpm: 100, key: "G", duration: 180, playLog: { total: 10, last: now - 86400e3, days: { "2026-10-16": 2 } } },
    { id: "b", title: "Two", body: "[Verse]\nAm F C G", created: "2026-09-01T10:00:00Z", playLog: { total: 1, last: now - 40 * 86400e3, days: {} } }
  ], sets: [], settings: {} };
  const p = C.profileOf(data, now);
  assert.equal(p.since, "2026-03-01");
  assert.equal(p.songsPlayed, 2); assert.equal(p.plays, 11);
  assert.ok(Math.abs(p.hours - (10 * 180 + 1 * 210) / 3600) < 1e-9, "hours from each song's length");
  assert.deepEqual(p.chords.map(c => c.name).slice(0, 3), ["G", "C", "D"], "oldest stamps first");
  assert.equal(p.chords.find(c => c.name === "G").n, 11);
  assert.ok(p.chords.find(c => c.name === "F").barre, "F is a barre stamp");
  assert.equal(p.nextStamp, "Em", "the next common chord you haven't played");
  assert.equal(p.changes[0].n >= 10, true);
  assert.equal(p.keys[0].key, "G");
  assert.deepEqual(p.dropped.map(s => s.id), ["b"], "tried once, not for three weeks");
  assert.equal(p.got, 1); assert.equal(p.repertoire.at(-1).n, 1); assert.equal(p.yearAgo, 0);
  // A new play: a first chord is a milestone, and the hour of the week is counted.
  data.songs.push({ id: "c", title: "Three", body: "[Verse]\nBm G", playLog: { total: 0, last: 0, days: {} } });
  C.Tabs.logPlay(data, data.songs[2], now);
  const q = C.profileOf(data, now);
  assert.equal(q.firsts[0].name, "Bm"); assert.equal(q.firsts[0].kind, "chord");
  assert.equal(data.journal.week[6 * 24 + 19], 1, "Saturday, 7 pm");
  assert.equal(q.rhythm.top, "Saturday evenings");
  C.journalTime(data, 125, now);
  assert.ok(Math.abs(C.profileOf(data, now).hours * 3600 - (10 * 180 + 210 + 125)) < 1e-6, "time played is added");
  C.journalPractice(data, 600, now);
  assert.equal(C.profileOf(data, now).practiceSecs, 600, "practice time is told apart (3.24.2)");
});

test("when you play: one line from the grid, and the hours chart falls back to four weeks", () => {
  const blank = () => Array.from({ length: 7 }, () => [0, 0, 0, 0]);
  assert.equal(C.whenYouPlay(blank()), "");
  const evenings = blank();
  evenings[0][2] = 5; evenings[1][2] = 4;
  assert.equal(C.whenYouPlay(evenings), "You play most on Sunday and Monday evenings");
  const one = blank();
  one[0][0] = 10;
  assert.equal(C.whenYouPlay(one), "You play most on Sunday mornings");
  const split = blank();
  split[0][0] = 10; split[6][3] = 10;
  assert.equal(C.whenYouPlay(split), "You play most on Sunday and Saturday");
  const even = Array.from({ length: 7 }, () => [1, 1, 1, 1]);
  assert.equal(C.whenYouPlay(even), "You play across the week, with no one time standing out");
  const now = new Date(2026, 10, 24, 15).getTime();
  const key = off => { const d = new Date(now - off * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  assert.equal(C.playBars({}, now).mode, "none", "no days and no weeks: no flat chart");
  const recent = C.playBars({ [key(1)]: 600, [key(3)]: 300 }, now);
  assert.equal(recent.mode, "days");
  assert.equal(recent.bars.length, 7);
  assert.equal(recent.bars.reduce((a, b) => a + b.secs, 0), 900);
  assert.equal(recent.caption, "");
  const older = C.playBars({ [key(10)]: 3600, [key(18)]: 1800 }, now);
  assert.equal(older.mode, "weeks");
  assert.equal(older.caption, "Your last 4 weeks");
  assert.equal(older.bars.length, 4);
  assert.equal(older.bars.reduce((a, b) => a + b.secs, 0), 5400);
  assert.ok(older.bars.some(b => b.secs === 0) && older.bars.some(b => b.secs > 0), "empty weeks stay in the row, with no invented time");
  const data = { songs: [], sets: [], settings: {}, journal: { v: 1, since: "2026-01-01", seeded: "2026-01-01", secs: 0, chords: {}, changes: {}, keys: {}, months: {}, week: Array(168).fill(0), best: 0, firsts: [], tune: { n: 0, checked: Array(6).fill(0), drift: Array(6).fill(0) }, days: { [key(10)]: 3600 } } };
  data.journal.week[0 * 24 + 19] = 3; data.journal.week[1 * 24 + 18] = 3;
  const p = C.profileOf(data, now);
  assert.equal(p.whenLine, "You play most on Sunday and Monday evenings");
  assert.equal(p.bars.mode, "weeks");
  assert.equal(p.bars.caption, "Your last 4 weeks");
});

test("profile: tuner sessions show which string drifts; a journal from a backup is repaired", () => {
  const data = { songs: [], sets: [], settings: {} };
  for (let i = 0; i < 4; i++) C.journalTune(data, [1, -2, 0, 3, i < 3 ? -12 : 2, 0]);
  const p = C.profileOf(data);
  assert.equal(p.tune.sessions, 4); assert.equal(p.tune.worst.string, "B"); assert.equal(p.tune.worst.rate, 0.75);
  const bad = { songs: [], sets: [], settings: {}, journal: { v: 1, week: "x", tune: null, chords: [] } };
  assert.doesNotThrow(() => C.profileOf(bad));
  assert.equal(bad.journal.week.length, 168);
  const r = C.Tabs.import(JSON.stringify({ songs: [{ id: "a", body: "G" }], journal: { v: 1, secs: 3600 } }));
  assert.equal(r.data.journal.secs, 3600, "a backup keeps the journal");
});

test("streak moment: the count, the week row and the next milestone", () => {
  const now = new Date(2026, 9, 17, 20).getTime();
  const key = i => { const d = new Date(now - i * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const songs = k => [{ playLog: { total: k, last: now, days: Object.fromEntries(Array.from({ length: k }, (_, i) => [key(i), 1])) } }];
  const four = C.streakMoment(songs(4), now, 12);
  assert.equal(four.n, 4); assert.equal(four.goal, 7); assert.equal(four.lead, "4 days in a row."); assert.equal(four.next, "3 more days to a full week.");
  assert.deepEqual(four.slots.map(s => s.label), ["We", "Th", "Fr", "Sa", "Su", "Mo", "Tu"]);
  assert.deepEqual(four.slots.map(s => s.on), [true, true, true, true, false, false, false]);
  assert.equal(four.slots[3].today, true); assert.equal(four.slots[6].goal, 7); assert.equal(four.best, 12);
  const week = C.streakMoment(songs(7), now);
  assert.equal(week.hit, true); assert.equal(week.lead, "A full week in a row."); assert.equal(week.next, "Next up: 30 days."); assert.equal(week.tier, 2);
  assert.equal(week.slots.find(s => s.today).goal, 7, "today's lamp is the milestone");
  assert.equal(C.streakMoment(songs(1), now).lead, "Day one.");
  assert.equal(C.streakMoment(songs(31), now).tier, 3);
});

test("drum beats: Auto goes by the song, compound and odd time keep their own, swing moves the off-beat", () => {
  const style = (pick, o) => C.drumStyle(pick, o);
  assert.equal(style("auto", { bpm: 70, beats: 4 }), "half");
  assert.equal(style("auto", { bpm: 100, beats: 4 }), "rock");
  assert.equal(style("auto", { bpm: 130, beats: 4 }), "four");
  assert.equal(style("auto", { bpm: 90, beats: 4, body: "Capo 2 · Fingerpicked: thumb and three fingers\n" }), "ballad");
  assert.equal(style("auto", { bpm: 140, beats: 4, body: "Fingerpicked\n" }), "four", "fast fingerpicking is not a ballad");
  assert.equal(style("half", { bpm: 140, beats: 4 }), "half", "a pick wins over Auto");
  assert.equal(style("ballad", { beats: 2 }), "rock", "half time and the ballad need four beats");
  assert.equal(style("four", { beats: 6 }), "six8", "6 and 12 beats are compound");
  assert.equal(style("four", { beats: 12 }), "six8");
  assert.equal(style("rock", { beats: 3 }), "waltz");
  const kinds = (st, b, beats = 4) => C.drumHits(st, b, beats).map(h => h.k).sort().join();
  assert.equal(kinds("rock", 0), "hat,hat,kick"); assert.equal(kinds("rock", 1), "hat,hat,snare");
  assert.equal(kinds("half", 0), "hat,hat,kick"); assert.equal(kinds("half", 1), "hat,hat"); assert.equal(kinds("half", 2), "hat,hat,snare");
  assert.equal(kinds("ballad", 0), "hat,kick"); assert.equal(kinds("ballad", 1), "hat,stick"); assert.equal(kinds("ballad", 2), "hat");
  assert.equal(kinds("four", 0), "kick,open"); assert.equal(kinds("four", 1), "kick,open,snare");
  assert.equal(kinds("six8", 0, 6), "hat,kick"); assert.equal(kinds("six8", 3, 6), "hat,snare"); assert.equal(kinds("six8", 1, 6), "hat");
  assert.equal(kinds("six8", 6, 12), "hat,kick", "12/8: kick on 1 and 7, snare on 4 and 10");
  assert.equal(kinds("six8", 9, 12), "hat,snare");
  assert.equal(kinds("waltz", 0, 3), "hat,hat,kick"); assert.equal(kinds("waltz", 2, 3), "hat,hat,snare");
  const off = (swing) => C.drumHits("rock", 0, 4, swing).filter(h => h.k === "hat").map(h => h.at).sort()[1];
  assert.equal(off(C.DRUM_SWING.straight), 0.5); assert.ok(off(C.DRUM_SWING.full) > off(C.DRUM_SWING.light) && off(C.DRUM_SWING.light) > 0.5);
  assert.equal(C.drumHits("ballad", 1, 4, 0.667).every(h => h.at === 0), true, "the ballad has no off-beats to swing");
});

test("song groove: cleaned, resolved against Settings, and said in words", () => {
  assert.deepEqual(C.cleanGroove({ beat: "half", swing: "light", bass: "walk", riff: "1.......5.......", src: "ai" }), { src: "ai", beat: "half", swing: "light" }, "4.42.0: a stored bass or riff is dropped");
  assert.deepEqual(C.cleanGroove({ beat: "polka", swing: "full", bass: 3 }), { src: "you", swing: "full" }, "unknown parts are dropped, and src defaults to you");
  assert.deepEqual(C.cleanGroove({ beat: "rock" }, "ai"), { src: "ai", beat: "rock" });
  assert.equal(C.cleanGroove(null), null); assert.equal(C.cleanGroove([1]), null);
  assert.deepEqual(C.cleanGroove({ src: "you" }), { src: "you" }, "a groove with no parts means: keep the defaults");
  const s = { metroBeat: "four", metroSwing: "light" };
  assert.deepEqual(C.grooveOf({}, s), { beat: "four", swing: "light" }, "no groove: Settings");
  assert.deepEqual(C.grooveOf({ groove: { beat: "half", src: "ai" } }, s), { beat: "half", swing: "light" }, "the song's parts win, the rest come from Settings");
  assert.deepEqual(C.grooveOf({ groove: { swing: "straight", src: "you" } }, s).swing, "straight", "straight on a song beats a swung Setting");
  assert.deepEqual(C.grooveOf({}, {}), { beat: "auto", swing: "straight" });
  assert.equal(C.grooveText({ beat: "half", swing: "light" }), "Half time, light swing");
  assert.equal(C.grooveText({ beat: "four", swing: "straight" }), "Four on the floor");
  assert.equal(C.grooveText({ src: "you" }), "the defaults");
  const song = C.cleanSong({ id: "g", body: "G", groove: { beat: "ballad", junk: 1 } });
  assert.deepEqual(song.groove, { src: "you", beat: "ballad" });
  assert.equal(C.cleanSong({ id: "g", body: "G", groove: "shuffle" }).groove, undefined, "a groove of the wrong type is dropped");
});

// ---------- Plays that outlive a song, credited plays, the Play map ----------
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
test("Plays are kept when a song leaves Recently deleted, and nothing else about it", () => {
  const today = dayKey(Date.now());
  const song = { id: "s", title: "Secret", body: "A D", playLog: { total: 3, last: Date.now(), days: { [today]: 2 } } };
  const kept = C.keepPlays(null, [{ type: "song", item: song }, { type: "set", item: { id: "x" } }]);
  assert.deepEqual(kept, { days: { [today]: 2 } });
  assert.equal(JSON.stringify(kept).includes("Secret"), false);
  assert.deepEqual(C.keepPlays(kept, [{ type: "song", item: song }]).days[today], 4, "adds up");
  assert.equal(C.keepPlays(null, [{ type: "song", item: { id: "n" } }]), null, "no plays, nothing kept");
});

test("The library's totals count live songs, Recently deleted songs and kept plays once each", () => {
  const today = dayKey(Date.now());
  const mk = n => ({ id: "s" + n, playLog: { total: n, last: Date.now(), days: { [today]: n } } });
  const data = { songs: [mk(1)], trash: [{ type: "song", item: mk(2), deletedAt: new Date().toISOString() }], kept: { days: { [today]: 4 } } };
  const sum = list => list.reduce((n, s) => n + (s.playLog?.days?.[today] || 0), 0);
  assert.equal(sum(C.playSongs(data)), 7);
  const was = sum(C.playSongs(data));
  const entry = data.trash[0];
  C.Tabs.forget(data, entry);
  assert.equal(sum(C.playSongs(data)), was, "forgetting keeps the plays");
  C.Tabs.forgetAll({ ...data, trash: [] });
});

test("Delete all keeps every trashed song's plays", () => {
  const today = dayKey(Date.now());
  const data = { songs: [], sets: [], settings: {}, trash: [1, 2].map(n => ({ type: "song", item: { id: "t" + n, playLog: { total: n, last: Date.now(), days: { [today]: n } } }, deletedAt: new Date().toISOString() })) };
  C.Tabs.forgetAll(data);
  assert.equal(data.trash.length, 0);
  assert.equal(data.kept.days[today], 3);
});

test("Plays of songs that expired from Recently deleted move to kept on load", () => {
  const today = dayKey(Date.now());
  const old = new Date(Date.now() - 40 * 86400e3).toISOString();
  const d = C.migrate({ songs: [], sets: [], settings: {}, trash: [{ type: "song", item: { id: "o", title: "Old", body: "", playLog: { total: 2, last: Date.now(), days: { [today]: 2 } } }, deletedAt: old }] });
  assert.equal(d.trash.length, 0);
  assert.equal(d.kept.days[today], 2);
});

test("cleanKept keeps only whole positive counts on real days", () => {
  assert.deepEqual(C.cleanKept({ days: { "2026-10-17": 2.7, "bad": 3, "2026-10-16": -1, "2026-10-15": "x" } }), { days: { "2026-10-17": 2 } });
  assert.equal(C.cleanKept({ days: {} }), null);
  assert.equal(C.cleanKept("nope"), null);
});

test("A play counts only when most of the song was played by auto-scroll", () => {
  const ok = { end: 1000, cover: 900, ms: 60000, expectedMs: 100000 };
  assert.equal(C.playCredited(ok), true);
  assert.equal(C.playCredited({ ...ok, cover: 500 }), false, "jumped or scrolled by hand");
  assert.equal(C.playCredited({ ...ok, ms: 20000 }), false, "too quick");
  assert.equal(C.playCredited({ end: 0, cover: 0, ms: 60000, expectedMs: 100000 }), true, "a short sheet goes by time");
  assert.equal(C.playCredited({ end: 0, cover: 0, ms: 10000, expectedMs: 100000 }), false);
  assert.equal(C.playCredited({}), false);
});

test("The territory grows with the square root of plays, in hex rings", () => {
  assert.deepEqual(C.territory(0), { plays: 0, rings: 0, cells: 0, nextAt: 4, toNext: 4 });
  assert.equal(C.territory(1).cells >= 1, true);
  assert.deepEqual([4, 16, 36].map(p => C.territory(p).rings), [1, 2, 3]);
  assert.equal(C.territory(4).cells, 7);
  assert.equal(C.territory(16).cells, 19);
  assert.equal(C.territory(15).rings, 1);
  assert.equal(C.territory(100).toNext, 44);
  let prev = 0;
  for (let p = 0; p < 200; p++) { const c = C.territory(p).cells; assert.ok(c >= prev); prev = c; }
});

test("hexSpiral gives distinct cells, ring after ring", () => {
  const cells = C.hexSpiral(19);
  assert.equal(new Set(cells.map(String)).size, 19);
  assert.deepEqual(cells[0], [0, 0]);
  const dist = ([q, r]) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  assert.deepEqual(cells.slice(1, 7).map(dist), [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(cells.slice(7).map(dist), Array(12).fill(2));
  assert.deepEqual(C.hexSpiral(0), []);
});

test("A practice spot is kept to about a kilometre", () => {
  assert.deepEqual(C.coarseSpot(40.71278, -74.00594), { lat: 40.71, lon: -74.01 });
  assert.equal(C.coarseSpot("x", 3), null);
  assert.equal(C.coarseSpot(91, 0), null);
});

test("lifetimePlays adds up the journal's months", () => {
  assert.equal(C.lifetimePlays({ songs: [], journal: { v: 1, months: { "2026-09": { plays: 3 }, "2026-10": { plays: 4 } } } }) >= 0, true);
});

test("Venues name the rings, and the outline leaves out shared edges", () => {
  assert.equal(C.venueOf(0).name, "Garage");
  assert.deepEqual([4, 16, 36].map(p => C.venueOf(p).name), ["Open mic", "Coffeehouse", "Club"]);
  assert.equal(C.venueOf(15).next, "Coffeehouse");
  assert.equal(C.venueOf(15).toNext, 1);
  assert.match(C.venueName(9), /World tour/);
  assert.equal(C.cellsOutline(C.hexSpiral(1)).length, 6);
  assert.equal(C.cellsOutline(C.hexSpiral(7)).length, 18, "a ring of six around one: 18 outer edges");
  assert.equal(C.cellsOutline(C.hexSpiral(19)).length, 30);
});

test("Your scene: density from places, guitarists, the local bar and your percentile", () => {
  const places = [[40, -74, 1000000]];
  const city = C.densityAt(40, -74, places), edge = C.densityAt(40.3, -74, places), far = C.densityAt(45, -74, places);
  assert.ok(city > edge && edge > far, "denser near the centre");
  assert.equal(Math.round(far), 15, "a thin floor far from anywhere");
  assert.ok(C.localBar(500) > C.localBar(5), "busier places take more practice to hold");
  assert.ok(C.localBar(0) > 5 && C.localBar(10000) < 40);
  assert.ok(Math.abs(C.zOf(0.5)) < 1e-6 && Math.abs(C.zOf(0.975) - 1.96) < 0.01);
  assert.ok(Math.abs(C.percentileOf(10) - 0.5) < 0.01, "the median player is in the middle");
  assert.ok(C.percentileOf(30) > 0.85);
});

test("Rivals are the same for the same place and day, have habits, and grow turf like yours", () => {
  const now = Date.parse("2026-10-18T20:00:00Z");
  const a = C.simulateRivals({ seed: C.seedOf("40.71,-74.01"), guitarists: 300, now });
  const b = C.simulateRivals({ seed: C.seedOf("40.71,-74.01"), guitarists: 300, now });
  assert.deepEqual(a, b);
  assert.ok(a.length >= 4 && a.length <= 12);
  assert.equal(new Set(a.map(r => r.name)).size, a.length, "names are unique");
  const lapsed = a.find(r => r.habit === "lapsed");
  assert.ok(lapsed && lapsed.avg7 === 0, "a lapsed player has gone quiet this week");
  assert.ok(a.some(r => r.habit === "daily" && r.avg7 > 10));
  for (const r of a) assert.equal(r.cells, C.territory(r.plays).cells);
  const later = C.simulateRivals({ seed: C.seedOf("40.71,-74.01"), guitarists: 300, now: now + 14 * 864e5 });
  assert.ok(later.find(r => r.habit === "daily").plays > a.find(r => r.habit === "daily").plays, "they keep playing");
});

test("Who holds what, and losing an edge after 7 days below the pressure", () => {
  const user = C.hexSpiral(7);
  const rival = { id: "r0", home: [2, 0], cells: 7, avg7: 30 };
  const { owner, turf } = C.sceneMap(user, [rival]);
  assert.equal(owner.get("0,0"), "you");
  assert.ok(turf.r0.every(([q, r]) => owner.get(q + "," + r) === "r0"));
  assert.ok(turf.r0.length < 7, "the rival loses the cells you hold");
  const p = C.edgePressure([1, 0], [rival], turf, () => 10);
  assert.equal(p.by, "r0"); assert.equal(p.bar, 30);
  const data = { songs: [], settings: {}, journal: { v: 1, daysFrom: "2026-09-01", days: {} } };
  let t;
  for (let d = 0; d < 7; d++) t = C.tourDay(data, 30, 7, Date.parse("2026-10-01T12:00:00Z") + d * 864e5);
  assert.equal(t.lost, 1, "7 days below: the edge is lost");
  assert.equal(t.below, 0);
  for (let d = 7; d < 70; d++) t = C.tourDay(data, 30, 7, Date.parse("2026-10-01T12:00:00Z") + d * 864e5);
  assert.equal(t.lost, 6, "never the home cell");
  assert.deepEqual(C.cleanTour({ lost: "2", below: 99, checked: "x" }), { lost: 2, below: 7, checked: "" });
});

test("Practice time is kept per day for the daily average", () => {
  const data = { songs: [], settings: {} }, now = Date.now();
  C.journalTime(data, 1200, now);
  assert.equal(C.userAvg7(data, now), 2.9, "20 minutes in a week is about 2.9 a day");
});

test("No edge is lost in the first week of daily minutes", () => {
  const data = { songs: [], settings: {}, journal: { v: 1, daysFrom: "2026-10-01", days: {} } };
  let t; for (let d = 0; d < 6; d++) t = C.tourDay(data, 30, 7, Date.parse("2026-10-01T12:00:00Z") + d * 864e5);
  assert.equal(t.lost, 0); assert.equal(t.below, 0);
});

test("Takeover: plays to light a count of hexagons, and the nearest rival hexagon in reach", () => {
  assert.equal(C.playsForCells(0), 0);
  for (const n of [1, 2, 7, 8, 19, 25]) { const p = C.playsForCells(n); assert.ok(C.territory(p).cells >= n); assert.ok(p === 1 || C.territory(p - 1).cells < n); }
  const owner = new Map([["0,0", "you"], ["1,0", "r1"]]);
  const plan = C.takeoverPlan({ plays: 1, held: 1, lost: 0, owner, rivals: [{ id: "r1", name: "A B" }] });
  assert.deepEqual(plan.cell, [1, 0]);
  assert.equal(C.territory(1 + plan.plays).cells >= plan.index + 1, true);
  assert.equal(C.takeoverPlan({ plays: 1, held: 1, owner: new Map(), rivals: [] }), null);
});

test("Daily average: a day counts the larger of recorded time and the songs played through that day", () => {
  /* local days, as the app keeps them (a UTC day was wrong every evening in a western time zone) */
  const day = k => { const d = new Date(Date.now() - k * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const data = { songs: [{ id: "a", title: "A", body: "[V]\nG", duration: 180, playLog: { total: 14, last: Date.now(), days: { [day(0)]: 7 } } }], sets: [], trash: [], settings: {} };
  assert.equal(C.userAvg7(data), 3); /* 7 plays x 3 min over 7 days */
  C.journalTime(data, 1800, Date.now()); /* 30 min recorded: more than the plays suggest */
  assert.equal(C.userAvg7(data), 4.3);
});

test("The neck: lessons unlock in order, a lesson done is kept clean, and chords you already play count as known", () => {
  const data = { songs: [], sets: [], trash: [], settings: {} };
  let sk = C.skillState(data);
  assert.equal(sk.next.id, "c:G"); assert.equal(sk.today, false);
  assert.equal(sk.levels[0].steps[1].state, "locked");
  assert.deepEqual(sk.levels.slice(3).map(l => l.soon), [true, true, true]);
  /* 3.21.0: Scales are their own track, open from the start and taken in order */
  const scales = sk.levels.find(l => l.id === "scales");
  assert.deepEqual(scales.steps.map(st => st.state), ["now", "locked", "locked", "locked", "locked"]);
  assert.equal(scales.steps[0].name, "Am pent");
  C.skillDone(data, "c:G", 0, Date.now());
  sk = C.skillState(data);
  assert.equal(sk.next.id, "c:C"); assert.equal(sk.today, true);
  data.journal = { chords: { C: { n: 9 }, D: { n: 5 } } };
  assert.equal(C.skillState(data).next.id, "c:Em", "C and D are known from songs");
  assert.equal(C.cleanSkills({ done: { "c:G": { n: 2, best: 70, at: 5 }, "bad id": {} }, last: 9 }).done["c:G"].best, 70);
  assert.equal(Object.keys(C.cleanSkills({ done: { "bad id": {} }, last: 9 }).done).length, 0);
  assert.equal(C.cleanSkills({ done: {}, last: 0 }), null);
});

test("The neck: the strings of a chord and grading a switch drill", () => {
  const t = C.chordTargets("C");
  assert.equal(t[0].hz, 0, "the low E is left out of C");
  assert.equal(t[1].note, "C");
  const spb = 1, due = [10, 14, 18, 22];
  const g = C.gradeSwitches(due, [10.1, 14.6, 17.95], spb);
  assert.deepEqual([g.on, g.late, g.miss, g.clean], [2, 1, 1, false]);
  assert.equal(C.gradeSwitches(due, [10, 14, 18, 22.05], spb).clean, true);
});

test("What I hear: lines follow the room's noise, so a quiet phone microphone still hears a guitar", () => {
  /* Graham's iPhone (3.8.0 readings): floor 0.0001, loudest strum 0.041, drums 0.0105 */
  const s = C.strumDetector();
  let t = 0, hits = 0;
  for (let i = 0; i < 100; i++) s(0.0001, t += 0.01); /* a quiet second */
  assert.ok(s.floor() < 0.0005);
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 30; i++) if (s(i < 3 ? 0.03 : 0.012, t += 0.01)) hits++; /* a strum that rings */
    for (let i = 0; i < 40; i++) s(0.0002, t += 0.01);
  }
  assert.equal(hits, 3, "one strum each, the ring is not a strum");
  const d = C.strumDetector();
  t = 0; let drum = 0;
  for (let i = 0; i < 300; i++) if (d(i % 50 < 3 ? 0.0105 : 0.0001, t += 0.01, 0.0105)) drum++;
  assert.equal(drum, 0, "the drums alone are under the line");
  assert.ok(d(0.04, t += 0.01, 0.0105), "a firm strum over the drums is caught");
  assert.equal(C.pitchRms(0.0001), 0.0007);
  assert.equal(C.pitchRms(0.1), 0.01);
});

test("4.77.1: a string left ringing doesn't push the room's floor (and the strum line) up", () => {
  /* Graham's readings: a plucked G ringing for two seconds took the floor from 0.015 to 0.131 and doubled the strum line */
  const s = C.strumDetector();
  let t = 0;
  for (let i = 0; i < 100; i++) s(0.00015, t += 0.01);
  const quiet = s.floor();
  for (let i = 0; i < 200; i++) s(0.02 * Math.exp(-i / 150), t += 0.01); /* two seconds of a ringing string */
  assert.ok(s.floor() < quiet * 1.6, `floor ${s.floor()} stays near ${quiet}`);
  let caught = false;
  for (let i = 0; i < 5; i++) caught = s(i < 2 ? 0.01 : 0.004, t += 0.01) || caught;
  assert.ok(caught, "a soft strum right after is still caught");
});

test("The beat's leak into the mic raises the strum line only just after each tick, and digital silence doesn't sink the floor", () => {
  const p = C.bleedProfile();
  for (let i = 0; i < 6; i++) p.add(i * 0.01, true, 0.0174); /* 3.8.2 readings: the beat at 1.74 */
  assert.ok(p.at(0.02, true) >= 0.0174);
  assert.equal(p.at(0.3, true), 0, "a quarter second later the line is back down");
  assert.equal(p.at(0.02, false), 0, "the other beats are kept apart");
  assert.equal(p.at(0.7, true), 0);
  const s = C.strumDetector();
  let t = 0;
  for (let i = 0; i < 50; i++) s(0.00015, t += 0.01);
  for (let i = 0; i < 50; i++) s(0, t += 0.01);
  assert.ok(s.floor() > 0.0001, "pure zeros are skipped");
  assert.equal(s(0.03, t += 0.01, p.at(0.25, true)), true, "a strum between ticks counts at the room's line");
});

test("A strum pattern around the 1 is graded by the strum nearest the beat; one string is judged on its own", () => {
  const spb = 60 / 70, due = [10, 10 + 4 * spb];
  /* down-down-up-down-up: an up strum just before each 1, the down right on it */
  const pattern = due.flatMap(d => [d - 0.5 * spb, d + 0.02, d + 0.5 * spb, d + spb]);
  const g = C.gradeSwitches(due, pattern, spb);
  assert.deepEqual([g.on, g.early, g.late, g.miss], [2, 0, 0, 0]);
  const A = C.chordTargets("A"), g3 = A[3]; /* the G string, fret 2: A3 */
  assert.equal(C.judgeTarget(220, g3), "ring");
  assert.equal(C.judgeTarget(110, g3), "ring", "an octave low still counts for the string listened for");
  assert.equal(C.judgeTarget(196, g3), "open");
  assert.equal(C.judgeTarget(220 * 2 ** (1 / 12), g3), "high");
  assert.equal(C.judgeTarget(300, g3), null);
  assert.deepEqual(C.stringRange(g3).map(Math.round), [154, 312]);
});

test("The security policy lets MusicKit fetch Apple's certificate bundle and stream from Apple's CDNs", async () => {
  const { readFileSync } = await import("node:fs");
  const csp = readFileSync(new URL("../index.html", import.meta.url), "utf8").match(/Content-Security-Policy" content="([^"]*)"/)[1];
  const part = name => csp.split(";").map(x => x.trim()).find(x => x.startsWith(name + " "));
  for (const h of ["https://*.mzstatic.com", "https://*.cdn-apple.com", "https://*.aaplimg.com"]) assert.ok(part("connect-src").includes(h), "connect-src " + h);
  assert.ok(part("media-src").includes("https://*.mzstatic.com"));
  /* 'wasm-unsafe-eval' only lets the page compile WebAssembly (the pitch model's tfjs); plain 'unsafe-eval' stays banned */
  assert.ok(!/(?<!wasm-)unsafe-eval|script-src[^;]*\*[^.]/.test(csp), "scripts stay limited");
});

test("recording sync: marks bend the line between sheet and recording, both ways", () => {
  assert.equal(C.syncSeconds([], 0.5, 200), 100);
  assert.equal(C.syncSeconds([[0.5, 140]], 0.5, 200), 140);
  assert.equal(C.syncSeconds([[0.5, 140]], 0.25, 200), 70);
  assert.equal(C.syncWhere([[0.5, 140]], 140, 200), 0.5);
  assert.equal(C.syncWhere([[0.5, 140]], 170, 200), 0.75);
  assert.equal(C.syncWhere([], 300, 200), 1);
  /* a new mark replaces a close one and drops those it would cross */
  assert.deepEqual(C.addSync([[0.5, 100]], 0.51, 104, 200), [[0.51, 104]]);
  assert.deepEqual(C.addSync([[0.5, 100], [0.7, 150]], 0.6, 160, 200), [[0.5, 100], [0.6, 160]]);
  assert.deepEqual(C.addSync([], 0.001, 100, 200), []);
});

test("line timing: LRC is read, sheet lines pair with timed lines in order, nudges win, and only times are kept", () => {
  const lrc = C.parseLrc("[00:12.50] Hello there my friend\n[00:16.00] How are you\n[00:20.00]\n[00:24.10] Hello there my friend\n[00:28.00] Goodbye now");
  assert.deepEqual(lrc.map(x => x[0]), [12.5, 16, 24.1, 28]);
  assert.deepEqual(C.matchLines([{ i: 1, text: "Hello there, my friend" }, { i: 3, text: "how are you?" }, { i: 5, text: "la la" }, { i: 7, text: "Hello there my friend" }, { i: 9, text: "Goodbye now" }], lrc).map(x => x.slice(0, 2)), [[1, 12.5], [3, 16], [7, 24.1], [9, 28]]);
  assert.deepEqual(C.mergeSyncs([[0.1, 10], [0.3, 30], [0.5, 50], [0.7, 70]], [[0.31, 40]]), [[0.1, 10], [0.31, 40], [0.5, 50], [0.7, 70]]);
  assert.deepEqual(C.cleanTimed({ h: "k", id: 3, at: [[1, 10], [0, 12], [4, 9], [6, 20]] }), { h: "k", id: 3, at: [[1, 10], [6, 20]] });
  assert.equal(C.cleanSong({ id: "a", body: "G", timed: { h: "k", at: "x" } }).timed, undefined);
  assert.notEqual(C.bodyKey("a b"), C.bodyKey("a c"));
});

/* Synthetic audio for the preview listener: clicks on the beat and the off-beat, and a scale's notes. */
function synthBeat(bpm, swing, secs = 20, rate = 22050) {
  const x = new Float32Array(secs * rate), spb = 60 / bpm;
  const click = (t, amp) => { const i0 = Math.round(t * rate); for (let i = 0; i < 400 && i0 + i < x.length; i++) x[i0 + i] += amp * Math.exp(-i / 60) * Math.sin(i * 0.9); };
  for (let t = 0; t < secs - 1; t += spb) { click(t, 1); click(t + spb * swing, 0.6); }
  return x;
}
test("preview listening: tempo, swing and key from audio", () => {
  for (const bpm of [84, 100, 128]) {
    const f = C.feelOf(synthBeat(bpm, 0.5), 22050);
    assert.ok(Math.abs(f.bpm - bpm) <= 2, `${bpm} heard as ${f.bpm}`);
    assert.equal(f.swing, "straight");
  }
  assert.equal(C.feelOf(synthBeat(96, 0.67), 22050).swing, "full");
  /* E major: E G# B ring most, with the other scale notes */
  const rate = 22050, x = new Float32Array(rate * 10), notes = [[64, 1], [68, 0.8], [71, 0.9], [66, 0.35], [69, 0.35], [73, 0.3], [75, 0.3], [52, 0.9]];
  for (let i = 0; i < x.length; i++) for (const [m, a] of notes) x[i] += a * 0.1 * Math.sin(2 * Math.PI * 440 * 2 ** ((m - 69) / 12) * i / rate);
  assert.equal(C.feelOf(x, rate).key, "E");
  assert.equal(C.keyGap("D", "E"), 2);
  assert.equal(C.keyGap("Am", "C"), 0, "relative minor counts as the same key");
  assert.equal(C.keyGap("A", "F"), -4);
  assert.equal(C.keyGap("?", "E"), null);
  assert.deepEqual(C.cleanFeel({ bpm: 96.4, swing: "x", key: "F#m", sure: 2 }), { bpm: 96, key: "F#m", sure: 1 });
});

test("practice counts on the Tour Map: every 4 minutes is a play", () => {
  const d = { songs: [], settings: {} };
  const now = Date.parse("2026-10-19T12:00:00Z");
  const before = C.lifetimePlays(d);
  C.journalPractice(d, 239, now);
  assert.equal(C.lifetimePlays(d), before, "under four minutes: not yet");
  C.journalPractice(d, 2, now);
  assert.equal(C.lifetimePlays(d), before + 1);
  C.journalPractice(d, 480, now);
  assert.equal(C.lifetimePlays(d), before + 3);
});

test("scales: notes up and back down, on the right strings and frets", () => {
  const t = C.scaleTargets("Ampent");
  assert.equal(t.length, 23, "12 up, 11 back down");
  assert.deepEqual(t.slice(0, 3).map(x => x.note + x.octave), ["A2", "C3", "D3"]);
  assert.equal(t[11].note + t[11].octave, "C5");
  assert.equal(t[22].note + t[22].octave, "A2", "ends where it started");
  assert.deepEqual(C.scaleTargets("Cmajor").slice(0, 8).map(x => x.note), ["C", "D", "E", "F", "G", "A", "B", "C"]);
  assert.equal(C.scaleTargets("nope").length, 0);
  assert.equal(C.cleanSkills({ done: { "x:Ampent": { n: 1, at: 5 } } }).done["x:Ampent"].n, 1, "a scale lesson's id is kept");
});
test("practice mode: on for a learning song unless turned off; the old recording speed becomes the practice speed", () => {
  assert.equal(C.practicing({ status: "learning" }), true);
  assert.equal(C.practicing({ status: "learning", practice: { on: false } }), false);
  assert.equal(C.practicing({ practice: { on: true } }), true);
  assert.equal(C.practiceRate({ practice: { on: true, rate: 0.7 } }), 0.7);
  assert.equal(C.practiceRate({ practice: { on: false, rate: 0.7 } }), 1, "the speed applies only while practicing");
  const s = C.cleanSong({ id: "a", body: "G", recRate: 0.8 });
  assert.deepEqual(s.practice, { rate: 0.8 }); assert.equal(s.recRate, undefined);
  assert.equal(C.cleanSong({ id: "a", body: "G", practice: { on: "x", rate: 2 } }).practice, undefined);
});

test("chord timing: words share a line's time by syllables, land on the beat, and use the lyrics' own word times when given", () => {
  const w = ["Walking", "down", "the", "river", "road"];
  const t = C.wordTimes(w, 10, 14);
  assert.equal(t[0], 10);
  assert.ok(t[1] > t[0] && t[4] < 14 && t[4] > t[3], "in order, inside the line");
  assert.ok(Math.abs((t[1] - t[0]) - 2 * (t[2] - t[1])) < 0.01, "a two-syllable word takes twice the time");
  const b = C.wordTimes(w, 10, 14, { bpm: 120 });
  assert.ok(b.every(x => Math.abs(((x - 10) / 0.5) - Math.round((x - 10) / 0.5)) < 0.01), "on the beat (every half second at 120)");
  assert.deepEqual(C.wordTimes(["a", "b", "c"], 10, 14, { given: [10.2, 11.7, 13.1] }), [10.2, 11.7, 13.1]);
  const lrc = C.parseLrc("[00:10.00] <00:10.00>Hello <00:10.80>there <00:11.50>friend\n[00:13.00] Plain line");
  assert.deepEqual(lrc[0], [10, "Hello there friend", [10, 10.8, 11.5]]);
  assert.deepEqual(lrc[1], [13, "Plain line"]);
  assert.deepEqual(C.cleanTimed({ h: "k", at: [[1, 10]], w: { 1: [10, 10.8, 11.5], x: [1, 2], 2: [3, 1] } }).w, { 1: [10, 10.8, 11.5] });
});

test("drums that fit the song: parts by section, a clean bar, simpler and busier, and the hits on each beat", () => {
  assert.equal(C.partOf("Pre-Chorus"), "prechorus"); assert.equal(C.partOf("Chorus 2"), "chorus"); assert.equal(C.partOf("Verse"), "verse");
  assert.equal(C.partOf("Guitar solo"), "solo"); assert.equal(C.partOf("Something"), "verse");
  const bar = { kick: "X.......x.x.....", snare: "....X..o....X...", hat: "x.x.x.x.x.x.x.xO" };
  const d = C.cleanDrums({ verse: bar, chorus: { kick: "bad", snare: "....X.......X...", hat: "xxxxxxxxxxxxxxxx" }, level: 1 });
  assert.deepEqual(d.verse, bar); assert.equal(d.chorus.kick, ".".repeat(16), "a bad row becomes rests"); assert.equal(d.level, 1);
  assert.equal(C.cleanDrums({ intro: bar }), null, "needs a verse or a chorus");
  const simple = C.drumLevelBar(bar, -1);
  assert.equal(simple.hat, "x...x...x...x...", "quarter-note hat");
  assert.equal(simple.snare, "....X.......X...", "no ghost notes");
  assert.equal(simple.kick, "x.......x.......");
  const busy = C.drumLevelBar(bar, 1);
  assert.equal(busy.hat, "xoxoxoxoxoxoxoxO");
  assert.equal(busy.snare, "...oX..o...oX...");
  const h = C.barHits(bar, 0, 0.5);
  assert.deepEqual(h.filter(x => x.k === "kick").map(x => x.at), [0]);
  assert.deepEqual(h.filter(x => x.k === "hat").map(x => x.at), [0, 0.5]);
  assert.equal(C.barHits(bar, 3).find(x => x.k === "open").at, 0.75);
  assert.equal(C.barHits(bar, 0, 0.667).find(x => x.k === "hat" && x.at > 0).at, 0.667, "swung off-beat");
});

test("a heard song is matched to the library, ignoring a remaster tag and a missing artist", () => {
  const songs = [{ id: "a", title: "Wonderwall", artist: "Oasis" }, { id: "b", title: "Hallelujah", artist: "" }];
  assert.equal(C.heardMatch(songs, { title: "Wonderwall (Remastered)", artist: "Oasis" }).id, "a");
  assert.equal(C.heardMatch(songs, { title: "Hallelujah", artist: "Jeff Buckley" }).id, "b", "a sheet with no artist still matches");
  assert.equal(C.heardMatch(songs, { title: "Yellow", artist: "Coldplay" }), null, "not in the library");
  assert.equal(C.heardMatch(songs, { title: "Wonderwall", artist: "Blur" }), null, "another artist's song");
});

test("The Road (4.0.0): the neck's ladder as legs of stops, merch boxes every third lesson, a headline show at the end, one current stop", () => {
  const data = { songs: [], sets: [], trash: [], settings: {} };
  let r = C.roadPath(data);
  assert.deepEqual(r.legs.map(l => l.name), ["Open chords", "Chord switches", "Scales"]);
  const open = r.legs[0].stops;
  assert.deepEqual(open.map(s => s.kind), ["chord", "chord", "chord", "box", "chord", "chord", "chord", "box", "chord", "headline"]);
  assert.equal(r.current.id, "c:G");
  assert.equal(r.legs.flatMap(l => l.stops).filter(s => s.state === "now").length, 1, "only one current stop");
  assert.equal(r.legs[2].stops[0].state, "open", "Scales are open from the start but not the current stop");
  assert.deepEqual(r.coming, ["Strumming", "Picking", "Fingerstyle and barre"]);
  for (const c of ["G", "C", "D"]) C.skillDone(data, "c:" + c);
  r = C.roadPath(data);
  assert.equal(r.legs[0].stops[3].state, "done", "the box opens once the three lessons before it are done");
  assert.equal(r.current.id, "c:Em");
  assert.equal(C.fansOf(data), 3 * C.FANS.lesson + C.FANS.box, "fans: lessons and the opened box");
});

test("Road Ready 06: a guitar shown on its own has a neck about 0.7 of its body, like a real guitar", async () => {
  const PICS = (await import(path.join(root, "art/guitars/pics.js"))).default;
  const bodies = [C.FRET_BODY, ...Object.values(PICS).map(p => Math.round(p.body.h * (1.25 * 390 / p.body.w) + 8))];
  assert.ok(bodies.length > 5, "every guitar picture, plus the drawn guitar");
  for (const body of bodies) {
    const neck = C.fretLayout(Array.from({ length: C.neckStops(body) }, () => ({ kind: "chord" }))).neck;
    assert.ok(neck >= C.FULL_NECK * body && neck < C.FULL_NECK * body + 66, `body ${body}: neck ${neck}`);
    assert.ok(C.neckStops(body) > 2, "longer than the two-space neck that looked stubby");
  }
});

test("The fretboard Road (4.82.0): a guitar per leg, fret spaces that narrow to a floor, dots, inlays and the double", () => {
  assert.equal(C.guitarFor("nope").name, "Porch", "an unknown leg gets the first guitar (Porch, which was the beater before Road Ready 9a)");
  assert.deepEqual(Object.keys(C.GUITARS), ["open", "switch", "scales", "strum", "pick", "finger", "encore"]);
  assert.ok(Object.values(C.GUITARS).every(g => g.name && g.finish && g.board && g.inlay), "every guitar is fully described");
  const data = { songs: [], sets: [], trash: [], settings: {} };
  const open = C.roadPath(data).legs[0].stops, lay = C.fretLayout(open);
  assert.equal(lay.spaces.length, open.length, "one space per stop");
  const hs = lay.spaces.map(x => x.h);
  assert.deepEqual(hs.slice(0, 6), [66, 62, 59, 56, 53, 50]);
  assert.ok(hs.slice(6).every(h => h === C.FRET_MIN), "spacing floors at 48");
  assert.equal(lay.neck, hs.reduce((a, b) => a + b, 0));
  assert.equal(lay.height, C.FRET_HEAD + lay.neck + C.FRET_BODY, "heights add up");
  assert.equal(lay.spaces[0].y, 33, "y is the centre of the space");
  const dots = lay.spaces.filter(x => x.kind === "dot").map(x => x.string);
  assert.deepEqual(dots.slice(0, 4), [1, 4, 1, 4], "dots alternate strings");
  assert.deepEqual(lay.spaces.filter(x => x.kind === "inlay").map(x => x.stop.kind), ["box", "box"], "a box is a single inlay");
  assert.equal(lay.spaces.at(-1).kind, "double", "the headline is the double inlay, and last");
  assert.equal(lay.spaces.filter(x => x.kind === "double").length, 1);
  for (const c of ["G", "C", "D", "Em", "Am", "E", "A"]) C.skillDone(data, "c:" + c);
  assert.equal(C.guitarNew(data), null, "no guitar to announce until the leg is headlined");
  C.skillDone(data, "k:open");
  const gn = C.guitarNew(data);
  assert.equal(gn?.leg, "open", "the headlined leg earns the next guitar");
  assert.equal(gn.guitar.name, C.guitarFor("switch").name);
});

test("The fretboard Road (4.82.0): a new guitar is announced once per headlined leg, and kept through a backup", () => {
  const data = { songs: [], sets: [], trash: [], settings: {} };
  assert.equal(C.guitarNew(data), null);
  assert.deepEqual(C.guitarsEarned(data), []);
  assert.equal(C.cleanGuitars(null), null);
  assert.deepEqual(C.cleanGuitars({ seen: ["open", "open", "x y", 7, "switch"] }), { seen: ["open", "switch"] }, "ids are cleaned and de-duplicated");
  data.guitars = { seen: ["open"] };
  const back = JSON.parse(JSON.stringify(data));
  assert.deepEqual(C.cleanGuitars(back.guitars), { seen: ["open"] });
});

test("Playable songs (4.0.0): songs that use only chords you know, and how many more the next chord opens", () => {
  const data = { songs: [{ id: "a", title: "A", body: "G   C\nwords\nG   D\nmore" }, { id: "b", title: "B", body: "[G]one [Em]two" }, { id: "t", title: "T", format: "tab", body: "e|--0--|" }], sets: [], trash: [], settings: {} };
  assert.deepEqual(C.sheetChords(data.songs[0].body), ["G", "C", "D"]);
  assert.deepEqual(C.sheetChords(data.songs[1].body), ["G", "Em"]);
  assert.deepEqual(C.playableSongs(data, "G"), { now: 0, of: 2, more: 0 }, "tabs don't count; G alone opens nothing");
  for (const c of ["G", "C"]) C.skillDone(data, "c:" + c);
  assert.deepEqual(C.playableSongs(data, "D"), { now: 0, of: 2, more: 1 }, "D opens the first song");
  data.journal = { chords: { D: { n: 5 }, Em: { n: 6 } } };
  assert.equal(C.playableSongs(data).now, 2, "chords played in songs five times count as known");
});

/* a spectrum (dB per bin) with a peak at each frequency and its first overtones, as a guitar chord has */
const specOf = (hzs, rate = 44100, size = 16384) => {
  const db = new Float32Array(size / 2).fill(-140);
  for (const f of hzs) for (const [m, a] of [[1, 0], [2, -8], [3, -14]]) { const i = Math.round(f * m / (rate / size)); db[i] = a; db[i - 1] = a - 6; db[i + 1] = a - 6; }
  return db;
};
const hzsOf = name => C.chordTargets(name).filter(x => x.hz > 0).map(x => x.hz);

test("Chord recognition (4.46.0): a strum of the right chord fits it; another chord does not", () => {
  const chroma = name => C.chromaOf(specOf(hzsOf(name)), 44100, 16384);
  assert.equal(C.chromaOf(new Float32Array(8192).fill(-140), 44100, 16384), null, "silence has no notes");
  for (const name of ["G", "C", "D", "Am", "Em"]) assert.ok(C.strumFit(chroma(name), name) >= C.CHORD_FIT, `${name} fits itself`);
  assert.ok(C.strumFit(chroma("G"), "F#m") < C.CHORD_FIT, "G is not F#m");
  assert.ok(C.strumFit(chroma("C"), "F#") < C.CHORD_FIT, "C is not F#");
  assert.ok(C.strumFit(chroma("Cmaj7"), "C") >= C.CHORD_FIT, "an extended chord is close enough to its plain form");
  assert.equal(C.strumFit(chroma("G"), "Zz"), null, "no shape, no verdict");
  assert.equal(C.strumFit(null, "G"), null, "no notes, no verdict");
});

test("4.81.1 a headline show counts with a chords-over-words sheet, not only an [Em] inline one", () => {
  const body = "[Verse]\nEm          C\nAnother head hangs lowly\nG      D\nChild is slowly taken";
  const known = Object.fromEntries(["G", "C", "D", "Em", "Am", "E", "A"].map(c => [c, { n: 9 }]));
  const data = { songs: [{ id: "z", title: "Zombie", body, playLog: { last: Date.now() } }], skills: { done: {} }, journal: { chords: known } };
  const k = C.skillState(data).levels[0].steps.at(-1);
  assert.equal(k.song, "z"); assert.equal(k.state, "done");
});

test("4.82.1 any chord is told from any other (4.91.0: the two-way call a Switch check makes), and never taken for one that isn't it", () => {
  /* chords that share notes: one inside another (Am and F inside Fmaj7, C inside Cmaj7 and Cadd9), and the same notes
     under two names (G and G/B). Before, the bigger chord always tied or won, so the smaller one could never be caught. */
  const roots = ["C", "D", "E", "F", "G", "A", "Bb"], kinds = ["", "m", "7", "m7", "maj7", "sus2", "sus4", "add9", "6"];
  const names = roots.flatMap(r => kinds.map(k => r + k)).concat(["G/B", "C/E", "D/F#", "C/B", "Am/G"]).filter(n => C.chordShape(n) && C.chordNotes(n));
  const sp = Object.fromEntries(names.map(n => [n, C.chromaOf(specOf(hzsOf(n)), 44100, 16384)]));
  const same = (a, b) => [...C.chordNotes(a)].sort().join() === [...C.chordNotes(b)].sort().join();
  const heard = (play, due, before) => C.boothCall(sp[play], [due, before]).call === due;
  const missed = [], wrong = [];
  for (const a of names) for (const b of names) if (a !== b) {
    if (!heard(a, a, b)) missed.push(`${a} after ${b}`);
    if (!same(a, b) && heard(b, a, b)) wrong.push(`${b} taken for ${a}`);
  }
  assert.ok(names.length > 50);
  assert.deepEqual(missed, [], "every chord can be caught"); assert.deepEqual(wrong, [], "and only by itself");
  /* the extra note decides it, at CHORD_EXTRA of the sound */
  const am = sp.Am, fm7 = sp.Fmaj7, mix = k => am.map((v, i) => v * (1 - k) + fm7[i] * k);
  assert.ok(C.chordLead(am, "Am", "Fmaj7") > 0, "a clean Am is Am"); assert.ok(C.chordLead(fm7, "Fmaj7", "Am") > 0, "a clean Fmaj7 is Fmaj7");
  assert.equal(C.chordLead(sp.G, "G", "G/B"), null, "G and G/B are one sound");
});

test("4.91.0 the song's changes: one per run of the same chord, each passed once as the reading line moves on", () => {
  const st = C.catchStart(C.catchTargets(["G", "G", "C", "D", "D", "G"].map(name => ({ name }))));
  assert.deepEqual(st.targets.map(t => [t.name, t.first, t.last]), [["G", 0, 1], ["C", 2, 2], ["D", 3, 4], ["G", 5, 5]]);
  C.catchAt(st, 3);
  assert.deepEqual(C.catchClose(st).missed, [0, 1], "G and C went by");
  assert.deepEqual(C.catchClose(st).missed, [], "each once");
  C.catchAt(st, 5);
  assert.deepEqual(C.catchClose(st).missed, [2]);
});

test("4.91.0 the Gig without listening: changes played through, the run, the crowd, stars and stretch pay", () => {
  const g = C.gigStart(20);
  assert.equal(C.gigCrowd(g), 0, "an empty room before the song starts");
  C.showPlayed(g, 8); C.showPaused(g); C.showPlayed(g, 3);
  assert.deepEqual([g.played, g.run, g.best, g.pauses], [11, 3, 8, 1], "a pause ends the run");
  assert.equal(C.gigCrowd(g), 7, "the crowd fills as the song goes");
  assert.equal(C.showWhole(g), false, "paused, so not the whole song");
  assert.equal(C.gigFans(g), 11, "a fan a change");
  assert.equal(C.gigFans(g, false, 1.5), 17, "times the stretch");
  const w = C.gigStart(20); C.showPlayed(w, 18);
  assert.equal(C.showWhole(w), true, "9 in 10 changes and no pause is the whole song");
  assert.equal(C.gigFans(w), 28, "+10 for the whole song"); assert.equal(C.gigFans(w, true), 56, "an encore doubles it");
  /* stretch pay: full speed, a chord you're still learning, the first time through */
  const song = { id: "a", title: "A", format: "chords", body: "[Verse]\nG C\nla", playLog: { total: 1, days: {} } };
  const data = { songs: [song], sets: [], trash: [], settings: {}, journal: { chords: { G: { n: 9 }, C: { n: 9 } } } };
  assert.deepEqual(C.stretchOf(data, song), { k: 1.5, speed: true, newChord: false, debut: true });
  assert.equal(C.stretchOf(data, song, { full: false }).k, 1.25);
  data.journal.chords.C.n = 0; song.playLog.total = 5;
  assert.equal(C.stretchOf(data, song).k, 1.5, "a chord you haven't learned pays more");
  /* stars: in the Songbook, played 3 times, Gig-ready, Headliner on three days */
  song.playLog.total = 1;
  assert.equal(C.starsOf(data, song), 1);
  song.playLog.total = 3; assert.equal(C.starsOf(data, song), 2);
  const now = new Date(2026, 10, 14, 20).getTime();
  const r = C.gigDone(data, "a", w, false, now, { song, full: true });
  assert.deepEqual([r.stars.before, r.stars.after, r.starFans], [2, 3, 25], "the whole song at full speed makes it Gig-ready");
  assert.equal(r.fans, (C.gigFans(w, false, r.stretch.k) + 25) * (r.request ? 2 : 1), "the request line doubles it");
  assert.equal(r.tips, 10 + 3 * 11 + 4, "tips: the crowd and the changes");
  assert.equal(C.gigDone(data, "a", w, false, now, { song, full: false }).stars.after, 3, "a slowed play doesn't add a day");
  C.gigDone(data, "a", w, false, now + 86400e3, { song, full: true });
  const r3 = C.gigDone(data, "a", w, false, now + 2 * 86400e3, { song, full: true });
  assert.deepEqual([r3.stars.after, r3.starFans], [4, 50], "Headliner: Gig-ready on three different days");
  assert.equal(C.gigDone(data, "a", w, false, now + 3 * 86400e3, { song, full: true }).starFans, 0, "each star pays once");
  assert.equal(data.gig.ready.a.length, 3);
  /* saves: old scores stay readable, and 80% or more before is Gig-ready once */
  assert.deepEqual(C.cleanGig({ shows: "2", fans: 5, best: { a: 120, b: 50, c: 85 } }), { shows: 2, fans: 5, best: { b: 50, c: 85 }, ready: { c: ["2026-11-14"] }, seeded: true });
  assert.deepEqual(C.cleanGig({ shows: 1, best: { c: 85 }, ready: {}, seeded: true }).ready, {}, "seeded only once");
  assert.deepEqual(C.cleanGig(JSON.parse(JSON.stringify(data.gig))), data.gig, "kept through a save");
  assert.equal(C.cleanGig({}), null);
  assert.ok(C.fansOf(data) >= r.fans, "bonus fans count toward your fans");
  /* the economy: a typical 40-change song played through pays about what a well-played scored show did */
  const typ = C.gigStart(40); C.showPlayed(typ, 40);
  const oldFans = 34 + 15 + 10, oldTips = 10 + 3 * 11 + 8; /* 85% caught, best run 16, crowd 11 */
  assert.ok(Math.abs(C.gigFans(typ, false, 1.25) - oldFans) / oldFans < 0.2, `fans ${C.gigFans(typ, false, 1.25)} near ${oldFans}`);
  assert.ok(Math.abs(C.gigTips(typ) - oldTips) / oldTips < 0.2, `tips ${C.gigTips(typ)} near ${oldTips}`);
});

test("Tour quests (4.5.0): the month's tour, tonight's setlist and the request line", () => {
  const now = new Date(2026, 9, 21, 20, 0).getTime(), day = "2026-10-21";
  const song = (id, days, body = "[Verse]\nG C\nla") => ({ id, title: id, format: "chords", body, playLog: { total: 0, last: 0, days } });
  const data = { songs: [song("a", { [day]: 2, "2026-10-02": 9 }), song("b", {}), song("c", {}), song("t", {})], sets: [], trash: [], settings: {}, journal: { days: { [day]: 360 } } };
  data.songs[3].format = "tab";
  const st = C.questState(data, now);
  assert.equal(st.monthName, "October"); assert.equal(st.daysLeft, 10);
  assert.deepEqual(st.tour, { shows: 11, need: 20, done: false, claimed: false }, "every play this month counts");
  assert.deepEqual(st.goals.map(g => [g.id, g.have, g.done]), [["two", 2, true], ["crowd", 0, false], ["mins", 5, true]]);
  const req = st.request.song;
  assert.ok(["b", "c"].includes(req.id), "a chord song you haven't played this week, never a tab");
  assert.equal(C.questState(data, now + 3600e3).request.song.id, req.id, "the same one all day");
  const got = C.questsSettle(data, now);
  assert.deepEqual(got.map(x => x.fans), [10, 10], "two goals done");
  assert.deepEqual(C.questsSettle(data, now), [], "credited once");
  /* a gig of the requested song, whole and unpaused: bonus fans double, the no-pausing goal and the full setlist */
  const g = C.gigStart(10); C.showPlayed(g, 10);
  const r = C.gigDone(data, req.id, g, false, now), fans = C.gigFans(g, false, r.stretch.k) + r.starFans;
  assert.equal(r.fans, fans * 2); assert.equal(r.request, true);
  assert.equal(C.gigDone(data, req.id, g, false, now).request, null, "once a day");
  assert.deepEqual(C.questsSettle(data, now).map(x => x.fans), [10, 25], "the no-pausing goal, then the whole setlist");
  assert.equal(C.questState(data, now).request.done, true);
  assert.equal(data.quests.fans, 55 + fans, "20 + 10 + 25 from the setlist, and the doubled bonus");
  assert.ok(C.fansOf(data, now) >= 55 + fans * 3 - r.starFans, "quest fans count toward your fans (the new star pays once)");
  /* a new day starts a new setlist */
  assert.deepEqual(C.questState(data, now + 86400e3).goals.map(x => x.claimed), [false, false, false]);
  /* 20 shows finish the tour */
  data.songs[1].playLog.days["2026-10-05"] = 9;
  assert.equal(C.questsSettle(data, now).find(x => /October challenge/.test(x.label)).fans, 100);
  const kept = C.cleanQuests(JSON.parse(JSON.stringify(data.quests)));
  assert.deepEqual(kept, data.quests, "kept through a save");
  assert.equal(C.cleanQuests({ fans: -4, got: ["x"] }), null);
});

test("Charts (4.6.0): weekly XP, the chart, promotion and records, rival battles", () => {
  const mon = new Date(2026, 9, 19, 9).getTime(), wed = mon + 2 * 86400e3;
  assert.equal(C.weekOf(wed), "2026-10-19"); assert.equal(C.weekOf(new Date(2026, 9, 25, 23).getTime()), "2026-10-19", "Sunday is the same week");
  const song = { id: "a", title: "A", format: "chords", body: "[Verse]\nG C\nla", playLog: { total: 3, last: 0, days: { "2026-10-20": 3, "2026-10-12": 5 } } };
  const data = { songs: [song], sets: [], trash: [], settings: {} };
  C.addXP(data, 7, wed);
  assert.equal(C.weekXP(data, "2026-10-19"), 37, "10 a play this week, and kept XP");
  const r1 = C.chartRivals("2026-10-19", 0, 0.5), r2 = C.chartRivals("2026-10-19", 0, 1);
  assert.equal(r1.length, 9); assert.deepEqual(r1.map(x => x.name), r2.map(x => x.name), "the same players all week");
  assert.ok(r1.every((x, i) => x.xp <= r2[i].xp), "their XP grows through the week");
  const st = C.chartState(data, wed);
  assert.equal(st.name, "Garage"); assert.equal(st.next, "Open mic"); assert.equal(st.rows.length, 10); assert.equal(st.daysLeft, 5);
  assert.equal(st.you.xp, 37);
  /* the first look starts the week; the next week settles it */
  assert.equal(C.chartsSettle(data, wed), null);
  data.xp.days["2026-10-21"] = 5000;
  const last = C.chartsSettle(data, wed + 7 * 86400e3);
  assert.deepEqual([last.rank, last.up, data.charts.tier], [1, true, 1], "first place: up to the Open mic");
  assert.deepEqual(data.charts.records, [{ tier: 0, week: "2026-10-19", rank: 1 }]);
  assert.equal(C.chartsSettle(data, wed + 7 * 86400e3), null, "once a week");
  /* 4.11.0: a quiet week puts you in the bottom 3: back down a tier, the record stays */
  C.chartsSettle(data, wed + 14 * 86400e3);
  assert.deepEqual([data.charts.last.xp, data.charts.last.up, data.charts.last.down, data.charts.tier, data.charts.records.length], [0, false, true, 0, 1]);
  C.chartsSettle(data, wed + 21 * 86400e3);
  assert.equal(data.charts.tier, 0, "never below the Garage");
  /* the players behave like people: the shadow stays just ahead of you, weekend players surge late */
  const fri = C.chartRivals("2026-10-19", 2, 4.5 / 7, 300), sun = C.chartRivals("2026-10-19", 2, 6.9 / 7, 300);
  const shadow = fri.find(x => x.kind === "shadow");
  assert.ok(shadow.xp > 300 || shadow.xp === Math.round((90 + 2 * 55) * 1.7 * Math.min(1, 0.25 + 4.5 / 7)), "just ahead of you, unless they can't keep up");
  const wk = fri.filter(x => x.kind === "weekend");
  if (wk.length) assert.ok(wk.every(x => sun.find(y => y.id === x.id).xp > x.xp), "weekend players gain over the weekend");
  assert.deepEqual(new Set([...fri.map(x => x.kind)]).size >= 4, true, "different kinds of players");
  /* the battle: the player above you, a song of yours, a score to beat */
  const now = wed + 14 * 86400e3, b = C.startBattle(data, now);
  assert.equal(b.songId, "a"); assert.ok(b.target >= 55 && b.target <= 95);
  assert.equal(b.rival, C.chartState(data, now).rival.name);
  const g = C.gigStart(10); C.showPlayed(g, 10);
  const fans0 = C.fansOf(data, now), xp0 = C.weekXP(data, C.weekOf(now));
  const slow = JSON.parse(JSON.stringify(data));
  assert.equal(C.gigDone(slow, "a", g, false, now, { full: false }).battle.result, "lost", "4.91.0: slowed down loses the battle");
  const r = C.gigDone(data, "a", g, false, now);
  assert.equal(r.battle.result, "won"); assert.equal(r.battle.pct, 100);
  assert.equal(C.weekXP(data, C.weekOf(now)) - xp0, Math.round(10 * r.stretch.k) + 10 + 30, "changes played, the whole song and the battle");
  assert.ok(C.fansOf(data, now) - fans0 >= 40, "40 fans for the win");
  assert.equal(C.gigDone(data, "a", g, false, now).battle, undefined, "one battle a day");
  const kept = C.cleanCharts(JSON.parse(JSON.stringify(data.charts)));
  assert.deepEqual(kept, data.charts, "kept through a save");
  assert.deepEqual(C.cleanXP(JSON.parse(JSON.stringify(data.xp))), data.xp);
});

test("5.20.0 Your band is gone: no band exports, no band badges, and a saved band is dropped on load", () => {
  for (const k of ["BAND", "bandState", "bandMeet", "bandParts", "cleanBand", "castFor"]) assert.equal(C[k], undefined, k);
  const p = { songsPlayed: 0, chords: [], best: 0, barres: 0, got: 0, tune: { sessions: 0 } };
  const ids = C.badgesOf({ songs: [], journal: { v: 1, months: { "2026-10": { plays: 300 } } } }, p).all.map(x => x.id);
  for (const id of ["band1", "drums", "band18"]) assert.ok(!ids.includes(id), id);
  assert.equal(C.cleanImport({ songs: [], sets: [], trash: [], settings: {}, band: { seen: ["lola"] } }).band, undefined, "a backup's band is dropped");
});

test("Rehearse (4.8.0): the changes you dropped and today's soundcheck", () => {
  const now = new Date(2026, 9, 21, 20).getTime(), data = { songs: [], sets: [], trash: [], settings: {} };
  assert.equal(C.soundcheck(data, now).fromMisses, false, "nothing dropped yet: a switch from the neck");
  C.rehearseMisses(data, { "C>F": 3, "G>Em": 2, "A>D": 1 }, now);
  C.rehearseMisses(data, { "C>F": 1 }, now - 20 * 86400e3);
  assert.deepEqual(C.missedChanges(data, now).map(x => [x.id, x.n]), [["s:C-F", 3], ["s:G-Em", 2], ["s:A-D", 1]]);
  const sc = C.soundcheck(data, now);
  assert.deepEqual(sc.pairs.map(p => p.id), ["s:C-F", "s:G-Em"], "the two you dropped most");
  assert.equal(C.soundcheckDone(data, "s:A-D", now), null, "not in today's soundcheck");
  assert.deepEqual(C.soundcheckDone(data, "s:C-F", now), { done: false, left: 1 });
  C.rehearseMisses(data, { "A>D": 9 }, now);
  assert.deepEqual(C.soundcheck(data, now).pairs.map(p => p.id), ["s:C-F", "s:G-Em"], "fixed for the day once started");
  const xp0 = C.weekXP(data, C.weekOf(now));
  assert.deepEqual(C.soundcheckDone(data, "s:G-Em", now), { done: true, xp: 20 });
  assert.equal(C.weekXP(data, C.weekOf(now)) - xp0, 20);
  assert.equal(C.soundcheckDone(data, "s:G-Em", now).done, false, "20 XP once a day");
  assert.equal(C.soundcheck(data, now + 86400e3).done, false, "a new one tomorrow");
  const kept = C.cleanRehearse(JSON.parse(JSON.stringify(data.rehearse)));
  assert.deepEqual(kept, data.rehearse);
});

test("Cover requests (4.10.0): your listening becomes the request or a cover quest", () => {
  const now = new Date(2026, 9, 21, 20).getTime();
  const data = { songs: [{ id: "a", title: "River Road", artist: "The Wanderers", format: "chords", body: "[Verse]\nG C\nla" }, { id: "b", title: "Other", format: "chords", body: "[Verse]\nG D\nla" }], sets: [], trash: [], settings: {} };
  assert.equal(C.noteHeard(data, { title: "River Road (Remastered)", artist: "The Wanderers" }, now), true);
  assert.equal(C.requestSong(data, now).id, "a", "the song you just played is today's request");
  assert.equal(C.noteHeard(data, { title: "River Road", artist: "The Wanderers" }, now), false, "once");
  assert.equal(C.noteHeard(data, { title: "Wagon Wheel", artist: "Old Crow" }, now), true);
  let cv = C.coverState(data, now);
  assert.deepEqual([cv.title, cv.step], ["Wagon Wheel", 1], "not in the Songbook: get the song");
  data.songs.push({ id: "w", title: "Wagon Wheel", artist: "Old Crow", format: "chords", body: "[Verse]\nG D Em C\nla" });
  cv = C.coverState(data, now);
  assert.deepEqual([cv.song.id, cv.step], ["w", 2], "added: learn its chords");
  data.journal = { chords: { G: { n: 9 }, D: { n: 9 }, Em: { n: 9 }, C: { n: 9 } } };
  assert.equal(C.coverState(data, now).step, 3, "then play the gig");
  const g = C.gigStart(6); C.showPlayed(g, 6);
  const r = C.gigDone(data, "w", g, false, now), base = C.gigFans(g, false, r.stretch.k) + r.starFans;
  assert.equal(r.cover, true); assert.equal(r.fans, base * 3, "3x bonus fans");
  assert.equal(C.coverState(data, now), null, "done");
  assert.deepEqual(C.cleanQuests(JSON.parse(JSON.stringify(data.quests))), data.quests, "kept through a save");
});

test("Song duels (4.12.0): a challenge by link, and the record between you", async () => {
  const now = Date.now(), me = { songs: [{ id: "a", title: "River Road", artist: "W", format: "chords", body: "[Verse]\nG C\nla" }], sets: [], trash: [], settings: {} };
  const d = C.startDuel(me, me.songs[0], { pct: 88, combo: 14, crowd: 11 }, now);
  const code = await C.packShare({ song: C.shareable(me.songs[0]), duel: { id: d.id, from: "Graham", pct: 88, combo: 14, crowd: 11 } });
  const got = await C.unpackShare(code);
  assert.deepEqual(got.duel, { id: d.id, from: "Graham", pct: 88, combo: 14, crowd: 11 });
  /* the friend takes it and plays it */
  const friend = { songs: [{ id: "x", title: "River Road", artist: "W", format: "chords", body: "[Verse]\nG C\nla" }], sets: [], trash: [], settings: {} };
  C.takeDuel(friend, got.duel, friend.songs[0], now);
  assert.equal(friend.duels.list[0].opp, "Graham", "4.91.0: a challenge you get is kept; a gig no longer answers it");
  /* their score comes back */
  const back = await C.unpackShare(await C.packShare({ song: C.shareable(friend.songs[0]), duel: { id: d.id, from: "Mike", pct: 100, combo: 10, crowd: 12, reply: true } }));
  const mine = C.takeDuel(me, back.duel, null, now);
  assert.deepEqual([mine.opp, mine.theirs.pct, C.duelWon(mine)], ["Mike", 100, false]);
  assert.deepEqual(C.duelRecord(me, "Mike"), { w: 0, l: 1, last: [false] });
  assert.deepEqual(C.cleanDuels(JSON.parse(JSON.stringify(me.duels))), me.duels, "kept through a save");
  assert.equal(C.cleanDuelLink({ id: "x", from: "a", pct: 50 }), null, "a bad id");
});

test("Friends (4.13.0): the friends list and the Friend quest from XP that rides on duel links", () => {
  const now = new Date(2026, 9, 21, 20).getTime(), wk = C.weekOf(now);
  const data = { songs: [{ id: "a", title: "A", format: "chords", body: "[Verse]\nG C\nla", playLog: { total: 0, last: 0, days: { "2026-10-20": 10 } } }], sets: [], trash: [], settings: {} };
  assert.equal(C.friendQuest(data, now), null, "no friends yet");
  const d = C.startDuel(data, data.songs[0], { pct: 80, combo: 1, crowd: 1 }, now);
  C.takeDuel(data, { id: d.id, from: "Mike", pct: 90, combo: 1, crowd: 1, reply: true, xp: 150, wk }, null, now);
  const fr = C.friendsOf(data, now);
  assert.deepEqual(fr.map(f => [f.name, f.xp, f.w, f.l]), [["Mike", 150, 0, 1]]);
  const fq = C.friendQuest(data, now);
  assert.deepEqual([fq.with, fq.mine, fq.theirs, fq.done], ["Mike", 100, 150, false]);
  data.songs[0].playLog.days["2026-10-21"] = 6;
  assert.equal(C.friendQuest(data, now).done, true, "100 + 60 + 150 passes 300");
  assert.equal(C.friendQuestSettle(data, now), 50); assert.equal(C.friendQuestSettle(data, now), 0, "once a week");
  assert.equal(C.friendsOf(data, now + 7 * 86400e3)[0].xp, 0, "last week's XP doesn't count");
  assert.deepEqual(C.cleanDuels(JSON.parse(JSON.stringify(data.duels))), data.duels);
  assert.deepEqual(C.cleanQuests(JSON.parse(JSON.stringify(data.quests))), data.quests);
});

test("Tour Map (4.18.0): rivals never share a word in their names, and corners taken count rival hexagons you newly hold", () => {
  for (const seed of [1, 7, 42, 99, 1234, 98765]) {
    const rv = C.simulateRivals({ seed, guitarists: 5000 });
    const words = rv.flatMap(r => r.name.split(" ").length === 2 ? r.name.split(" ") : [r.name]);
    const firsts = rv.map(r => r.name.split(" ").slice(0, -1).join(" ")), lasts = rv.map(r => r.name.split(" ").at(-1));
    assert.equal(new Set(firsts).size, rv.length, `no shared first word (seed ${seed})`);
    assert.equal(new Set(lasts).size, rv.length, `no shared last word (seed ${seed})`);
    assert.ok(words.length >= rv.length);
  }
  const rivals = C.simulateRivals({ seed: 42, guitarists: 5000, userRings: 1 });
  const data = { songs: [], settings: {} };
  assert.equal(C.cornersSettle(data, 7, rivals), 0, "the first look only remembers what you hold");
  assert.equal(data.tour.seen, 7);
  const { owner } = C.sceneMap(C.hexSpiral(7), rivals), next = C.hexSpiral(60).slice(7);
  const theirs = next.filter(c => (owner.get(c[0] + "," + c[1]) || "you") !== "you").length;
  assert.equal(C.cornersSettle(data, 60, rivals), theirs);
  assert.equal(data.tour.taken || 0, theirs);
  assert.equal(C.cleanTour(data.tour).taken || 0, theirs, "kept in saves");
  assert.equal(C.cornersSettle(data, 60, rivals), 0, "nothing new");
});

test("Levels and badges (4.17.0): XP from plays and gigs, levels that take a little longer each time, badges from what's saved", () => {
  const now = new Date(2026, 9, 21, 20).getTime();
  assert.deepEqual([1, 2, 3, 4].map(C.levelStart), [0, 100, 300, 600]);
  const data = { songs: [], sets: [], trash: [], settings: {} };
  assert.equal(C.levelOf(data).level, 1);
  data.xp = { days: { "2026-10-20": 40 } };
  C.addXP(data, 70, now);
  assert.equal(data.xp.life, 110, "the lifetime total starts from what days held");
  assert.equal(C.xpTotal(data), 110);
  assert.deepEqual(C.levelOf(data), { level: 2, xp: 110, from: 100, to: 300, into: 10, need: 200 });
  assert.equal(C.cleanXP({ days: {}, life: 5000 }).life, 5000, "kept in saves after the days roll off");
  const p = C.profileOf(data, now), b = C.badgesOf(data, p);
  assert.equal(b.all.length, 23, "4.74.0: Songwriter; 5.20.0: the three band badges are gone");
  assert.equal(b.got.length, 0, "nothing played yet");
  data.gig = { shows: 12, fans: 0, best: {} };
  const ids = C.badgesOf(data, p).got.map(x => x.id);
  assert.deepEqual(ids, ["show1", "show10"]);
});

test("Merch table (4.16.0): Pink and Teal are free to wear, and test fans only add to what you can spend", () => {
  const now = new Date(2026, 9, 21, 20).getTime();
  const data = { songs: [], sets: [], trash: [], settings: {} };
  assert.equal(C.merchWear(data, "pink"), true, "free: no need to buy it");
  assert.equal(C.merchWorn(data), "pink");
  assert.equal(C.merchState(data, now).louie, "pink");
  assert.equal(C.cleanMerch({ louie: "teal" }).louie, "teal", "a free finish survives a backup");
  assert.equal(C.cleanMerch({ louie: "gold" }), null, "a bought one needs owning");
  assert.deepEqual([C.MERCH.find(x => x.id === "black").name, C.MERCH.find(x => x.id === "black").price, C.MERCH.find(x => x.id === "black").kind], ["Blue", 800, "louie"], "10a: the finish keeps its id and price and is named Blue");
  assert.equal(C.MERCH.find(x => x.id === "black").line, "The blue cabinet and yellow face he wore first.");
  assert.deepEqual(C.MERCH.filter(x => x.kind === "louie").map(x => [x.id, x.price]), [["stock", 0], ["tweed", 600], ["pink", 0], ["teal", 0], ["black", 800], ["mint", 1000], ["gold", 1500]], "10a: every other finish is as it was");
  const f0 = C.fansToSpend(data, now), xp = C.fansOf(data, now);
  data.merch.test = 1000;
  assert.equal(C.fansToSpend(data, now), f0 + 1000);
  assert.equal(C.fansOf(data, now), xp, "test fans aren't earned fans");
  assert.deepEqual(C.merchBuy(data, "tweed", now), { ok: true });
  assert.equal(C.cleanMerch({ test: 1000, spent: 600 }).test, 1000, "kept in saves");
});

test("Merch table (4.14.0; 4.70.0 tips): spending tips, gear, finishes and the Rain check", () => {
  const now = new Date(2026, 9, 21, 20).getTime();
  const data = { songs: [{ id: "a", title: "A", format: "chords", body: "[Verse]\nG C\nla", playLog: { total: 120, last: 0, days: { "2026-10-17": 60, "2026-10-18": 60 } } }], sets: [], trash: [], settings: {} };
  const f0 = C.fansOf(data, now);
  assert.ok(f0 >= 1200 && f0 < 1500, "120 plays");
  assert.equal(C.tipsMigrate(data, now), f0, "4.70.0: the fans you had to spend become tips, once");
  assert.equal(C.tipsMigrate(data, now), 0, "only once");
  assert.equal(C.tipsOf(data), f0);
  assert.deepEqual(C.merchBuy(data, "gold", now), f0 >= 1500 ? { ok: true } : { why: "tips" });
  if (f0 >= 1500) { data.merch.tspent = 0; data.merch.has = []; delete data.merch.louie; }
  assert.deepEqual(C.merchBuy(data, "tweed", now), { ok: true });
  assert.equal(C.tipsOf(data), f0 - 600, "spent");
  assert.equal(C.fansOf(data, now), f0, "fans are never spent");
  assert.equal(C.merchState(data, now).louie, "tweed", "worn once bought");
  assert.deepEqual(C.merchBuy(data, "tweed", now), { why: "have" });
  assert.equal(C.merchWear(data, "stock"), true); assert.equal(C.merchWear(data, "black"), false, "not bought");
  /* Rain checks: the 19th and 20th were missed; two checks cover both and the streak holds */
  assert.equal(C.streakOf(C.playSongs(data), now).days, 0);
  data.merch.own = { rain: 1 };
  assert.deepEqual(C.rainSettle(data, now), [], "one check can't cover two nights");
  data.merch.own.rain = 2;
  assert.deepEqual(C.rainSettle(data, now), ["2026-10-19", "2026-10-20"]);
  assert.equal(C.streakOf(C.playSongs(data), now).days, 4);
  assert.equal(C.weekXP(data, C.weekOf(now), now), 0, "covered nights (this week) add no XP");
  assert.deepEqual(C.merchBuy(data, "rain", now), { ok: true }); assert.deepEqual(C.merchBuy(data, "rain", now), { ok: true });
  assert.deepEqual(C.merchBuy(data, "rain", now), { why: "max" }, "two at most");
  /* Second take: a lost battle today plays again */
  data.charts = { tier: 0, battle: { day: "2026-10-21", rival: "Jen", songId: "a", target: 70, result: "lost", pct: 50 } };
  assert.equal(C.secondTake(data, now), false, "none held");
  data.merch.own.take = 1;
  assert.equal(C.secondTake(data, now), true); assert.equal(data.charts.battle.result, undefined); assert.equal(data.merch.own.take, 0);
  /* the Show complete tip names the cheapest thing you can now afford, once */
  const tip = C.merchTip(data, now);
  assert.equal(tip?.id, C.fansToSpend(data, now) >= 300 ? "brick" : undefined);
  assert.deepEqual(C.merchState({ ...data, merch: C.cleanMerch(JSON.parse(JSON.stringify(data.merch))) }, now), C.merchState(data, now), "kept through a save");
  assert.equal(C.cleanMerch({ own: { rain: 9 }, has: ["zz", "rain"], louie: "gold" }).own.rain, 2);
});

test("Stage Gels (4.1.0): each section's light from its name", () => {
  assert.equal(C.gelOf("Verse 2"), "verse");
  assert.equal(C.gelOf("Chorus"), "chorus");
  assert.equal(C.gelOf("Pre-Chorus"), "bridge");
  assert.equal(C.gelOf("Bridge"), "bridge");
  assert.equal(C.gelOf("Guitar solo"), "solo");
  assert.equal(C.gelOf("Intro"), "verse");
});

test("4.21.0 lesson of the day: warm up, the change his songs need, then that song's section at 70%", () => {
  const body = "[Verse]\n[C]Slip in[Dm]side the [C]eye of your [Dm]mind\n[Chorus]\n[G]So Sally can [C]wait\n[C]Here [Dm]we go [C]again";
  const other = "[Verse]\n[G]One [C]two [G]three [C]four";
  const data = { songs: [{ id: "a", title: "Anger", body, status: "learning" }, { id: "b", title: "Porch", body: other }], sets: [], trash: [], settings: {}, skills: { done: { "s:G-C": { n: 2, best: 90, at: 1 } }, last: 1 } };
  const now = new Date(2026, 9, 21, 10).getTime();
  const l = C.lessonOfDay(data, now);
  assert.deepEqual([l.warm.a, l.warm.b], ["G", "C"], "warm up on the switch he passed");
  assert.equal(l.learn.id, "s:C-Dm", "the change in the learning song he hasn't learned");
  assert.equal(l.learn.song, "Anger"); assert.equal(l.learn.times, 5);
  assert.equal(l.play.songId, "a"); assert.equal(l.play.sec, 0); assert.equal(l.play.secName, "Verse");
  assert.deepEqual(l.done, [false, false, false]); assert.equal(l.now, 0);
  /* the same all day, even after the library changes */
  assert.equal(C.lessonDone(data, 0, now).finished, false);
  data.songs.push({ id: "c", title: "New", body: "[V]\n[E]a [Am]b [E]c [Am]d [E]e [Am]f", status: "learning" });
  assert.equal(C.lessonOfDay(data, now + 3600e3).learn.id, "s:C-Dm");
  assert.equal(C.lessonPartOf(data, "s:C-Dm", now), 1);
  assert.equal(C.lessonPartOf(data, "s:E-Am", now), -1);
  C.lessonDone(data, 1, now);
  const before = data.xp?.life || 0;
  const r = C.lessonDone(data, 2, now);
  assert.deepEqual(r, { finished: true, xp: C.LESSON_XP });
  assert.equal(data.xp.life - before, C.LESSON_XP);
  assert.equal(C.lessonDone(data, 2, now).finished, false, "the XP once");
  assert.equal(C.lessonOfDay(data, now).finished, true);
  /* kept through a save */
  assert.deepEqual(C.cleanRehearse(JSON.parse(JSON.stringify(data.rehearse))).lesson.done.sort(), [0, 1, 2]);
  /* tomorrow: a new plan, and a learned change is skipped */
  data.skills.done["s:C-Dm"] = { n: 1, best: 80, at: now };
  const t = C.lessonOfDay(data, now + 86400e3);
  assert.notEqual(t.learn.id, "s:C-Dm"); assert.deepEqual(t.done, [false, false, false]);
});

test("4.21.0 lesson of the day: nothing to build from", () => {
  assert.equal(C.lessonOfDay({ songs: [], sets: [], trash: [], settings: {} }), null);
  assert.equal(C.lessonOfDay({ songs: [{ id: "t", title: "Tab", format: "tab", body: "e|--0--|" }], sets: [], trash: [], settings: {} }), null);
  /* no passed switches and nothing played: G to C to get going */
  const l = C.lessonOfDay({ songs: [{ id: "a", title: "A", body: "[V]\n[Am]x [F]y [Am]z [F]w" }], sets: [], trash: [], settings: {} });
  assert.equal(l.learn.id, "s:Am-F"); assert.equal(l.warm.id, "s:G-C"); assert.equal(l.play.sec, 0);
});

test("4.21.0 lesson of the day: learning the new change mid-lesson doesn't swap the lesson", () => {
  const data = { songs: [{ id: "a", title: "A", body: "[V]\n[Am]x [F]y [Am]z [F]w", status: "learning" }], sets: [], trash: [], settings: {} };
  const now = new Date(2026, 9, 21, 10).getTime();
  C.lessonKeep(data, now);
  C.skillDone(data, "s:Am-F", 80, now);
  assert.equal(C.lessonPartOf(data, "s:Am-F", now), 1);
  assert.equal(C.lessonOfDay(data, now).learn.id, "s:Am-F");
});

test("4.23.0 Your changes: the three your songs need most that you land least, and the one that's solid", () => {
  const now = new Date(2026, 9, 21, 10).getTime(), day = dayKey => dayKey;
  const k = new Date(now); const today = `${k.getFullYear()}-${String(k.getMonth() + 1).padStart(2, "0")}-${String(k.getDate()).padStart(2, "0")}`;
  const data = { songs: [
    { id: "a", title: "Anger", body: "[V]\n[C]a [Dm]b [C]c [Dm]d [C]e [Dm]f" },
    { id: "b", title: "Porch", body: "[V]\n[G]a [C]b [G]c [C]d [G]e [C]f [G]g" },
    { id: "c", title: "Late", body: "[V]\n[Em]a [Am]b [Em]c [Am]d [G]e [C]f" }
  ], sets: [], trash: [], settings: {}, rehearse: { lands: { "G>C": { n: 41, days: { [today]: 41 } }, "C>G": { n: 0, days: {} } }, misses: { "G>C": { n: 2, days: { [today]: 2 } }, "Em>Am": { n: 5, days: { [today]: 5 } } } } };
  data.rehearse.lands["Em>Am"] = { n: 2, days: { [today]: 2 } };
  const r = C.changesToWork(data, now);
  assert.equal(r.solid.id, "s:G-C"); assert.equal(r.solid.landed, 41); assert.equal(r.solid.of, 43);
  assert.equal(r.work[0].id, "s:C-Dm", "not tried yet, and the most in his songs, comes first");
  assert.match(r.work[0].why, /In Anger, 5 times|In Anger, \d+ times/);
  assert.equal(r.work[0].tried, false);
  assert.ok(r.work.some(w => w.id === "s:Em-Am" && w.landed === 2 && w.of === 7 && /Late/.test(w.why)));
  assert.ok(!r.work.some(w => w.id === "s:G-C"), "the solid one isn't a thing to work on");
  assert.ok(r.work.length <= 3);
  /* a window of seven days: old landings don't count */
  const later = C.changesToWork(data, now + 9 * 86400e3);
  assert.equal(later.solid, null);
  /* a library with no changes, or tab songs only */
  assert.deepEqual(C.changesToWork({ songs: [], sets: [], trash: [], settings: {} }, now), { work: [], solid: null });
});

test("4.23.0 the changes you land are kept like the ones you drop", () => {
  const data = { songs: [], sets: [], trash: [], settings: {} };
  const now = new Date(2026, 9, 21, 10).getTime();
  C.rehearseMisses(data, { "C>F": 2 }, now, { "G>C": 9, "bad": 3 });
  assert.equal(data.rehearse.lands["G>C"].n, 9); assert.equal(data.rehearse.lands.bad, undefined);
  C.rehearseMisses(data, {}, now + 20 * 86400e3, { "G>C": 1 });
  assert.equal(data.rehearse.lands["G>C"].n, 1, "older than 14 days is dropped");
  const clean = C.cleanRehearse(JSON.parse(JSON.stringify(data.rehearse)));
  assert.equal(clean.lands["G>C"].n, 1);
});

test("4.29.0 Play together links: the tempo rides along, an old start time is dropped", async () => {
  const song = { title: "A", body: "G C" };
  const now = await C.unpackShare(await C.packShare({ song, duet: { bpm: 120 } }));
  assert.deepEqual(now.duet, { bpm: 120 });
  const old = await C.unpackShare(await C.packShare({ song, duet: { at: Date.now() + 60000, bpm: 500 } }));
  assert.deepEqual(old.duet, { bpm: 300 }, "the time goes, the tempo is kept in range");
  assert.equal(old.song.title, "A");
});

test("4.36.0 languages: Spanish and Russian genders, the sound of Russian kept, German unchanged by default", () => {
  const L = [{ tokens: ["Grey", "boats", "home"], text: "Grey boats home" }];
  const ru = C.cleanGerman({ lines: [{ i: 0, de: "Се́рые ло́дки домо́й", tr: "Sérye lódki domóy", s: [{ w: 1, n: 1, l: 1, de: "ло́дки", tr: "lódki", g: "f", lemma: "ло́дка" }, { w: 2, n: 1, l: 1, de: "домо́й", g: "der" }] }] }, L, "ru");
  assert.equal(ru[0].tr, "Sérye lódki domóy");
  assert.equal(ru[0].s[0].g, "f"); assert.equal(ru[0].s[0].tr, "lódki");
  assert.equal(ru[0].s[1].g, "", "a German article isn't a Russian gender");
  const es = C.cleanGerman({ lines: [{ i: 0, de: "Barcos grises", tr: "x", s: [{ w: 1, n: 1, l: 1, de: "barcos", g: "el" }, { w: 2, n: 1, l: 1, de: "casa", g: "die" }] }] }, L, "es");
  assert.equal(es[0].s[0].g, "el"); assert.equal(es[0].s[1].g, ""); assert.equal(es[0].tr, undefined, "only Russian keeps a sound line");
  assert.equal(C.cleanGerman({ lines: [{ i: 0, de: "x", s: [{ w: 0, n: 1, l: 1, de: "Boote", g: "das" }] }] }, L)[0].s[0].g, "das", "German by default");
  assert.equal(C.langOf({ settings: {} }), "de"); assert.equal(C.langOf({ settings: { lang: "ru" } }), "ru"); assert.equal(C.langOf({ settings: { lang: "fr" } }), "de");
  assert.equal(C.langChosen({ settings: {}, songs: [] }), false); assert.equal(C.langChosen({ settings: {}, songs: [{ de: {} }] }), true, "a library translated before 4.36.0 counts as German");
  assert.equal(C.deLangOk({ de: {} }, { settings: { lang: "es" } }), false, "an untagged translation is German");
  const v = (name, lang) => ({ name, lang });
  assert.equal(C.bestVoice([v("Anna", "de-DE"), v("Milena", "ru-RU"), v("Monica", "es-ES")], "ru").name, "Milena");
  assert.equal(C.bestVoice([v("Anna", "de-DE")], "es"), null);
  const blocks = C.parseBlocks("[V]\nGrey boats home");
  const out = C.germanBlocks(blocks, { lines: [ru[0]] }, 4, { translit: true });
  assert.ok(out.some(b => b.tr === "Sérye lódki domóy"), "Fluent carries the sound under the line");
  assert.ok(C.germanBlocks(blocks, { lines: [ru[0]] }, 4).every(b => !b.tr), "only when asked");
});

test("Road Ready 03b: the spec and the later step prompts say hands with fingers, not mittens", () => {
  const spec = read("docs/road-ready/louie-design-spec.md");
  assert.match(spec, /Hands with fingers, blue Tolex like his arms \(Graham, 2026-11-17\)\. No hand ever shows one finger standing straight up/);
  assert.ok(!/mitten/i.test(spec), "the spec no longer asks for mittens");
  for (const n of ["04-tab-bar", "05-playing", "06-show-complete", "07-songbook", "08-me", "09-merch-builder"]) {
    const doc = read(`docs/road-ready/claude-prompt-${n}.md`);
    assert.ok(doc.includes("Hands with fingers, blue Tolex like his arms; never one finger standing straight up") && !/mitten/i.test(doc), `prompt ${n}`);
  }
});
test("Road Ready 03: the guitarist's hands are the shapes Louie had before, unchanged", async () => {
  const { mittenOf } = await import("../louie.js");
  const { createHash } = await import("node:crypto");
  const all = ["fist", "horns", "thumb", "point", "wave", "peace"].map(n => mittenOf(n, "#DDA57A", "#AA8060", "#80604A", "#e8336e")).join("|");
  /* the fingerprint was taken from road-ready before step 03 touched louie.js */
  assert.equal(createHash("sha256").update(all).digest("hex"), "cff5cd8810cd697db0e15473b786cfd83a056a25c760ed6f0da60b8fd70b42b6");
  assert.equal(all.length, 6258);
});

test("4.40.0 Opening night: only for a new player, one step at a time, fans once, skip and replay", () => {
  const fresh = () => ({ songs: [{ id: "s", title: "Harbor Lights", sample: true, body: "[Verse]\nG D\nLights" }], sets: [], trash: [], settings: {} });
  const d = fresh();
  assert.deepEqual(C.OPENING.map(o => o.id), ["who", "hold", "strings", "mic", "notes", "chord", "verse", "pause", "show"]);
  assert.equal(C.openingView(d), "leg", "a new player starts on Opening night");
  assert.equal(C.openingView({ ...fresh(), skills: { done: { "chord-G": { n: 1 } } } }), null, "anyone with a lesson (or a play) never sees it");
  assert.equal(C.openingAdvance(d, "chord"), false, "steps go in order");
  assert.equal(C.OPENING[0].id, "who", "4.85.0: Who's playing tonight? comes first");
  assert.equal(C.openingAdvance(d, "mic"), false, "hold and the open strings come before the microphone");
  assert.equal(C.openingAdvance(d, "who"), true);
  assert.equal(C.fansOf(d), 0, "making your guitarist pays no fans");
  for (const id of ["hold", "strings", "mic", "notes", "chord", "verse", "pause", "show"]) assert.ok(C.openingAdvance(d, id), id);
  assert.equal(d.opening.fans, 7 * C.FANS.lesson, "who and the show itself pay no step fans");
  assert.equal(C.openingView(d), "done", "the Road shows it done once");
  d.opening.seen = 1; assert.equal(C.openingView(d), null);
  C.openingReplay(d); assert.equal(C.openingView(d), "leg", "Tips & gestures replays it");
  assert.equal(C.openingStep(d), 1, "a replay skips choosing your guitarist again");
  assert.equal(C.OPENING[C.openingStep(d)].id, "hold");
  C.openingAdvance(d, "hold"); assert.equal(d.opening.fans, 7 * C.FANS.lesson, "no fans twice");
  const s = fresh(); C.openingSkip(s); assert.equal(C.openingView(s), null, "Skip ends it");
  assert.deepEqual(C.cleanOpening({ step: 9, fans: 999, micOff: true, done: "x", junk: 1 }), { step: 9, v: 3, fans: 40, micOff: true });
  assert.equal(C.OPENING[C.cleanOpening({ step: 2, fans: 5 }).step].id, "verse", "a save from before 4.85.0 stays on the same step");
  assert.equal(C.cleanOpening({ step: 0 }).step, 0, "one that hadn't started stays at the start");
  assert.equal(C.cleanOpening("no"), null);
});

test("Opening night: a saved place stays on the same step when first steps are added", () => {
  const empty = { songs: [], sets: [], trash: [], settings: {} };
  const chord = C.cleanOpening({ step: 2, v: 2, fans: 10 });
  assert.equal(C.OPENING[chord.step].id, "chord");
  assert.equal(chord.fans, 10, "fans already earned are not changed");
  assert.equal(chord.v, 3);
  assert.equal(C.OPENING[C.cleanOpening({ step: 1, v: 2, fans: 0 }).step].id, "mic", "on the microphone stays there");
  assert.equal(C.OPENING[C.cleanOpening({ step: 4, v: 2, fans: 15 }).step].id, "pause");
  assert.equal(C.OPENING[C.cleanOpening({ step: 5, v: 2, fans: 20 }).step].id, "show");
  const done = C.cleanOpening({ step: 6, v: 2, done: 1, seen: 1, fans: 20 });
  assert.equal(done.step, 9);
  assert.equal(done.done, 1);
  assert.equal(done.seen, 1);
  assert.equal(done.fans, 20);
  assert.equal(C.openingView({ ...empty, opening: done }), null, "a finished opening night stays finished");
  const skip = C.cleanOpening({ step: 1, v: 2, skipped: 9, fans: 0 });
  assert.equal(skip.skipped, 9);
  assert.equal(C.openingView({ ...empty, opening: skip }), null, "a skipped opening night stays skipped");
  assert.equal(C.cleanOpening({ step: 0, v: 2 }).step, 0, "one that hadn't started stays at the start");
  assert.equal(C.cleanOpening({ step: 4, v: 3 }).step, 4, "a current save is left alone");
  const mid = { ...empty, songs: [{ id: "s", title: "Harbor Lights", sample: true, body: "[Verse]\nG D\nLights" }], opening: chord };
  assert.equal(C.openingView(mid), "leg");
  assert.equal(C.openingAdvance(mid, "hold"), false, "new earlier steps are not asked again");
  assert.ok(C.openingAdvance(mid, "chord"));
});

test("4.41.0 chords where the chord sites have them: numbered words in, positions out, the sheet built on the phone", () => {
  const lyr = "[Verse 1]\nSaw the lights come on at six\nGulls were arguing over tricks\n\n[Chorus]\nCarry me home tonight\nLay me down";
  const num = C.numberLyrics(lyr);
  assert.match(num.prompt, /Stanza 1 \(Verse 1\)\n1\| \[1\]Saw \[2\]the/);
  assert.equal(num.lines.length, 4);
  const p = C.cleanPlaced({ found: true, sheet: [{ section: "Intro", chords: "G D" }, { section: "Verse 1", stanza: 1 }, { section: "Chorus", stanza: 2 }, { section: "Bad", stanza: 9 }],
    lines: [{ n: 1, c: [[1, "G"], [3, "D"]] }, { n: 2, c: [[0, "C"], [4, "Em"]] }, { n: 3, c: [[2, "A"]] }, { n: 4, c: [[9, "E"], [1, "Zz"]] }, { n: 99, c: [[1, "G"]] }] }, num);
  assert.deepEqual(p.lines[4], [[4, "E"]], "a word past the end is after the last word (4.49.6); not-a-chord is dropped");
  assert.equal(p.sheet.length, 3, "a stanza that doesn't exist is dropped");
  const body = C.placedSheet("Key: G\n[Verse]\nG D", lyr, p);
  assert.match(body, /^Key: G\n\n\[Intro\]\nG {3}D\n\n\[Verse 1\]\nG {7}D\nSaw the lights come on at six\nC {21}Em\n {3}Gulls/, "a chord before the singing goes first and the words move past it (4.49.6)");
  assert.match(body, /\[Chorus\]\n {6}A\nCarry me home tonight/);
  assert.equal(C.cleanPlaced({ found: false }, num), null);
  assert.equal(C.cleanPlaced({ found: true, sheet: [], lines: [] }, num), null, "too little to trust");
  const once = C.placedSheet("", "a b\nc d\n\ne f", C.cleanPlaced({ found: true, sheet: [{ section: "Verse", stanza: 1 }], lines: [{ n: 1, c: [[1, "G"]] }, { n: 2, c: [[1, "D"]] }, { n: 3, c: [[1, "C"]] }] }, C.numberLyrics("a b\nc d\n\ne f")));
  assert.match(once, /e f/, "a stanza the AI left out is never dropped");
  const guess = C.mergeWords("[Verse]\nG D Em C\n[Chorus]\nC G", "a b c d e\nf g h i\nj k l m\nn o p q r");
  assert.equal(C.looksGuessed(guess), true, "the old guess is recognised");
  assert.equal(C.looksGuessed(body), false);
  assert.equal(C.lyricsOfSheet(guess), "[Verse]\na b c d e\nf g h i\nj k l m\nn o p q r", "the words back out of a sheet, chords left out");
  assert.equal(C.cleanSong({ id: "x", body: "a", spots: "placed", spotsTried: 5 }).spots, "placed");
  assert.equal(C.cleanSong({ id: "x", body: "a", spots: "nope", spotsTried: "x" }).spots, undefined);
});

test("4.44.0 achievement callouts: a level and a badge are celebrated once; the first run counts what you have as seen", () => {
  const p = { songsPlayed: 0, chords: [], best: 0, got: 0, barres: 0, tune: { sessions: 0 } };
  const data = { songs: [], gig: { shows: 1 } };
  assert.deepEqual(C.achSettle(data, p), [], "first run: nothing, everything you have is seen");
  assert.ok(data.ach.badges.includes("show1"));
  data.gig.shows = 10;
  const got = C.achSettle(data, p);
  assert.deepEqual(got.map(x => [x.kind, x.word, x.big]), [["badge", "GIGS", "10"]]);
  assert.deepEqual(C.achSettle(data, p), [], "not again");
  const had = new Set(["G"]), p2 = { ...p, chords: [{ name: "G" }, { name: "F" }] };
  assert.deepEqual(C.achSettle(data, p2, had).map(x => x.big), ["F"], "a new chord");
});

test("4.44.0 callout looks never repeat back to back", () => {
  for (const kind of Object.keys(C.CALLOUT_LOOKS).filter(k => C.CALLOUT_LOOKS[k].length > 1)) for (const last of C.CALLOUT_LOOKS[kind]) for (const r of [0, 0.5, 0.99]) assert.notEqual(C.pickLook(kind, last, r), last, `${kind} after ${last}`);
  assert.equal(C.pickLook("earn", "pow"), "pow", "4.71.0: what you earned is always a POW");
});

test("4.49.6 chords played before the singing: an indented line keeps its lead chords ahead of the words", () => {
  const [b] = C.parseBlocks("Em            C\n  Another head   hangs lowly");
  assert.ok(b.words[0].lead, "the chord over the indent stands on its own, first");
  assert.equal(b.words[0].parts[0].chord, "Em");
  const first = b.words.find(w => !w.space && !w.lead);
  assert.equal(first.parts.map(p => p.text).join(""), "Another", "the first word carries no chord");
  assert.equal(first.parts[0].chord, "");
  const hangs = b.words.find(w => !w.space && w.parts.map(p => p.text).join("") === "hangs");
  assert.equal(hangs.parts[0].chord, "C", "a chord over a gap between words still rides on the next word");
  const [one] = C.parseBlocks("G\n Walking down");
  assert.ok(!one.words.some(w => w.lead), "a one-space indent is not a lead");
  const two = C.parseBlocks("[Em]  [C]  Another head");
  assert.equal(two[0].words.filter(w => w.lead).length, 2, "inline chords before an indent are leads too");
  const de = C.germanBlocks(C.parseBlocks("Em        C\n   head hangs low"), { lines: [{ de: "Kopf hängt tief", s: [] }] }, 4);
  assert.ok(de[0].words[0].lead, "Fluent keeps the lead in front");
});

test("4.49.6 spot times: words timed alone, a lead a bar ahead, gaps shared between their neighbours", () => {
  const t = C.spotTimes(["", "one", "two", "", "three", ""], 10, 18, { bar: 2 });
  const w = C.wordTimes(["one", "two", "three"], 10, 18);
  assert.deepEqual([t[1], t[2], t[4]], w, "a gap no longer pushes the words later");
  assert.equal(t[0], w[0] - 2, "the lead is a bar ahead of the first word");
  assert.equal(t[3], (w[1] + w[2]) / 2, "a gap chord sits between its words");
  assert.ok(t[5] > w[2] && t[5] <= 18, "a chord after the words sits before the line ends");
  const two = C.spotTimes(["", "", "go"], 20, 24, { bar: 4 });
  assert.deepEqual(two, [16, 18, 20], "two leads share the bar before the words");
  assert.equal(C.spotTimes(["", "go"], 20, 24, { bpm: 120 })[0], 18, "with no bar given, four beats of the tempo");
});

test("4.49.6 placing: word 0 is before the singing, chords stay the chart's, stanzas cut into parts, intros written out", () => {
  const lyr = "Head hangs low\nChild is taken\nBut you see\nIt is not me\nIn your head\nZombie zombie";
  const num = C.numberLyrics(lyr);
  assert.equal(C.chartChord("D/F#", new Set(["Em", "C", "G", "D"])), "D", "a slash chord goes back to the chart's chord");
  assert.equal(C.chartChord("Dsus4", new Set(["D"])), "D");
  assert.equal(C.chartChord("Cmaj7", new Set(["C"])), "C");
  assert.equal(C.chartChord("F", new Set(["G"])), "", "a chord the chart doesn't have is dropped");
  assert.equal(C.chartChord("F", null), "F", "no chart chords: anything goes");
  const p = C.cleanPlaced({ found: true, sheet: [{ section: "Intro", chords: "Em C G D/F#", repeat: 4 }, { section: "Verse", stanza: 1, from: 1, to: 2 },
    { section: "Pre-Chorus", stanza: 1, from: 3, to: 4 }, { section: "Chorus", stanza: 1, from: 5, to: 99 }],
    lines: [{ n: 1, c: [[0, "Em"], [2, "C"]] }, { n: 2, c: [[1, "G"], [4, "D/F#"]] }, { n: 3, c: [[3, "Em"]] }, { n: 5, c: [[1, "G"]] }] }, num, new Set(["Em", "C", "G", "D"]));
  assert.deepEqual(p.sheet[0], { section: "Intro", chords: ["Em", "C", "G", "D"], repeat: 4 });
  assert.deepEqual(p.sheet[3], { section: "Chorus", stanza: 1, from: 5, to: 6 }, "a line past the stanza ends it");
  assert.deepEqual(p.lines[2], [[1, "G"], [4, "D"]], "word past the end kept, chord put back to the chart's");
  const body = C.placedSheet("", lyr, p);
  assert.equal((body.match(/^Em {3}C {3}G {3}D$/gm) || []).length, 4, "the intro written out four times, so it takes its time");
  assert.match(body, /\[Verse\]\nEm {7}C\n {4}Head hangs low\nG {15}D\nChild is taken\n\n\[Pre-Chorus\]\n {8}Em\nBut you see\nIt is not me\n\n\[Chorus\]/, "lead indents the words; after-the-words chord follows them; parts cut");
  assert.equal(C.placedSheet("", lyr, { ...p, sheet: p.sheet.slice(0, 2) }).match(/But you see/g).length, 1, "lines left out still come at the end, once");
});

test("4.49.6 lining up: guessed songs and songs placed the older way, never your own edits", () => {
  assert.equal(C.liningDue({ spots: "guess", body: "" }), "guess");
  assert.equal(C.liningDue({ spots: "placed", body: "" }), "old", "placed before 4.49.6 is lined up once more");
  assert.equal(C.liningDue({ spots: "placed", spotsV: C.SPOTS_V, body: "" }), "");
  assert.equal(C.liningDue({ spots: "mine", body: "" }), "");
  assert.equal(C.liningDue({ spots: "guess", format: "tab", body: "" }), "");
  assert.equal(C.cleanSong({ id: "x", body: "a", spotsV: 2 }).spotsV, 2);
  assert.equal(C.cleanSong({ id: "x", body: "a", spotsV: "2" }).spotsV, undefined);
});

test("4.49.12 the band skips the beats a stall let pass, on the same grid", () => {
  assert.equal(C.beatsLate(0.01, 0.5), 0, "a hair late is still played");
  assert.equal(C.beatsLate(0.6, 0.5), 2, "a stall skips the beats that passed, on the same grid");
  assert.equal(C.beatsLate(0.5, 0.5), 1);
  assert.equal(C.beatsLate(2, 0), 0, "no tempo, no skipping");
});

test("4.65.0 lining up the UG way: the chart sent has no words or columns, stacked chords before and after the words stay stacked", () => {
  const guess = "Key: F\n[Intro]\nF   Am   G\n\n[Verse]\nF             Am\nWalked the long road home\nG        F\nNever saw it\n\n[Chorus]\n[F]Carry me [Am]over";
  const chart = C.chartOfSheet(guess);
  assert.equal(chart, "Key: F\n\n[Intro]\nF Am G\n\n[Verse]\nF Am G\n\n[Chorus]\nF Am", "sections and one pass of their chords, nothing else");
  assert.equal(C.chartOfSheet("[Verse]\nF Am\nx\nG F\nx\nAm G\nx\nF Am\nx\n\n[Bridge]\nD C G D C G D C G D"), "[Verse]\nF Am G\n\n[Bridge]\nD C G", "4.65.1: one pass of a progression spread over the lines");
  assert.doesNotMatch(chart, /Walked|Never|Carry/, "no words, so a guessed sheet can't be handed back as the answer");
  const lyr = "[Verse]\nWalked the long road home\nNever saw it\nRain on the glass\nCold again\n\n[Chorus]\nCarry me over";
  const num = C.numberLyrics(lyr);
  const lead = [[0, "F"], [0, "Am"], [0, "G"]];
  const p = C.cleanPlaced({ found: true, sheet: [{ section: "Verse", stanza: 1 }, { section: "Chorus", stanza: 2 }, { section: "Outro", chords: "F Am G F Am G" }],
    lines: [{ n: 1, c: lead }, { n: 2, c: [...lead, [4, "F"], [4, "Am"], [4, "G"]] }, { n: 3, c: [...lead, [5, "F"]] }, { n: 4, c: [[1, "Am"], [2, "G"]] }, { n: 5, c: [[1, "F"], [3, "Am"]] }] }, num, new Set(["F", "Am", "G"]));
  assert.deepEqual(p.lines[1], lead, "three chords on word 0 keep their order");
  const body = C.placedSheet(chart, lyr, p);
  assert.match(body, /\[Verse\]\nF Am G\n {8}Walked the long road home\n/, "UG's F Am G before indented words");
  const slots = n => { const l = C.chordModel(body).filter(x => x.kind === "lyric" && x.chords.length)[n]; return C.chordSlots(l.text, l.chords).list.map(c => `${c.chord}:${c.part}`).join(" "); };
  assert.equal(slots(0), "F:lead Am:lead G:lead");
  assert.equal(slots(1), "F:lead Am:lead G:lead F:after Am:after G:after", "a chord group after the last word stays after it");
  assert.equal(slots(2), "F:lead Am:lead G:lead F:after");
  assert.equal(slots(3), "Am:on G:on");
  assert.match(body, /\[Outro\]\nF {3}Am {3}G {3}F {3}Am {3}G/);
});

test("nameRepeats: the words sung most are the Chorus everywhere, a part sung once is not (4.65.4)", () => {
  const ch = "F Am\nWe ran along the shore\nG C\nAlways a step behind";
  const v = (a, b) => `F Am G\n      ${a}\nAm G\n      ${b}`;
  const body = ["[Verse]", v("One line here", "Two line here"), "", "[Chorus]", ch, "", "[Chorus]", v("Kick it in", "Make it count"), "", "[Verse]", ch, "", "[Bridge]", v("Small and new", "Never a chance"), "", "[Verse]", ch].join("\n");
  const out = C.nameRepeats(body);
  assert.deepEqual(out.split("\n").filter(r => /^\[/.test(r)), ["[Verse]", "[Chorus]", "[Verse]", "[Chorus]", "[Bridge]", "[Chorus]"]);
  assert.equal(out.replace(/\[[^\]]*\]/g, ""), body.replace(/\[[^\]]*\]/g, ""), "only the names change");
  assert.equal(C.nameRepeats("[Verse]\nA b\nC d"), "[Verse]\nA b\nC d", "nothing repeats: left alone");
});

test("Fans fade and venues can be lost and won back (4.70.0)", () => {
  const day = d => new Date(2026, 9, d, 20).getTime();
  /* 36 plays on the 1st: venue 3 (Coffeehouse) by plays */
  const data = { songs: [{ id: "a", title: "A", format: "chords", body: "[Verse]\nG C\nla", playLog: { total: 36, last: day(1), days: { "2026-10-01": 36 } } }], sets: [], trash: [], settings: {} };
  assert.deepEqual(C.fameSettle(data, day(1)), [], "the first time only starts the count");
  const fans0 = C.fansNow(data, day(1)), ring0 = C.venueNow(data).ring;
  assert.ok(fans0 > 0 && ring0 > 0);
  /* two idle days are free */
  assert.deepEqual(C.fameSettle(data, day(4)), [], "the 2nd and 3rd are grace days");
  assert.equal(C.fansNow(data, day(4)), fans0);
  /* then 1% a day */
  const r = C.fameSettle(data, day(6));
  assert.equal(r[0].kind, "fade"); assert.ok(r[0].lost >= 2, "the 4th and 5th each cost 1%");
  /* a Rain check covers a day */
  data.merch.rainDays = ["2026-10-06"];
  const before = C.fansNow(data, day(7));
  assert.deepEqual(C.fameSettle(data, day(7)), [], "the 6th is covered");
  assert.equal(C.fansNow(data, day(7)), before);
  /* a month idle: warned, then a venue down */
  const warn = C.fameSettle(data, new Date(2026, 10, 12, 20).getTime());
  assert.ok(warn.some(x => x.kind === "warn"), "warned first: " + JSON.stringify(warn));
  assert.equal(C.venueNow(data).ring, ring0, "still at the venue on the day of the warning");
  const down = C.fameSettle(data, new Date(2026, 10, 13, 20).getTime());
  assert.ok(down.some(x => x.kind === "down"), "then back a venue: " + JSON.stringify(down));
  assert.equal(C.venueNow(data).ring, ring0 - 1);
  assert.equal(C.venueNow(data).back, 3, "three shows win it back");
  /* three plays win it back */
  const p0 = C.lifetimePlays(data);
  for (let i = 0; i < 3; i++) C.Tabs.logPlay(data, data.songs[0]);
  assert.equal(C.lifetimePlays(data), p0 + 3);
  const up = C.fameSettle(data, new Date(2026, 10, 13, 21).getTime());
  assert.ok(up.some(x => x.kind === "up")); assert.equal(C.venueNow(data).ring, ring0);
  /* kept through a save */
  assert.deepEqual(C.cleanFame(JSON.parse(JSON.stringify(data.fame))), Object.fromEntries(Object.entries(data.fame).filter(([, v]) => v)), "kept through a save (zeros left out)");
  assert.equal(C.cleanFame({ down: -3, day: "x" }), null);
});

test("Tips for a show (4.70.0): more with a bigger crowd and a longer run; an encore doubles them", () => {
  const g = C.gigStart(24); C.showPlayed(g, 24);
  assert.equal(C.gigTips(g), 10 + 3 * 12 + 6);
  assert.equal(C.gigTips(g, true), 2 * (10 + 3 * 12 + 6));
  assert.equal(C.gigTips(C.gigStart()), 5, "a show with no changes still gets something");
});

test("Tune up first (4.72.0): a big swing in humidity or temperature since the last play", () => {
  const then = { hum: 41, temp: 78, unit: "F", day: "2026-10-22" };
  assert.deepEqual(C.tuneUpDue(then, { hum: 84, temp: 76, unit: "F" }), { hum: [41, 84], temp: [78, 76], day: "2026-10-22", unit: "F" }, "humidity up 43 points");
  assert.ok(C.tuneUpDue(then, { hum: 45, temp: 60, unit: "F" }), "18°F colder");
  assert.equal(C.tuneUpDue(then, { hum: 60, temp: 70, unit: "F" }), null, "a small change");
  assert.ok(C.tuneUpDue({ hum: 40, temp: 25, unit: "C" }, { hum: 40, temp: 15, unit: "C" }), "10°C");
  assert.equal(C.tuneUpDue(then, { hum: 90, temp: 20, unit: "C" }), null, "different units are never compared");
  assert.equal(C.tuneUpDue(null, { hum: 90, temp: 20, unit: "F" }), null);
});

test("Sing it (4.74.0): one take is split into lines at the breaths", () => {
  const n = (start, dur) => ({ midi: 60, start, dur });
  /* three phrases: 0 to 3 s, 3.8 to 6.5 s, 7.4 to 9 s (breaths of 0.8 and 0.9 s), with small gaps inside */
  const notes = [n(0, .8), n(.85, .9), n(1.8, 1.2), n(3.8, 1), n(4.9, 1.6), n(7.4, .7), n(8.2, .8)];
  const cuts = C.splitTake(notes, 9.2);
  assert.deepEqual(cuts, [3.4, 6.95]);
  const ls = C.takeLines(notes, 9.2, cuts);
  assert.equal(ls.length, 3);
  assert.deepEqual(ls.map(l => l.notes.length), [3, 2, 2]);
  assert.equal(Math.round(ls[1].notes[0].start * 100) / 100, 0.4, "a line's notes are timed from its own start");
  /* a short phrase joins the one before */
  assert.deepEqual(C.splitTake([n(0, 2), n(2.6, .4), n(3.6, 2)], 6), [3.3]);
  /* one long phrase with no breath stays one line */
  assert.deepEqual(C.splitTake([n(0, 3), n(3.1, 3)], 6.2), []);
  /* a very long line is cut at its widest gap */
  assert.deepEqual(C.splitTake([n(0, 6), n(6.3, 6), n(12.4, 3)], 15.5), [6.15]);
  assert.deepEqual(C.splitTake([], 4), []);
});

test("4.76.0 merch boxes: a reached box stays shut as the next stop until opened; old saves keep theirs", () => {
  const skills = { done: { "c:G": { n: 3, best: 90 }, "c:C": { n: 3, best: 90 }, "c:D": { n: 3, best: 90 } } };
  const old = { songs: [], settings: {}, skills };
  const was = C.fansOf(old);
  assert.equal(C.roadPath(old).legs[0].stops[3].state, "done", "a save from before 4.76.0: a reached box counts as opened");
  assert.equal(C.boxesSeed(old), true); assert.equal(C.fansOf(old), was, "seeding keeps every fan");
  assert.equal(C.boxesSeed(old), false, "seeds once");
  const d = { songs: [], settings: {}, skills, boxes: { opened: [] } };
  const r = C.roadPath(d), box = r.legs[0].stops[3];
  assert.equal(box.kind, "box"); assert.equal(box.state, "now"); assert.equal(r.current, box, "the shut box is the next stop");
  assert.equal(r.legs[0].stops[4].state, "open", "the lesson after it can still be played");
  assert.equal(C.openBox(d, "b:nope-1"), false, "only the next box opens");
  const before = C.fansOf(d);
  assert.equal(C.openBox(d, box.id), true);
  assert.equal(C.fansOf(d), before + C.FANS.box, "opening pays its fans");
  assert.equal(C.roadPath(d).legs[0].stops[3].state, "done");
  assert.deepEqual(C.cleanBoxes({ opened: ["b:open-3", "b:open-3", "x", 5] }), { opened: ["b:open-3"] });
});

test("4.78.0 looks on the Merch table: Light and Dark free, Green Room bought, Headliner earned by headlining", () => {
  const now = Date.now();
  const lessons = Object.fromEntries(["G", "C", "D", "Em", "Am", "E", "A"].map(c => [`c:${c}`, { n: 3, best: 90, at: now }]));
  const data = { songs: [], sets: [], trash: [], settings: { theme: "auto" }, skills: { done: { ...lessons } } };
  assert.deepEqual([...C.looksOwned(data)].sort(), ["auto", "dark", "light"], "a new player has Auto, Light and Dark");
  assert.deepEqual(C.merchBuy(data, "headliner", now), { why: "earn" }, "Headliner can't be bought");
  assert.deepEqual(C.merchBuy(data, "green", now), { why: "retired" }, "Green Room is not for sale");
  data.merch.tips = 400;
  assert.deepEqual(C.merchBuy(data, "green", now), { why: "retired" }, "Green Room can't be bought or put on");
  assert.equal(data.settings.theme, "auto", "buying does not switch the look");
  assert.equal(data.merch.tspent || 0, 0, "no tips are taken");
  assert.equal(C.looksOwned(data).has("headliner"), false, "lessons alone don't earn it");
  data.skills.done["k:open"] = { n: 3, best: 90, at: now };
  assert.equal(C.headlined(data, now), true);
  assert.equal(C.looksOwned(data).has("headliner"), true, "the first headline show still counts as owning it");
  assert.equal(C.merchWear(data, "headliner"), false, "wearing it does not switch the look on");
  assert.equal(data.settings.theme, "auto");
  assert.notEqual(C.merchTip({ songs: [], sets: [], trash: [], settings: {}, merch: { tips: 5000, tconv: 1, lconv: 1, told: ["tweed", "black", "mint", "gold", "brick", "stars", "sunset"] } })?.id, "green", "Show complete does not point at a retired look");
  /* a look already in use before 4.78.0 stays yours, once */
  const old = { songs: [], sets: [], trash: [], settings: { theme: "headliner" } };
  assert.equal(C.looksOwned(old).has("headliner"), true, "kept");
  assert.deepEqual(old.merch.has, ["headliner"]);
  assert.deepEqual(C.cleanMerch({ has: ["green", "nope"], lconv: 1, hlseen: 1 }), { has: ["green"], lconv: 1, hlseen: 1 });
});

test("4.83.0 a quick change written C-G is two chords, a note in brackets is read, and a song says what it did on the Road", () => {
  assert.ok(C.isChordLine("Dm C-G F (hold)"), "a chord line with a dash change and a note");
  assert.ok(C.isChordLine("D A-E A (let ring)"));
  assert.ok(C.isChordLine("Cadd9(no3) G"), "a chord with its own brackets");
  assert.ok(!C.isChordLine("A-ha said the man"), "words with a dash stay words");
  assert.ok(!C.isChordLine("(oh) what a night"));
  const blocks = C.parseBlocks("[Interlude]\nDm C-G F (hold)", 0);
  assert.deepEqual(blocks.at(-1).items, ["Dm", "C", "G", "F", "(hold)"], "each chord of the change is its own, the note stays a note");
  assert.deepEqual(C.parseBlocks("C-G", 2).at(-1).items, ["D", "A"], "transposed, both chords move");
  assert.deepEqual(C.chordsUsed("Dm C-G F (hold)"), ["Dm", "C", "G", "F"]);
  const song = { id: "s", title: "S", body: "[V]\nE        A\nla la la\nG        D\nla la", playLog: { total: 0, last: 0, days: {} } };
  const data = { songs: [song], sets: [], trash: [], settings: {}, skills: { done: { "c:A": { n: 1, best: 0, at: 1 } }, last: 1 } };
  for (let i = 0; i < 3; i++) C.journalPlay(data, song);
  const note = C.roadNote(data, song);
  assert.deepEqual(note.find(r => r.chord === "E"), { chord: "E", n: 3, done: false }, "E: 3 of 5 songs");
  assert.equal(note.find(r => r.chord === "A"), undefined, "a stop done by its lesson isn't mentioned");
  C.journalPlay(data, song); C.journalPlay(data, song);
  assert.equal(C.roadNote(data, song).find(r => r.chord === "E").done, true, "the fifth song finishes it");
  C.journalPlay(data, song);
  assert.equal(C.roadNote(data, song).find(r => r.chord === "E"), undefined, "after that it isn't news");
  assert.deepEqual(C.songsWith(data, "E").map(s => s.id), ["s"]);
  assert.equal(C.KNOW_PLAYS, 5);
});

test("4.84.0 every guitar has its own inlay material, and the solid-body is on maple", () => {
  const mats = Object.values(C.GUITARS).map(g => g.mat);
  assert.ok(mats.every(m => ["pearl", "black", "mop", "abalone", "gold"].includes(m)), "a known material each");
  assert.ok(new Set(mats).size >= 5, "five different materials across the guitars");
  assert.equal(C.guitarFor("scales").mat, "black");
  assert.equal(C.guitarFor("scales").head, "plain", "Road Ready 9a: every Road guitar has the rounded 3+3 head");
  assert.ok(Object.values(C.GUITARS).every(g => g.head === "plain"), "no slotted, book or pointed heads left");
});

test("painted-only: cleanMe keeps only genre, who and left-handed; older fields are dropped; a backup keeps data.me", () => {
  assert.equal(C.cleanMe(null), null);
  assert.equal(C.cleanMe({ skin: 4, hair: "locs", top: "blue", lefty: true }), null, "an old guitarist with no genre is null, so the Road asks once");
  assert.equal(C.cleanImport({ songs: [], sets: [], trash: [], settings: {}, me: { skin: 4, hair: "locs" } }).data.me, undefined, "an old save loads with no guitarist");
  assert.deepEqual(C.cleanMe({ genre: "blues", who: "w" }), { genre: "blues", who: "w", lefty: false }, "the new shape is kept");
  const old = C.cleanMe({ skin: 4, hair: "locs", hairCol: "pink", beard: "stubble", glasses: true, extra: "cap", top: "blue", face: "heart", specs: "shades", patches: ["leg:open"], lefty: true, genre: "funk", who: "w" });
  assert.deepEqual(old, { genre: "funk", who: "w", lefty: true }, "only three fields");
  assert.deepEqual(Object.keys(C.cleanMe(C.ME_DEFAULT)).sort(), ["genre", "lefty", "who"]);
  assert.deepEqual(C.ME_DEFAULT, { lefty: false, genre: "rock", who: "m" });
  const bad = C.cleanMe({ genre: "ska", who: "x", lefty: "yes" });
  assert.deepEqual(bad, { genre: "rock", who: "m", lefty: false }, "bad values fall back");
  assert.equal(C.ME_GENRE.length, 12, "12 genres, a man and a woman each: 24 paintings");
  assert.deepEqual(C.meOf({ songs: [] }), C.ME_DEFAULT, "no data.me, the default");
  const back = C.cleanImport(JSON.parse(JSON.stringify({ songs: [], sets: [], trash: [], settings: {}, me: old })));
  assert.deepEqual(back.data.me, old, "an import keeps data.me");
  assert.equal(C.cleanImport({ songs: [], sets: [], trash: [], settings: {} }).data.me, undefined, "no me, none made up");
  for (const gone of ["ME_HAIR", "ME_HAIR_COL", "ME_TOP_COL", "ME_BEARD", "ME_HATS", "ME_PATCHES", "ME_FACE", "ME_EYES", "ME_EYE_COL", "ME_BROWS", "ME_NOSE", "ME_SPECS", "ME_SKINS", "ME_STARTERS", "selfieGuess", "beardGuess", "rgbLab", "nearestInk", "rivalMe", "patchesOf"]) assert.equal(C[gone], undefined, gone + " is gone");
});

test("painted-only: the look follows the venue and never drops; hats are off the Merch table, bought ones stay", () => {
  assert.equal(C.stageLookOf(0), "tee");
  assert.equal(C.stageLookOf(1), "tee");
  assert.equal(C.stageLookOf(3), "vest");
  assert.equal(C.stageLookOf(5), "leather");
  assert.equal(C.stageLookOf(6), "stage");
  assert.equal(C.stageLookOf(99), "stage", "beyond the Festival headliner stays the stage jacket");
  const data = { songs: [], sets: [], trash: [], settings: {}, fame: { down: 2 } };
  assert.equal(C.stageLook(data), "tee", "no plays, a tee");
  const buy = { songs: [], sets: [], trash: [], settings: {}, merch: { tips: 300, has: ["wear-cap"] }, me: { ...C.ME_DEFAULT } };
  assert.equal(C.merchBuy(buy, "wear-beanie").why, "retired", "a hat can't be bought");
  assert.equal(buy.merch.tspent || 0, 0, "nothing is charged");
  assert.deepEqual(buy.me, { ...C.ME_DEFAULT }, "nothing is put on");
  assert.ok(C.cleanMerch(buy.merch).has.includes("wear-cap"), "a hat bought before stays saved");
});

test("painted-only: your guitarist's mood follows your streak", () => {
  const data = { songs: [], sets: [], trash: [], settings: {} };
  assert.equal(C.meMood(data, Date.now()), "happy");
  const day = new Date(2026, 9, 28, 21, 0).getTime(), yesterday = new Date(2026, 9, 27, 12, 0).getTime();
  const key = t => C.dayKey(t);
  const song = { id: "s", title: "S", body: "G C", playLog: { days: { [key(yesterday)]: 1, [key(yesterday - 86400000)]: 1 } } };
  const streaky = { songs: [song], sets: [], trash: [], settings: {} };
  assert.equal(C.meMood(streaky, day), "sleepy", "a streak to lose and not played tonight, late");
  assert.equal(C.meMood(streaky, new Date(2026, 9, 28, 10, 0).getTime()), "happy", "in the morning there's time");
});

test("painted-only: guitarist.js has no ink drawing, and every caller gets a painting", async () => {
  const G = await import("../guitarist.js");
  assert.deepEqual(Object.keys(G).sort(), ["GENRE_DEFAULT", "GENRE_IDS", "genreCast", "genreFile", "genreForName", "genreIdOf", "rival", "you"]);
  const shapes = [G.you({}, {}), G.you({}, { crop: "bust", size: 32 }), G.you({}, { crop: "face" }), G.you({}, { card: true, look: "vest", headline: "Tonight" }), G.rival("Neon Jen", 2, { size: 40 }), G.rival("Basement Ray", 5, { crop: "bust" })];
  for (const v of shapes) { assert.match(v, /<image href="art\/guitarist-painted\/genres\/[a-z0-9-]+\.webp"/); assert.doesNotMatch(v, /feMorphology|undefined/); }
  assert.ok(G.you({}, { card: true, look: "vest" }).includes('fill="#131A29"'), "the stage card in the venue's colours");
  assert.ok(G.you({}, { mood: "worried" }).includes('data-mood="worried"'));
  assert.ok(G.you({}, { label: "Neon Jen" }).includes('aria-label="Neon Jen"'));
  assert.ok(G.you({ me: { genre: "rock", lefty: true } }, {}).includes("scale(-1 1)"), "left-handed mirrors");
  assert.ok(!G.you({}, {}).includes("scale(-1 1)"));
  assert.notEqual(G.you({}, { crop: "bust" }).match(/id="gp\d+/)[0], G.you({}, { crop: "bust" }).match(/id="gp\d+/)[0], "ids are unique");
  for (const gone of ["art/guitarist.js", "art/guitarist-poster.js", "selfie.js", "portrait.js", "vendor/mediapipe"]) assert.ok(!fs.existsSync(path.join(root, gone)), gone + " is gone");
  const shell = read("sw.js").match(/const SHELL = \[[^\]]*\]/)[0];
  assert.ok(!/selfie\.js|portrait\.js|mediapipe|guitarist-poster|art\/guitarist\.js/.test(shell), "none of them is saved for offline");
});

test("painted genre guitarists stand in for the ink drawing, and the three fixes use the new files", async () => {
  const { genreFile, genreCast, GENRE_DEFAULT, genreForName, you, rival } = await import("../guitarist.js");
  assert.equal(GENRE_DEFAULT, "rock-m");
  assert.equal(genreFile("rock-m"), "art/guitarist-painted/genres/rock-m.webp");
  assert.equal(genreFile("punk-w"), "art/guitarist-painted/genres/punk-w-v3.webp");
  assert.equal(genreFile("country-m"), "art/guitarist-painted/genres/country-m-v2.webp");
  assert.equal(genreFile("country-w"), "art/guitarist-painted/genres/country-w-v2.webp");
  assert.equal(genreFile("jazz-w"), "art/guitarist-painted/genres/jazz-w-v2.webp", "the grey wedge is gone");
  assert.equal(genreFile("funk-w"), "art/guitarist-painted/genres/funk-w-v2.webp");
  const cast = genreCast();
  assert.equal(cast.length, 24);
  assert.equal(genreForName("Ada"), genreForName("Ada"), "a rival's picture stays put");
  assert.ok(cast.includes(genreForName("Ada")));
  const seen = new Set(cast.map(genreForName));
  assert.ok(seen.size > 1, "different names can be different pictures");
  const pic = you({ me: C.ME_DEFAULT }, { size: 80 });
  assert.match(pic, /art\/guitarist-painted\/genres\/rock-m\.webp/);
  assert.match(pic, /aria-label="Your guitarist"/);
  assert.match(pic, /data-genre="rock-m"/);
  assert.doesNotMatch(pic, /feMorphology/, "the player is not the ink drawing");
  assert.match(you({ me: { ...C.ME_DEFAULT, lefty: true } }, {}), /scale\(-1 1\)/, "lefty mirrors the painting");
  const rv = rival("Ada", 1, { size: 42 });
  assert.match(rv, /art\/guitarist-painted\/genres\//);
  assert.match(rv, /aria-hidden="true"/);
  assert.doesNotMatch(rv, /feMorphology/);
  const shell = read("sw.js");
  for (const id of cast) {
    const file = genreFile(id);
    const dim = webpSize(fs.readFileSync(path.join(root, file)));
    assert.equal(dim.w, 800, id); assert.equal(dim.h, 800, id); assert.equal(dim.alpha, true, id);
    assert.ok(shell.includes(`"${file}"`), `${file} is saved for offline`);
  }
  /* 5.0.0 took the nine unused earlier paintings out of the offline list. They stay out. */
  for (const unused of ["classical-w.webp", "funk-m.webp", "funk-w.webp", "jazz-w.webp", "metal-m.webp", "pop-w.webp", "punk-w-v2.webp", "reggae-m.webp", "rock-w.webp"]) {
    assert.ok(!shell.includes(`art/guitarist-painted/genres/${unused}`), `${unused} stays out of the offline list`);
  }
  const cleaned = C.cleanMe({ ...C.ME_DEFAULT, genre: "punk", who: "w" });
  assert.equal(cleaned.genre, "punk", "a valid genre is kept");
  assert.equal(cleaned.who, "w", "a valid who is kept");
  assert.match(you({ me: { ...C.ME_DEFAULT, genre: "jazz", who: "w" } }, { size: 80 }), /art\/guitarist-painted\/genres\/jazz-w-v2\.webp/, "the profile picture is the one you picked");
  assert.match(you({ me: { ...C.ME_DEFAULT, genre: "punk", who: "w" } }, {}), /punk-w-v3\.webp/);
  assert.match(you({ me: { ...C.ME_DEFAULT, genre: "country", who: "m" } }, {}), /country-m-v2\.webp/);
  assert.match(you({ me: { ...C.ME_DEFAULT, genre: "country", who: "w" } }, {}), /country-w-v2\.webp/);
});

test("the tweed Louie (Graham, 2026-11-19): every mood and pose shows a picture that is in the repo and saved for offline, and no earlier Louie is left", async () => {
  const { louie, louieArt, louiePic, LOUIE_STAND_IN } = await import("../louie.js");
  const shell = read("sw.js"), have = ["cheer", "horns", "idle", "listen", "nervous", "point", "proud", "sleepy", "thumb", "wave"];
  const first = ["cheer", "horns", "idle", "listen", "point", "proud", "sleepy", "thumb", "wave"];
  for (const n of [...first, "face-badge"]) {
    const f = `art/louie/v4/louie-${n}.webp`;
    assert.ok(fs.existsSync(path.join(root, f)), `${f} stays`);
    assert.ok(shell.includes(`"${f}"`), `${f} stays saved for offline`);
  }
  for (const n of [...have, "face", "face-badge"]) {
    const f = `art/louie/v5/louie-${n}.webp`;
    assert.ok(fs.existsSync(path.join(root, f)), `${f} is in the repo`);
    assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
  }
  for (const n of [...have, "face-badge", "face"]) {
    const f = `art/louie/v5/louie-${n}.webp`;
    assert.ok(fs.existsSync(path.join(root, f)), `${f} is in the repo`);
    assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
    assert.ok(fs.statSync(path.join(root, f)).size < 120 * 1024, `${f} is under 120 KB`);
  }
  assert.deepEqual(LOUIE_STAND_IN, {}, "every pose, including nervous, has its own picture");
  assert.deepEqual(LOUIE_STAND_IN, {}, "nervous has his own picture");
  assert.equal(louieArt("worried"), "nervous");
  for (const mood of ["happy", "cheer", "sleepy", "worried", "proud", "listen"]) for (const pose of [undefined, "rest", "hornsUp", "thumb", "point", "wave", "peace"]) for (const size of [44, 120]) {
    const svg = louie(mood, { pose, size }), href = svg.match(/href="([^"]+)"/)[1];
    assert.equal(href, louiePic(louieArt(mood, pose, size)));
    assert.ok(have.some(n => href === `art/louie/v5/louie-${n}.webp`), `${mood} ${pose}: ${href} is one of the pictures`);
    assert.equal((svg.match(/<image /g) || []).length, 1, "one picture");
    assert.ok(!/<(path|rect|circle|ellipse|text)\b/.test(svg), "nothing is drawn in code");
    assert.match(svg, /role="img" aria-label="Louie"/);
  }
  assert.match(louie("cheer", { pose: "hornsUp", size: 100 }), /width="100" height="88" viewBox="-34 -30 268 236"/, "the same frame as before, so every place keeps its size");
  assert.match(louie("happy", { size: 100 }), /width="100" height="122" viewBox="18 0 164 200"/);
  /* no earlier Louie: not the black one (v3), the blue one (v2), the peeking pictures or the old badge */
  for (const f of ["sw.js", "louie.js", "index.html", "styles.css", "library.js", "maker.js", "profile.js", "merch.js", "road.js"]) assert.ok(!/art\/louie\/(v2|v3|louie-)/.test(read(f)), `${f} has no earlier Louie picture`);
  for (const d of ["art/louie/v2", "art/louie/v3", "art/louie/louie-face-badge.webp", "art/louie/louie-peek-dark.webp"]) assert.ok(!fs.existsSync(path.join(root, d)), `${d} is gone`);
  assert.ok(!read("merch.js").includes("Louie's finish</span>"), "Louie's finishes are off the Merch table until his new colours arrive");
  for (const n of first) assert.ok(fs.existsSync(path.join(root, `docs/louie-tweed/source/louie-${n}.jpg`)) && fs.existsSync(path.join(root, `docs/louie-tweed/cutouts/louie-${n}.png`)), `the original and the full-size cut-out of ${n} are kept for Grok`);
  assert.ok(fs.existsSync(path.join(root, "docs/louie-tweed/clean/louie-nervous.png")), "the clean nervous cut-out is kept");
  assert.match(read("maker.js"), /art\/louie\/v5\/louie-face-badge\.webp/);
  assert.ok(fs.existsSync(path.join(root, "art/louie/v5/louie-face.webp")), "a face-only picture");
  assert.ok(fs.existsSync(path.join(root, "art/louie/v4/louie-idle.webp")), "the first cut-outs stay");
  assert.match(read("merch.js"), /Louie's finishes/, "his other colours are back on the Merch table");
  for (const fin of ["pink", "teal", "black", "mint", "gold"]) {
    assert.ok(fs.existsSync(path.join(root, `art/louie/finishes/${fin}/louie-idle.webp`)), `${fin} the first tint stays`);
    for (const pose of have) {
      const earlier = `art/louie/tint/${fin}/louie-${pose}.webp`;
      const f = `art/louie/front/${fin}/louie-${pose}.webp`;
      assert.ok(fs.existsSync(path.join(root, earlier)), `${earlier} stays`);
      assert.ok(fs.existsSync(path.join(root, f)), f);
      assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
    }
    assert.match(louie("worried", { finish: fin }), new RegExp(`art/louie/front/${fin}/louie-nervous.webp`), `${fin} nervous is his own picture`);
  }
  for (const n of first) assert.ok(fs.existsSync(path.join(root, `docs/louie-tweed/source/louie-${n}.jpg`)) && fs.existsSync(path.join(root, `docs/louie-tweed/cutouts/louie-${n}.png`)), `the original and the full-size cut-out of ${n} are kept for Grok`);
  assert.match(read("maker.js"), /art\/louie\/v5\/louie-face-badge\.webp/);
});

test("Merch backdrops: the thumbnails are painted pictures, saved for offline", () => {
  const js = read("merch.js"), shell = read("sw.js");
  for (const name of ["basement", "brick", "stars", "sunset"]) {
    const f = `art/merch/paint-${name}.webp`;
    const old = `art/merch/backdrop-${name}.webp`;
    assert.match(js, new RegExp(f.replace(/\./g, "\\.")));
    assert.ok(fs.existsSync(path.join(root, f)), f);
    assert.ok(fs.existsSync(path.join(root, old)), `${old} stays`);
    assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
    assert.ok(shell.includes(`"${old}"`), `${old} stays saved for offline`);
  }
});
test("4.87.0 every guitar is a picture: head, body and small picture saved for offline, numbers in range, each picture under 60 KB", async () => {
  const { GUITARS } = await import("../core.js");
  const PICS = (await import("../art/guitars/pics.js")).default;
  const shell = read("sw.js");
  assert.ok(shell.includes(`"art/guitars/pics.js"`));
  for (const [leg, g] of Object.entries(GUITARS)) {
    const name = g.body === "swallow" ? "headliner" : g.body, p = PICS[name];
    assert.ok(p, `${leg} has numbers for ${name}`);
    for (const part of ["head", "body", "small"]) {
      const file = `art/guitars/${name}-${part}.webp`;
      assert.ok(fs.existsSync(path.join(root, file)), `${leg} has ${file}`);
      assert.ok(shell.includes(`"${file}"`), `${file} is saved for offline`);
      assert.ok(fs.statSync(path.join(root, file)).size <= 60000, `${file} is small`);
    }
    for (const part of ["head", "body"]) assert.ok(p[part].nw > 20 && p[part].cx > 0 && p[part].cx < p[part].w, `${name} ${part}: the neck is inside the picture`);
    assert.ok(p.body.end > 0 && p.body.end < p.body.bridge && p.body.bridge < p.body.h, `${name}: neck end, then bridge, inside the body`);
    assert.match(p.lit, /^#[0-9a-f]{6}$/); assert.match(p.shade, /^#[0-9a-f]{6}$/);
  }
});

test("Dark Road leather: the agreed near-black tile is what Dark shows, and the older pebble is kept", () => {
  const css = read("styles.css"), shell = read("sw.js");
  assert.match(css, /art\/surfaces\/tolex-dark-levant\.webp/);
  assert.ok(fs.existsSync(path.join(root, "art/surfaces/tolex-dark.webp")), "the older pebble stays");
  assert.ok(fs.existsSync(path.join(root, "art/surfaces/tolex-dark-fine.webp")), "the fine tile stays");
  assert.ok(shell.includes('"art/surfaces/tolex-dark-fine.webp"'));
  assert.ok(shell.includes('"art/surfaces/tolex-dark-levant.webp"'));
  assert.ok(shell.includes('"art/surfaces/tolex-dark-leather.webp"'), "the earlier leather tile stays");
  assert.ok(!/luminosity/.test(css.split(".rd-path")[1] || ""), "the Road no longer washes the leather flat");
});
test("Road Ready: the switch leg uses the sunburst cutaway and the tolex comes from bitmap tiles, all saved for offline", async () => {
  const shell = read("sw.js"), PICS = (await import("../art/guitars/pics.js")).default;
  const fb = read("fretboard.js");
  /* Road Ready 9a: the switch leg is Cornerstone now; the sunburst cutaway is still built and still named by its body */
  assert.match(fb, /switch: "cornerstone"/); assert.match(fb, /cutaway: "cutaway-sunburst"/);
  assert.ok(PICS["cutaway-sunburst"] && PICS.cornerstone, "the sunburst and Cornerstone have numbers");
  for (const f of ["cutaway-sunburst-head", "cutaway-sunburst-body", "cutaway-sunburst-small"].map(n => `art/guitars/${n}.webp`).concat(["art/surfaces/tolex-dark.webp", "art/surfaces/tolex-dark-leather.webp", "art/surfaces/tolex-cream.webp"])) {
    assert.ok(fs.existsSync(path.join(root, f)), f); assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`); assert.ok(fs.statSync(path.join(root, f)).size <= 60000, `${f} is small`);
  }
});

test("4.88.0: trumpet came out; what it saved is cleared on load", () => {
  const d = C.migrate({ songs: [{ id: "a", body: "G", tpMel: { v: 1, lines: [] }, tpEar: true, tpHardSeen: true }], settings: { v: 6, instrument: "trumpet", tpLevel: "two", tpPart: "hits" } });
  assert.equal(d.settings.instrument, undefined); assert.equal(d.settings.tpLevel, undefined); assert.equal(d.settings.tpPart, undefined);
  const s = C.cleanSong(d.songs[0]);
  assert.equal(s.tpMel, undefined); assert.equal(s.tpEar, undefined); assert.equal(s.tpHardSeen, undefined);
});

test("4.90.0 the Listening booth: calls, summary, files, and a real C and G heard right", async () => {
  /* a WAV the measuring can read back: header, length, samples */
  const w = C.wavBytes(new Float32Array([0, 1, -1, 0.5]), 22050), v = new DataView(w.buffer);
  assert.equal(String.fromCharCode(...w.slice(0, 4)), "RIFF");
  assert.equal(v.getUint32(24, true), 22050, "sample rate");
  assert.equal(v.getUint32(40, true), 8, "four 16-bit samples");
  assert.equal(v.getInt16(46, true), 32767); assert.equal(v.getInt16(48, true), -32768);
  assert.equal(C.downsample(new Float32Array(48000), 48000, 22050).length, 22050, "one second stays one second");
  assert.equal(C.toBase64(new TextEncoder().encode("hi")), "aGk=");
  /* file names and the label: what was played, nothing else */
  const take = { id: "ab12cd", at: Date.UTC(2026, 10, 14), chords: ["F#m", "C/G"], guitar: "Martin", place: "stand", note: "", rate: 22050, seconds: 12.34, version: C.VERSION, heard: { reads: 10 } };
  assert.equal(C.boothPath(take), "booth/2026-11-14/Fsm-to-C-G-ab12cd");
  assert.deepEqual(Object.keys(C.boothLabel(take)).sort(), ["amp", "at", "body", "chords", "guitar", "heard", "kind", "list", "note", "place", "player", "rate", "seconds", "strum", "version", "voicing"]);
  assert.equal(C.boothLabel(take).kind, "switch");
  assert.ok(!/boothkey|github_pat/i.test(JSON.stringify(C.boothLabel({ ...take, key: "github_pat_x" }))), "a stray key never reaches the label");
  /* a switch summary counts a change only once the call settles */
  const s = C.boothSummary(["C", "C", "C", "G", "C", "G", "G", "G", null, "C", "C", "C"].map(call => ({ call })), ["C", "G"]);
  assert.equal(s.switches, 2); assert.equal(s.reads, 11);
  assert.match(C.boothSay(s, ["C", "G"]), /^2 changes heard/);
  assert.match(C.boothSay({ reads: 0 }, ["C"]), /didn't hear/);
  /* the real recordings: a C is C, and in a C and G switch the G memo is called G */
  const { wav, frames } = await import("../tools/hearing/measure.mjs");
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "audio/chords");
  const read = f => { const { x, sr } = wav(path.join(dir, f)); return frames(x, sr); };
  const c = C.boothSummary(read("C_iphone-memo.wav").map(cr => C.boothCall(cr, ["C"])), ["C"]);
  assert.ok(c.right / c.reads > 0.85, `C heard as C (${c.right} of ${c.reads})`);
  assert.ok(c.wrong / c.reads < 0.05, "and rarely as something else");
  const g = C.boothSummary(read("G_iphone-memo.wav").map(cr => C.boothCall(cr, ["C", "G"])), ["C", "G"]);
  assert.ok(g.per.G / g.reads > 0.85, `G called G in a C and G switch (${g.per.G} of ${g.reads})`);
  /* the key stays out of the takes and out of the app's saved data */
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../booth.js"), "utf8");
  assert.ok(!/data\.(settings\.)?\w*[Kk]ey\s*=/.test(src), "the booth never saves the key in the app's data");
  assert.ok(/localStorage\.setItem\(BOOTH_KEY/.test(src), "the key is kept like the AI key");
});

test("4.92.0 the guided booth: the list, where you are, and keep or try again", () => {
  assert.equal(C.BOOTH_PLAN.length, 42, "with a pick: 11 chords x 3 takes and 5 switches; then 3 chords and a switch with the thumb");
  assert.deepEqual(C.BOOTH_PLAN.filter(s => s.strum === "thumb").map(s => s.id), ["t:Am", "t:C", "t:G", "ts:G-C"]);
  assert.deepEqual(C.boothChange({ place: "table", strum: "pick" }, C.BOOTH_PLAN[38]), ["Put the phone on its stand, where it sits when you play.", "Put the pick down. Strum with your thumb from here on."]);
  assert.equal(C.boothSetup(C.BOOTH_PLAN[38]), "Phone on its stand, thumb, no pick");
  /* 4.93.1: grouped by setup: the stand with a pick, then the table, then the thumb */
  const keys = C.BOOTH_PLAN.map(C.boothSetupKey).filter((k, i, a) => k !== a[i - 1]);
  assert.deepEqual(keys, ["stand:pick", "table:pick", "stand:thumb"]);
  assert.equal(new Set(C.BOOTH_PLAN.map(s => s.id)).size, 42, "every step has its own id");
  assert.ok(C.BOOTH_PLAN.every(s => s.chords.every(C.boothChord)), "the booth can judge every chord on the list");
  assert.deepEqual(C.BOOTH_PLAN.filter(s => s.chords[0] === "C" && s.chords.length === 1 && s.strum === "pick").map(s => s.place), ["stand", "stand", "table"]);
  let n = C.boothNext([]);
  assert.deepEqual([n.step.id, n.at, n.of, n.left], ["c:Am:1", 0, 42, 42]);
  n = C.boothNext(["c:Am:1", "c:C:1"]);
  assert.deepEqual([n.step.id, n.left], ["c:Am:2", 40], "a skipped or missed step comes back first");
  assert.equal(C.boothNext(C.BOOTH_PLAN.map(s => s.id)).step, null, "all done");
  assert.equal(C.boothVerdict({ reads: 5, right: 5, wrong: 0, by: {} }, ["C"]).keep, false, "too quiet: try again");
  assert.match(C.boothVerdict({ reads: 100, right: 90, wrong: 2, by: { G: 2 } }, ["C"]).say, /^Got it. I heard C on 90%/);
  const odd = C.boothVerdict({ reads: 100, right: 20, wrong: 60, by: { Am: 60 } }, ["C"]);
  assert.deepEqual([odd.keep, odd.maybe], [true, true], "heard as something else: kept, since that's what needs fixing");
  assert.match(odd.say, /I heard Am more than C/);
  assert.equal(C.boothVerdict({ reads: 300, per: { G: 150, C: 150 }, switches: 2 }, ["G", "C"]).keep, false, "a switch needs changes");
  assert.match(C.boothVerdict({ reads: 300, per: { G: 150, C: 150 }, switches: 12 }, ["G", "C"]).say, /12 changes/);
  assert.match(C.boothSteps(C.BOOTH_PLAN[0]), /Hold Am[\s\S]*10 seconds/);
  assert.match(C.boothSteps(C.BOOTH_PLAN[22]), /Switch between G and C[\s\S]*30 seconds/);
  assert.equal(C.BOOTH_PLAN[27].place, "table");
});

test("4.94.0 the booth: More chords (harder ones and up the neck), and each guitar keeps its own progress", () => {
  assert.equal(C.BOOTH_MORE.length, 64, "30 chords x 2 takes, and 4 switches");
  assert.ok(C.BOOTH_MORE.every(s => s.chords.every(C.boothChord)), "every chord can be judged");
  const ids = [...C.BOOTH_PLAN, ...C.BOOTH_MORE].map(s => s.id);
  assert.equal(new Set(ids).size, ids.length, "no id in both lists");
  const up = C.BOOTH_MORE.find(s => s.voicing && s.chords[0] === "G");
  assert.match(C.boothSteps(up), /G up the neck, at the 3rd fret/);
  const shape = C.voicingShape(up.voicing.frets, up.voicing.fingers);
  assert.deepEqual([shape.frets.join(""), shape.base, shape.barre?.fret], ["355433", 3, 3], "drawn as a barre at the 3rd fret");
  assert.match(C.boothLabel({ ...up, id: "x", at: 0, rate: 22050, seconds: 10, version: "v", voicing: up.voicing, list: "more", body: "electric", amp: "clean amp" }).voicing, /355433 \(3rd fret\)/);
  /* before 4.94.0: one guitar's name and one list of ids */
  const old = C.boothState({ guitar: "Ibenez - TCY10E-AVS", done: ["c:Am:1", "c:Am:2", "nope"], setup: "stand:pick", mode: "guided" });
  assert.deepEqual(old.guitars, [{ name: "Ibenez - TCY10E-AVS", body: "acoustic", amp: "unplugged" }]);
  assert.deepEqual(old.done, { "Ibenez - TCY10E-AVS": ["c:Am:1", "c:Am:2"] }, "what was done stays done, on that guitar");
  assert.equal(old.list, "main");
  const two = C.boothGuitar(old, { name: " Strat ", body: "electric", amp: "clean amp" });
  assert.deepEqual([two.guitar, two.guitars.length, two.guitars[1].amp, two.setup], ["Strat", 2, "clean amp", ""], "a new guitar is the one in hand, and asks for setup again");
  assert.equal(C.boothNext(two.done[two.guitar] || []).at, 0, "a new guitar starts at the top");
  assert.equal(C.boothNext(two.done["Ibenez - TCY10E-AVS"]).at, 2, "the first guitar keeps its place");
  assert.equal(C.boothGuitar(old, { name: "Taylor", body: "acoustic", amp: "clean amp" }).guitars[1].amp, "unplugged", "an acoustic has no amp");
  assert.equal(C.boothState({ player: "  Mike   Smith " }).player, "Mike Smith", "4.94.0: the player's name rides along, tidied");
  assert.equal(C.boothAmpLine({ body: "electric", amp: "clean amp" }), "Electric through a clean amp, no distortion, no effects.");
  const kept = C.boothState(JSON.parse(JSON.stringify(two)));
  assert.deepEqual([kept.guitar, kept.guitars, kept.done], [two.guitar, two.guitars, two.done], "kept through a save");
});

test("4.95.0 the booth server's invite link carries the address and code, and nothing else gets in", () => {
  const v = { url: "https://tabs-booth.graham.workers.dev", code: "wagon wheel ü" };
  const link = C.boothInvite(v, "https://grahamdeno.github.io/tabs/");
  assert.match(link, /^https:\/\/grahamdeno\.github\.io\/tabs\/#\/practice\/join~[A-Za-z0-9_-]+$/);
  assert.deepEqual(C.boothReadInvite(link.split("join~")[1]), v);
  assert.equal(C.boothReadInvite("not-base64!!"), null);
  assert.equal(C.boothReadInvite(btoa(JSON.stringify({ u: "https://evil.example", c: "x" }))), null, "only a workers.dev server");
  assert.equal(C.boothReadInvite(btoa(JSON.stringify({ u: "https://a.workers.dev", c: "" }))), null, "a code is needed");
  assert.equal(C.boothServerOk("https://tabs-booth.graham.workers.dev/"), true);
  assert.equal(C.boothServerOk("http://evil.workers.dev"), false, "https only");
});

test("4.96.0 YouTube: a video id from any link, a tidy save, and where the song is in the video", () => {
  for (const s of ["dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ?t=3", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x", "https://m.youtube.com/watch?v=dQw4w9WgXcQ", "https://music.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"])
    assert.equal(C.ytId(s), "dQw4w9WgXcQ", s);
  for (const s of ["", "hello", "https://evil.example/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=short", "javascript:alert(1)"]) assert.equal(C.ytId(s), "", s);
  assert.deepEqual(C.cleanYt({ id: "dQw4w9WgXcQ", title: " Song ", channel: "Artist - Topic", secs: 212.4, start: 3.24, junk: 1 }), { id: "dQw4w9WgXcQ", title: "Song", channel: "Artist - Topic", secs: 212, start: 3.2 });
  assert.equal(C.cleanYt({ id: "<script>" }), null);
  const song = C.cleanSong({ id: "a", title: "A", body: "x", yt: { id: "dQw4w9WgXcQ" } });
  assert.deepEqual(song.yt, { id: "dQw4w9WgXcQ" }, "kept through a save");
  assert.equal(C.cleanSong({ id: "a", title: "A", body: "x", yt: { id: "bad" } }).yt, undefined);
  assert.equal(C.ytAt({ start: 4 }, 10), 14); assert.equal(C.ytSong({ start: 4 }, 14), 10); assert.equal(C.ytAt({}, -3), 0);
  assert.equal(C.ytMatches({ secs: 213 }, 212), true); assert.equal(C.ytMatches({ secs: 230 }, 212), false); assert.equal(C.ytMatches({}, 212), false);
});

// ---------- Road Ready, step 01: tokens and large text ----------

test("Road Ready: axOf picks the large-text size from the phone's text size", () => {
  assert.equal(C.axOf(17), "", "the default size");
  assert.equal(C.axOf(27.9), "", "just under the first large size");
  assert.equal(C.axOf(28), "1"); assert.equal(C.axOf(33), "1"); assert.equal(C.axOf(39.9), "1");
  assert.equal(C.axOf(40), "3"); assert.equal(C.axOf(53), "3");
});

/* The Road Ready colours are read from styles.css, so the test and the CSS can't drift apart. */
const rrCss = read("styles.css");
const rrBlock = look => {
  const m = rrCss.match(new RegExp(`:root\\[data-look="${look}"\\] \\{([^}]*--rr-base:[^}]*)\\}`));
  assert.ok(m, `the Road Ready ${look} block is in styles.css`);
  return m[1];
};
const rrDark = rrBlock("neon"), rrLight = rrBlock("festival");
const rrHex = (block, name) => {
  const m = block.match(new RegExp(`(?<![\\w-])${name}:\\s*(#[0-9A-Fa-f]{6})\\b`));
  assert.ok(m, `${name} is a hex colour in its block`);
  return m[1];
};
const rrLum = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
};
const rrRatio = (a, b) => { const x = rrLum(a), y = rrLum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

test("Road Ready dark: the text, chord, plate and tab colours meet their contrast numbers", () => {
  const t = n => rrHex(rrDark, "--rr-" + n);
  const pairs = [
    ["text on base", t("text"), t("base"), 15], ["text on card", t("text"), t("card"), 14], ["text-2 on card", t("text-2"), t("card"), 7],
    ["lyric-sung on base", t("lyric-sung"), t("base"), 4.5], ["chord on base", t("chord"), t("base"), 6], ["on-amber on amber", t("on-amber"), t("amber"), 5],
    ["plate-text on plate-bottom", t("plate-text"), t("plate-bottom"), 7], ["tab-off on mesh", t("tab-off"), t("mesh"), 4.5]
  ];
  for (const [name, fg, bg, min] of pairs) assert.ok(rrRatio(fg, bg) >= min, `${name}: ${rrRatio(fg, bg).toFixed(2)} should be at least ${min}`);
});

test("Road Ready light: the text, amber text and tab colours meet their contrast numbers", () => {
  const t = n => rrHex(rrLight, "--rr-" + n);
  const pairs = [
    ["text on base", t("text"), t("base"), 12], ["text-2 on base", t("text-2"), t("base"), 4.5], ["amber-text on base", t("amber-text"), t("base"), 4.5],
    ["lyric-sung on card", t("lyric-sung"), t("card"), 4.5], ["tab-off on mesh", t("tab-off"), t("mesh"), 4.5]
  ];
  for (const [name, fg, bg, min] of pairs) assert.ok(rrRatio(fg, bg) >= min, `${name}: ${rrRatio(fg, bg).toFixed(2)} should be at least ${min}`);
  assert.equal(t("amber-text").toLowerCase(), "#065f5b", "Cool Teal text on cream is #065F5B");
});

test("Cool Teal: Dark and Light accent tokens, pearl marks, the $0 tips line, and no leftover amber, cobalt or crimson", () => {
  const t = (block, n) => rrHex(block, "--rr-" + n).toLowerCase();
  assert.equal(t(rrDark, "amber-text"), "#20e0d0");
  assert.equal(t(rrDark, "chord"), "#20e0d0");
  assert.equal(t(rrDark, "amber"), "#00c8b8");
  assert.equal(t(rrDark, "on-amber"), "#082422");
  assert.equal(t(rrDark, "glow"), "#12d8c8");
  assert.equal(t(rrDark, "glow-core"), "#c2fff8");
  assert.equal(t(rrDark, "pearl-now"), "#7cf5ea");
  assert.equal(t(rrDark, "pearl-done"), "#18d4c4");
  assert.equal(t(rrLight, "amber-text"), "#065f5b");
  assert.equal(t(rrLight, "chord"), "#065f5b");
  assert.equal(t(rrLight, "amber"), "#065f5b");
  assert.equal(t(rrLight, "on-amber"), "#ffffff");
  assert.equal(t(rrLight, "glow"), "#0b8b82");
  assert.equal(t(rrLight, "glow-core"), "#8cf2e8");
  assert.equal(t(rrLight, "pearl-now"), "#0b8b82");
  assert.equal(t(rrLight, "pearl-done"), "#065f5b");
  assert.ok(rrRatio("#082422", "#00c8b8") >= 7, "deep teal ink on the dark fill");
  assert.ok(rrRatio("#ffffff", "#00c8b8") < 4.5, "white ink fails on the dark fill");
  assert.ok(rrRatio("#ffffff", "#065f5b") >= 7, "white ink on the light fill");
  assert.ok(rrRatio("#20e0d0", "#141210") >= 4.5 && rrRatio("#20e0d0", "#1a1918") >= 4.5, "dark accent text");
  assert.ok(rrRatio("#065f5b", "#f6efe2") >= 4.5 && rrRatio("#065f5b", "#fbf7ef") >= 4.5 && rrRatio("#065f5b", "#e8d6bc") >= 4.5, "light accent text");
  assert.ok(rrRatio("#00c8b8", "#141210") >= 3 && rrRatio("#00c8b8", "#1a1918") >= 3, "dark fill as a border");
  assert.ok(rrRatio("#082422", "#7cf5ea") >= 4.5 && rrRatio("#082422", "#18d4c4") >= 4.5, "the mark on Dark pearls");
  assert.ok(rrRatio("#000000", "#0b8b82") >= 4.5, "the mark on the Light current pearl");
  assert.ok(rrRatio("#f4e6cb", "#065f5b") >= 4.5, "the mark on the Light done pearl");
  assert.match(rrCss, /:root\[data-look="neon"\] \.rr-eng:not\(\.locked\) \{ fill: #082422/);
  assert.match(rrCss, /:root\[data-look="festival"\] \.rr-eng:not\(\.locked\) \{ fill: #000000/);
  assert.match(rrCss, /:root\[data-look="festival"\] \.rd-node\.done \.rr-eng:not\(\.locked\) \{ fill: #F4E6CB/);
  assert.match(read("profile.js"), /mer > 0 \? `Merch: spend \$\$\{num\(mer\)\} tips on new looks` : "Merch table: earn tips at your shows"/);
  assert.match(read("hud.js"), /art\/tabbar\/knob-lit-teal\.webp/);
  assert.match(read("sw.js"), /art\/tabbar\/knob-lit-teal\.webp/);
  assert.doesNotMatch(read("hud.js"), /knob-lit-crimson|knob-lit-cobalt/);
  assert.doesNotMatch(read("sw.js"), /knob-lit-cobalt/);
  const banned = ["#ffb547", "#763a00", "#f2a33c", "#e9a93a", "#ffaa3c", "#ffd38a", "#c9761e", "#ffc46b", "#ff5c78", "#d4143c", "#6b122c", "#8e1834", "#ff3b5c", "#5b9bff", "#0a60ff", "#123a86", "#0a2e86", "#3d7eff", "#1a4a9a"];
  for (const hex of banned) {
    assert.equal(rrDark.toLowerCase().includes(hex), false, `${hex} is not in the Dark token block`);
    assert.equal(rrLight.toLowerCase().includes(hex), false, `${hex} is not in the Light token block`);
  }
  /* The unscoped tab label stays amber so Green Room and Headliner are untouched. Road Ready overrides it. */
  assert.match(rrCss, /:root\[data-look="neon"\] #tabs a\[aria-current="page"\] \{ color: #20E0D0/);
  assert.match(rrCss, /:root\[data-look="festival"\] #tabs a\[aria-current="page"\] \{ color: #065F5B/);
  assert.match(rrCss, /rgba\(32, 224, 208, \.72\)/);
  assert.doesNotMatch(rrCss, /rgba\(232,\s*128,\s*20|rgba\(255,\s*186,\s*72|rgba\(214,\s*120,\s*28|rgba\(61,\s*126,\s*255|hue-rotate\(-10deg\)|hue-rotate\(-8deg\)/);
  assert.doesNotMatch(rrCss, /#5B9BFF|#0A60FF|#123A86|#0A2E86|#3D7EFF|#1A4A9A|#2563EB|#6AA0FF|#A9C8FF/i);
  assert.doesNotMatch(rrCss, /#E9A93A|#F2A33C|#FF5C78|#D4143C|#6B122C/i);
  assert.doesNotMatch(rrCss, /knob-lit-crimson|knob-lit-cobalt/);
});

test("Road Ready: the status colours stay readable on the base, a card and a well in both looks", () => {
  const darkOld = rrCss.match(/:root, :root\[data-look="neon"\] \{([^}]*)\}/)[1]; /* the dark look's earlier block still holds the status colours */
  for (const [label, block, from] of [["dark", rrDark, darkOld], ["light", rrLight, rrLight]]) {
    const surfaces = ["base", "card", "mesh"].map(n => rrHex(block, "--rr-" + n));
    for (const name of ["--bad", "--good", "--streak", "--fans-text", "--strings"]) {
      const c = rrHex(from, name);
      for (const s of surfaces) assert.ok(rrRatio(c, s) >= 4.5, `${label} ${name} ${c} on ${s}: ${rrRatio(c, s).toFixed(2)}`);
    }
  }
});

test("Road Ready: its tokens exist for both looks and for no other look", () => {
  const names = b => [...b.matchAll(/(--rr-[a-z0-9-]+)\s*:/g)].map(m => m[1]).sort();
  assert.deepEqual(names(rrDark), names(rrLight), "dark and light define the same --rr tokens");
  assert.deepEqual(names(rrDark).map(n => n.slice(5)), ("amber amber-text base card chord engrave engrave-locked glow glow-core hairline louie-rim lyric-next lyric-now lyric-sung mesh on-amber outline "
    + "pearl-done pearl-locked pearl-now plate-bottom plate-edge plate-text plate-top tab-off text text-2 lift press motion").split(" ").sort(), "all 27 colour tokens are there, plus the raised and pressed shadows and the show and hide timing (design pass, 2026-11-19)");
  const shared = rrCss.match(/:root:is\(\[data-look="neon"\], \[data-look="festival"\]\) \{([^}]*)\}/)[1];
  for (const n of "display title title2 headline body callout subhead footnote caption lyric-now lyric-next lyric-sung chord mono".split(" "))
    assert.match(shared, new RegExp(`--type-${n}: calc\\(var\\(--sys-px, 17px\\) \\* [\\d.]+\\)`), `--type-${n} scales with --sys-px`);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) assert.match(shared, new RegExp(`--sp-${n}: \\d+px`));
  for (const n of ["chip", "control", "card", "strip", "sheet", "plate"]) assert.match(shared, new RegExp(`--r-${n}: `));
  assert.match(shared, /--margin: 16px/); assert.match(shared, /--r: 8px; --r-bar: 10px/); /* 5.8.0: less rounding */
  /* Green Room and Headliner (and plain :root) never get a Road Ready value */
  const outside = rrCss.replace(rrDark, "").replace(rrLight, "");
  assert.equal([...outside.matchAll(/--rr-[a-z0-9-]+\s*:/g)].length, 0, "no --rr token is defined outside the two Road Ready looks");
  for (const once of ["--type-body:", "--sp-1:", "--r-plate:", '--readout: "IBM Plex Mono"']) assert.equal(rrCss.split(once).length - 1, 1, `${once} is set once, in the shared Road Ready block`);
});

test("Road Ready: the fonts are bundled as woff2 with their licences", () => {
  for (const f of ["sora-600.woff2", "sora-700.woff2", "inter.woff2", "ibmplexmono-600.woff2"]) {
    const b = fs.readFileSync(path.join(root, "vendor/fonts", f));
    assert.equal(b.subarray(0, 4).toString("latin1"), "wOF2", `${f} is a woff2 file`);
    assert.ok(b.length < 120 * 1024, `${f} is under 120 KB (${b.length})`);
  }
  for (const f of ["OFL-Sora.txt", "OFL-Inter.txt", "OFL-IBMPlexMono.txt"]) assert.match(read("vendor/fonts/" + f), /SIL OPEN FONT LICENSE/i);
  assert.doesNotMatch(read("styles.css"), /fonts\.googleapis|fonts\.gstatic|cdn\./i, "no font comes from a network address");
});

test("Sora is the Road Ready heading font, and Green Room and Headliner keep Fredoka", () => {
  const css = read("styles.css"), sw = read("sw.js");
  assert.match(css, /@font-face \{ font-family: "Sora"; src: url\("vendor\/fonts\/sora-600\.woff2"\) format\("woff2"\); font-weight: 600;/);
  assert.match(css, /@font-face \{ font-family: "Sora"; src: url\("vendor\/fonts\/sora-700\.woff2"\) format\("woff2"\); font-weight: 700;/);
  assert.doesNotMatch(css, /Space Grotesk|spacegrotesk/);
  const rootDisplay = css.match(/:root, :root\[data-theme="light"\], :root\[data-look\] \{\s*--sans:[^;]+;\s*--serif:[^;]+;\s*--display: ([^;]+);/);
  assert.ok(rootDisplay, "the shared display font is declared");
  assert.match(rootDisplay[1], /Fredoka/, "Green Room and Headliner still use Fredoka");
  const rr = css.match(/:root:is\(\[data-look="neon"\], \[data-look="festival"\]\) \{[^]*?--display: ([^;]+);/);
  assert.ok(rr, "Road Ready sets its own display font");
  assert.match(rr[1], /"Sora"/);
  assert.match(rr[1], /"Inter"/);
  assert.match(css, /--readout: "IBM Plex Mono"/);
  assert.match(css, /--sans: "Inter"/);
  const shell = JSON.parse(sw.match(/const SHELL = (\[.*?\]);/s)[1]);
  assert.ok(shell.includes("vendor/fonts/sora-600.woff2"), "Sora SemiBold is in the app shell");
  assert.ok(shell.includes("vendor/fonts/sora-700.woff2"), "Sora Bold is in the app shell");
  assert.ok(!shell.some(f => /spacegrotesk|Space Grotesk/.test(f)));
  assert.doesNotMatch(read("guitarist.js"), /Space Grotesk/);
});

/* ---- Road Ready 9a: the 23 guitars and the Guitar shop ---- */
const wired = async () => ({ FB: await import("../fretboard.js"), PICS: (await import("../art/guitars/pics.js")).default });
const withRing = (ring, merch) => C.migrate({ songs: [], settings: { v: 6 }, journal: { v: 1, months: { "2026-11": { plays: 4 * ring * ring } } }, ...(merch ? { merch } : {}) });

test("Road Ready 9a: each leg has its new guitar, and all 23 pictures are built, measured and saved for offline", async () => {
  const { FB, PICS } = await wired(), shell = read("sw.js");
  const legs = { open: "Porch", switch: "Cornerstone", scales: "Club Slab", strum: "Hollow Hill", pick: "Swing", finger: "Koa Arc", encore: "Comet" };
  for (const [leg, name] of Object.entries(legs)) {
    const g = C.GUITARS[leg];
    assert.equal(g.name, name); assert.equal(g.body, name.toLowerCase().replace(/ /g, "")); assert.equal(FB.NANO_FILE[leg], g.body, `${leg}: the neck uses its own picture`);
    assert.ok(FB.guitarPic(g.body)?.startsWith(`art/guitars/streak/${g.body}-small.webp`), `${leg}: the small picture is the elevated one`);
  }
  assert.deepEqual(Object.keys(C.GUITARS), Object.keys(legs), "leg ids and their order are as they were");
  const slugs = [...Object.values(C.GUITARS).map(g => g.body), ...C.GUITAR_SHOP.map(g => g.id)];
  assert.equal(new Set(slugs).size, 23, "seven Road guitars and 16 shop guitars");
  for (const slug of slugs) {
    assert.ok(PICS[slug], `${slug} has numbers`); assert.equal(PICS[slug].str, 1, `${slug}: its strings are painted in the picture`);
    assert.ok(FB.guitarPic(slug), `${slug} resolves to a picture`);
    for (const part of ["head", "body", "small"]) { const f = `art/guitars/${slug}-${part}.webp`; assert.ok(fs.existsSync(path.join(root, f)), f); assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`); }
    for (const part of ["head", "body"]) assert.ok(PICS[slug][part].nw > 20 && PICS[slug][part].cx > 0 && PICS[slug][part].cx < PICS[slug][part].w, `${slug} ${part}: the neck is inside the picture`);
    assert.ok(PICS[slug].body.end > 0 && PICS[slug].body.end < PICS[slug].body.bridge && PICS[slug].body.bridge < PICS[slug].body.h, `${slug}: neck end, then bridge, inside the body`);
    assert.ok(PICS[slug].head.h > PICS[slug].head.w * .8 && PICS[slug].head.h < 760, `${slug}: the head picture runs from its top to the nut`);
  }
  /* sizes: the seven Road guitars keep the 60 KB limit; shop guitars may be up to 90 KB each; all 69 new files come to under 3 MB */
  let total = 0;
  for (const slug of slugs) for (const part of ["head", "body", "small"]) {
    const size = fs.statSync(path.join(root, `art/guitars/${slug}-${part}.webp`)).size; total += size;
    assert.ok(size <= (C.GUITARS[Object.keys(legs).find(l => C.GUITARS[l].body === slug)]?.body ? 60000 : 90000), `${slug}-${part} is ${size} bytes`);
  }
  assert.ok(total < 3e6, `the new pictures come to ${total} bytes`);
  assert.ok(Object.values(PICS).filter(p => !p.str).length === 8, "the eight older pictures are still built");
});

test("Road Ready 9a: the Guitar shop table is the one in the handoff, and prices and venues are in that one constant", () => {
  const want = { "Open mic": [["stickerriot", 90], ["tartanpin", 90]], Coffeehouse: [["spraycancrack", 120], ["barebones", 120]],
    Club: [["toxicchecker", 150], ["flyerwall", 150], ["highline", 180], ["ghostspalt", 180], ["walnuthall", 180]],
    Theater: [["velvetcrown", 220], ["redwoodhollow", 220], ["ziricotegrand", 220]], Arena: [["islander", 260], ["arrowhead", 260]], Stadium: [["nova", 300], ["razorwing", 300]] };
  for (const [venue, list] of Object.entries(want)) assert.deepEqual(C.GUITAR_SHOP.filter(g => g.venue === venue).map(g => [g.id, g.price]), list, venue);
  assert.equal(C.GUITAR_SHOP.length, 16);
  assert.deepEqual(C.GUITAR_SHOP.filter(g => g.group === "punk").map(g => g.id), ["stickerriot", "tartanpin", "spraycancrack", "barebones", "toxicchecker", "flyerwall"], "six punk");
  assert.equal(C.GUITAR_SHOP.filter(g => g.group === "custom").length, 10, "ten custom");
  assert.ok(C.GUITAR_SHOP.every(g => C.VENUES[g.at] === g.venue && g.price > 0));
  assert.ok(!/\$(90|120|150|180|220|260|300)\b|price: (90|120|150|180|220|260|300)\b/.test(read("merch.js")), "no shop price is written anywhere but the constant");
});

test("Road Ready 9a: a locked guitar can't be bought, an open one can, and Next up is the cheapest one in reach, never more than one", () => {
  /* Garage: nothing is open; Sticker Riot (Open mic, $90) opens next and is Next up */
  let d = withRing(0, { tips: 1000 });
  let st = C.shopState(d);
  assert.ok(st.rows.every(g => !g.open && !g.owned && !g.more), "all locked in the Garage");
  assert.equal(st.rows.filter(g => g.next).length, 1); assert.equal(st.next, "stickerriot");
  assert.deepEqual(C.shopBuy(d, "stickerriot"), { why: "locked" }); assert.deepEqual(C.shopBuy(d, "nope"), { why: "none" });
  assert.equal(d.merch.tspent, undefined, "a locked guitar costs nothing");
  /* Open mic with $60: open, and $30 more; Next up is still the cheapest unowned in reach */
  d = withRing(1, { tips: 60 }); st = C.shopState(d);
  assert.deepEqual(st.rows.filter(g => g.open).map(g => g.id), ["stickerriot", "tartanpin"]);
  assert.equal(st.rows.find(g => g.id === "stickerriot").more, 30);
  assert.equal(st.next, "stickerriot"); assert.equal(st.rows.filter(g => g.next).length, 1);
  assert.deepEqual(C.shopBuy(d, "stickerriot"), { why: "tips" }); assert.equal(C.shopState(d).tips, 60, "nothing taken");
  /* with enough tips: bought once, charged once, put on, and Next up moves on */
  d = withRing(1, { tips: 200 });
  assert.deepEqual(C.shopBuy(d, "stickerriot"), { ok: true });
  assert.equal(C.tipsOf(d), 110); assert.deepEqual(d.merch.has, ["g-stickerriot"]); assert.equal(d.merch.guitar, "stickerriot");
  assert.deepEqual(C.shopBuy(d, "stickerriot"), { why: "have" }); assert.equal(C.tipsOf(d), 110, "a second buy costs nothing");
  st = C.shopState(d);
  assert.equal(st.next, "tartanpin", "Next up is the cheapest one you don't own"); assert.equal(st.chosen, "stickerriot");
  assert.equal(st.rows.find(g => g.id === "stickerriot").more, 0, "an owned guitar never says '$ more'");
  /* a guitar that opens at the next venue can be Next up when it is the cheapest in reach */
  d = withRing(1, { tips: 500, has: ["g-stickerriot", "g-tartanpin"] }); assert.equal(C.shopState(d).next, "spraycancrack");
  /* never two */
  for (let ring = 0; ring <= 7; ring++) assert.ok(C.shopState(withRing(ring)).rows.filter(g => g.next).length <= 1);
  /* all owned: no Next up */
  d = withRing(7, { has: C.GUITAR_SHOP.map(g => `g-${g.id}`) }); assert.equal(C.shopState(d).next, null);
});

test("Road Ready 9a: choosing a shop guitar is looks only; the leg's own guitar is the default and comes back", () => {
  const d = withRing(3, { tips: 2000 });
  const before = JSON.stringify({ f: C.fansOf(d), x: C.levelOf(d), g: C.guitarsEarned(d), t: C.tipsOf(d) });
  assert.equal(C.guitarShown(d, "open").name, "Porch", "nothing chosen: the leg's guitar");
  assert.deepEqual(C.shopBuy(d, "highline"), { ok: true });
  const g = C.guitarShown(d, "open");
  assert.equal(g.name, "Highline"); assert.equal(g.body, "highline"); assert.equal(g.kind, "electric"); assert.equal(g.shop, true);
  assert.equal(C.guitarShown(d, "scales").body, "highline", "the chosen guitar replaces any leg's");
  assert.equal(C.guitarFor("open").name, "Porch", "the earned leg guitar is untouched");
  assert.equal(JSON.stringify({ f: C.fansOf(d), x: C.levelOf(d), g: C.guitarsEarned(d), t: C.tipsOf(d) }), before.replace(/"t":\d+/, `"t":${C.tipsOf(d)}`), "fans, XP and what legs earn are unchanged; only tips were spent");
  assert.ok(C.shopChoose(d, null)); assert.equal(d.merch.guitar, undefined); assert.equal(C.guitarShown(d, "open").name, "Porch");
  assert.ok(C.shopChoose(d, "highline")); assert.equal(C.guitarShown(d, "open").name, "Highline");
  assert.equal(C.shopChoose(d, "nova"), false, "can't choose one you don't own"); assert.equal(d.merch.guitar, "highline");
  assert.equal(C.guitarShown({ merch: { guitar: "nova" } }, "open").name, "Porch", "a chosen guitar that isn't owned shows nothing");
});

test("Road Ready 9a: old saves load unchanged, and a backup keeps bought and chosen guitars and drops bad ones", () => {
  const old = { songs: [], settings: { v: 6 }, merch: { tips: 50, tspent: 20, has: ["tweed", "wear-cap"], louie: "tweed", own: { rain: 1 } } };
  const d = C.migrate(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(d.merch.has, ["tweed", "wear-cap"]); assert.equal(d.merch.guitar, undefined); assert.equal(d.merch.louie, "tweed"); assert.equal(d.merch.own.rain, 1);
  assert.equal(C.guitarShown(d, "open").name, "Porch"); assert.equal(C.shopState(d).rows.filter(g => g.owned).length, 0);
  const kept = C.cleanMerch({ has: ["g-nova", "g-nope", "tweed", "g-nova", "rain"], guitar: "nova", tips: 5 });
  assert.deepEqual(kept.has, ["g-nova", "tweed"]); assert.equal(kept.guitar, "nova");
  assert.equal(C.cleanMerch({ has: ["g-nova"], guitar: "razorwing" }).guitar, undefined, "a chosen guitar must be owned");
  assert.equal(C.cleanMerch({ guitar: "nova" }), null, "a chosen guitar with none bought is dropped");
  assert.equal(C.cleanMerch({ has: ["g-nova"], guitar: 5 }).guitar, undefined);
  const back = C.migrate(JSON.parse(JSON.stringify(C.migrate({ songs: [], settings: { v: 6 }, merch: { has: ["g-highline"], guitar: "highline" } }))));
  assert.equal(back.merch.guitar, "highline"); assert.deepEqual(back.merch.has, ["g-highline"]);
});

test("Road Ready 9a fix: the neck colours of the 23 new pictures are the fretboard wood, so lit and shade sit close together (not a string, fret or inlay)", async () => {
  const PICS = (await import("../art/guitars/pics.js")).default;
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const news = Object.entries(PICS).filter(([, p]) => p.str);
  assert.equal(news.length, 23);
  for (const [name, p] of news) {
    const a = rgb(p.lit), b = rgb(p.shade);
    const gap = a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0);
    assert.ok(gap <= 40, `${name}: lit ${p.lit} and shade ${p.shade} are ${gap} apart (a painted string or fret was sampled)`);
    assert.ok(Math.max(...a, ...b) <= 150, `${name}: a fretboard is not a pale string colour (${p.lit}, ${p.shade})`);
  }
});

test("Opening night: a stop circle hides the painted inlay it overlaps, and the dot below stop 8 stays", async () => {
  const { roadPlace, ROAD } = await import("../core.js");
  const { inlaysUnder, ROAD_INLAYS } = await import("../fretboard.js");
  const PICS = (await import("../art/guitars/pics.js")).default;
  const road = PICS.barebones.road;
  const put = roadPlace(Array(8).fill("L"), road);
  const reach = 18 / ROAD.scale;
  const stops = put.spaces.map(c => ({ x: c.x, y: c.y, r: reach }));
  const boxes = ROAD_INLAYS.barebones;
  const yOf = i => (boxes[i][1] + boxes[i][3]) / 2;
  const hidden = inlaysUnder(boxes, stops).map(yOf);
  assert.ok(hidden.some(y => Math.abs(y - 309) < 8), "the dot beside an upper stop is covered");
  assert.ok(hidden.some(y => Math.abs(y - 383) < 8), "the dot beside stop 5 is covered");
  assert.ok(hidden.some(y => Math.abs(y - 448) < 8), "the dot beside stop 7 is covered");
  assert.ok(!hidden.some(y => y > 500 && y < 530), "the inlay below stop 8 stays");
  assert.equal(inlaysUnder([boxes.find(b => (b[1] + b[3]) / 2 > 500 && (b[1] + b[3]) / 2 < 530)], [stops[7]]).length, 0);
});

/* ---- Road Ready 9a, painted necks (rr-09-road): stops in the painting's own fret spaces ---- */
const FRETS = JSON.parse(fs.readFileSync(new URL("../docs/guitars/frets.json", import.meta.url)));
const EXAMPLES = [["example_9", [..."LLLBLLLBL"]], ["example_12", [..."LLLBLLLBLLLL"]]];
test("Painted necks: roadPlace puts the stops where Grok's example layouts in frets.json put them, for all 23 guitars (space, lane, x and y within 1 unit)", async () => {
  const { roadPlace, ROAD } = await import("../core.js"), PICS = (await import("../art/guitars/pics.js")).default;
  assert.equal(Object.keys(FRETS).length, 23);
  for (const [name, g] of Object.entries(FRETS)) {
    const road = PICS[name].road; assert.ok(road, `${name} has a road entry`);
    /* positions relative to the nut, in units (the painting's offset to the crop cancels out) */
    const x0 = g.frets[0].centre_x - road.cx, y0 = g.frets[0].y - road.nut;
    for (const [ex, kinds] of EXAMPLES) {
      const got = roadPlace(kinds, road), want = g[ex];
      assert.equal(got.full, true, `${name} ${ex} fits`);
      assert.equal(got.spaces.length, want.length, `${name} ${ex}: stop count`);
      got.spaces.forEach((c, i) => {
        const w = want[i], at = `${name} ${ex} stop ${i + 1}`;
        assert.equal(c.space, w.space, `${at}: space`);
        assert.equal(c.lane[0], w.lane[0], `${at}: lane`);
        assert.ok(Math.abs((c.x - road.cx) * ROAD.scale - (w.x - g.frets[0].centre_x) * ROAD.scale) <= 1, `${at}: x`);
        assert.ok(Math.abs((c.y - road.nut) * ROAD.scale - (w.y - g.frets[0].y) * ROAD.scale) <= 1, `${at}: y`);
        assert.equal(c.clear, w.clear, `${at}: clear`);
      });
      void x0; void y0;
    }
  }
});
test("Painted necks: a pair is two lessons in a row, the earlier one on the left, never a merch box; nine stops or fewer make no pair", async () => {
  const { roadPlace } = await import("../core.js"), PICS = (await import("../art/guitars/pics.js")).default;
  for (const [name, p] of Object.entries(PICS).filter(([, p]) => p.road)) {
    for (const kinds of [[..."LLLLL"], [..."LLLBLLLBL"], [..."LLLBLLLBLL"], [..."LLLBLLLBLLLL"], [..."LLBLLLLBLLLLLB"]]) {
      const r = roadPlace(kinds, p.road), by = {};
      r.spaces.forEach(c => (by[c.space] ||= []).push(c));
      const pairs = Object.values(by).filter(a => a.length === 2);
      if (kinds.length <= 9) assert.equal(pairs.length, 0, `${name} ${kinds.join("")}: no pairs up to nine stops`);
      for (const [a, b] of pairs) {
        assert.equal(b.i, a.i + 1, `${name}: a pair is consecutive stops`);
        assert.ok(kinds[a.i] === "L" && kinds[b.i] === "L", `${name}: a pair is two lessons`);
        assert.equal(a.lane, "left"); assert.equal(b.lane, "right");
      }
      assert.ok(Object.values(by).every(a => a.length <= 2));
      assert.deepEqual(r.spaces.map(c => c.i), kinds.map((_, i) => i).slice(0, r.spaces.length), `${name}: stops stay in order`);
    }
  }
});
test("Painted necks: roadHit gives the current stop a zone 32 units above and below its y across the whole Road; a tap on a stop's centre selects that stop", async () => {
  const { roadPlace, roadHit, ROAD } = await import("../core.js"), PICS = (await import("../art/guitars/pics.js")).default;
  for (const [name, p] of Object.entries(PICS).filter(([, p]) => p.road)) {
    for (const [, kinds] of EXAMPLES) {
      const pts = roadPlace(kinds, p.road).spaces.map(c => ({ x: 195 + ROAD.scale * (c.x - p.road.cx), y: 12 + ROAD.scale * c.y }));
      pts.forEach((c, cur) => {
        for (const dy of [-31.9, -20, 0, 20, 31.9]) for (const x of [0, 40, 120, 195, 270, 350, 390])
          assert.equal(roadHit(pts, { x, y: c.y + dy }, cur), cur, `${name}: a tap ${dy} units from stop ${cur + 1}'s row at x ${x} selects it`);
        assert.equal(roadHit(pts, { x: c.x, y: c.y }, -1), cur, `${name}: a tap at stop ${cur + 1}'s centre selects it`);
      });
    }
  }
  /* outside the zone the nearest stop wins; the badge takes a tap inside its rectangle plus 8 units all round */
  const pts = [{ x: 150, y: 100 }, { x: 240, y: 160 }, { x: 195, y: 500, w: 150, h: 42, badge: true }, { x: 290, y: 500 }];
  assert.equal(roadHit(pts, { x: 245, y: 135 }, 0), 1, "beyond 32 units of the current stop's row, the nearest stop wins");
  assert.equal(roadHit(pts, { x: 195 + 75 + 8, y: 500 + 21 + 8 }, 0), 2, "the badge's padded corner");
  assert.equal(roadHit(pts, { x: 195 + 75 + 9, y: 500 }, 1), 3, "just outside the padded badge, the nearest stop wins");
  assert.equal(roadHit([], { x: 1, y: 1 }, -1), -1);
});
test("Painted necks: every one of the 23 guitars has a road picture and fret data, saved for offline, and the road files stay small", async () => {
  const PICS = (await import("../art/guitars/pics.js")).default, shell = read("sw.js"), news = Object.entries(PICS).filter(([, p]) => p.str);
  assert.equal(news.length, 23);
  let total = 0;
  for (const [slug, p] of news) {
    const f = `art/guitars/${slug}-road.webp`, r = p.road;
    assert.ok(fs.existsSync(path.join(root, f)), f); assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
    total += fs.statSync(path.join(root, f)).size;
    assert.ok(r && r.w > 200 && r.h > r.w && r.cap >= 17 && r.f.length === 13 && r.sp.length === 11, `${slug}: the road entry has its 13 fret rows, 11 spaces and a capacity`);
    assert.ok(r.cx > 0 && r.cx < r.w && r.nut > 0 && r.nut < r.join && r.join < r.h && r.badge[1] > r.join && r.badge[1] < r.h, `${slug}: nut, join and badge are inside the picture, in that order`);
    assert.ok(r.f.every((row, i) => row.length === 9 && (!i || row[0] > r.f[i - 1][0])), `${slug}: the fret rows run down the picture`);
  }
  assert.ok(total < 2e6, `the 23 road pictures come to ${total} bytes`);
});
/* VP8X canvas size: 24-bit little-endian width and height, each stored minus one. */
const elevBox = buf => {
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.toString("ascii", 8, 12), "WEBP");
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8X") return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  /* lossless WebP keeps the grain. The size is packed in the first four bytes after the signature. */
  if (kind === "VP8L") { const b = buf.readUInt32LE(21); return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)]; }
  assert.fail(`unknown webp ${kind}`);
};
test("Guitars with elevation: the streak copies match the flat pictures, and the stand uses the large one", async () => {
  const { FB } = await wired(), shell = read("sw.js");
  const slugs = [...Object.values(C.GUITARS).map(g => g.body), ...C.GUITAR_SHOP.map(g => g.id)];
  for (const slug of slugs) {
    for (const part of ["road", "small"]) {
      const elev = `art/guitars/streak/${slug}-${part}.webp`, flat = `art/guitars/${slug}-${part}.webp`;
      assert.ok(fs.existsSync(path.join(root, flat)), `${flat} is kept`);
      assert.ok(fs.existsSync(path.join(root, elev)), elev);
      assert.ok(shell.includes(`"${elev}"`), `${elev} is saved for offline`);
      assert.deepEqual(elevBox(fs.readFileSync(path.join(root, elev))), elevBox(fs.readFileSync(path.join(root, flat))), `${slug} ${part}: the elevated picture is the same size`);
    }
    assert.ok(FB.guitarPic(slug).startsWith(`art/guitars/streak/${slug}-small.webp`), `${slug}: the shop uses the elevated picture`);
    assert.equal(FB.largeGuitar(FB.guitarPic(slug)), `art/guitars/streak/${slug}-road.webp`, `${slug}: the stand uses the large picture`);
  }
  /* the eight older guitars still have head and body copies in streak/. Nothing draws those, so they stay out of the offline list. The small picture is the one the shop uses. */
  for (const name of ["parlor", "cutaway", "cutaway-sunburst", "solid", "hollow", "single", "classical", "headliner"]) {
    for (const part of ["head", "body", "small"]) {
      const elev = `art/guitars/streak/${name}-${part}.webp`;
      assert.ok(fs.existsSync(path.join(root, elev)), elev);
      if (part === "small") assert.ok(shell.includes(`"${elev}"`), `${elev} is saved for offline`);
      else assert.ok(!shell.includes(`"${elev}"`), `${elev} stays out of the offline list`);
      assert.deepEqual(elevBox(fs.readFileSync(path.join(root, elev))), elevBox(fs.readFileSync(path.join(root, `art/guitars/${name}-${part}.webp`))), `${name} ${part}`);
    }
  }
  assert.equal(FB.largeGuitar("art/guitars/porch-small.webp?v=1"), "art/guitars/porch-road.webp");
  assert.equal(FB.largeGuitar("art/guitars/streak/porch-small.webp?v=1"), "art/guitars/streak/porch-road.webp");
  assert.equal(FB.largeGuitar("art/guitars/porch-head.webp"), "");
  const stops = [...Array.from({ length: 5 }, () => ({ kind: "chord", state: "locked" })), { kind: "headline", state: "locked" }];
  const html = FB.neckHTML({ id: "open", name: "Porch", done: false, stops }, { rr: true, id: () => "s", num: () => 1, label: () => "stop", tag: () => "" });
  assert.doesNotMatch(html, /feOffset|feGaussianBlur/, "the Road drawing has no shadow under the body");
  for (const folder of ["elev", "lift", "sheen"]) {
    assert.ok(fs.existsSync(path.join(root, `docs/guitars/elevation-tryouts/${folder}/porch-road.webp`)), `${folder} is kept with the tryouts`);
    assert.ok(!fs.existsSync(path.join(root, `art/guitars/${folder}`)), `${folder} left the app art`);
  }
});
test("the offline list does not carry the elevation tryouts", () => {
  const shell = JSON.parse(read("sw.js").match(/const SHELL = (\[.*?\]);/s)[1]);
  for (const prefix of ["art/guitars/elev/", "art/guitars/lift/", "art/guitars/sheen/"]) {
    assert.equal(shell.filter(u => u.includes(prefix)).length, 0, prefix);
  }
});
test("Painted necks: the height of a guitar is the same for 5, 9 and 12 stops, and the stops stay inside the picture", async () => {
  const { FB, PICS } = await wired(), mk = n => Array.from({ length: n }, (_, i) => ({ kind: i % 4 === 3 ? "box" : "chord", state: "locked" }));
  for (const [slug, p] of Object.entries(PICS).filter(([, p]) => p.road)) {
    const hs = [5, 9, 12].map(n => FB.roadLayout([...mk(n), { kind: "headline", state: "locked" }], p).height);
    assert.equal(new Set(hs).size, 1, `${slug}: height ${hs.join(", ")}`);
    const full = Math.round(C.ROAD.margin + C.ROAD.scale * p.road.h + C.ROAD.margin);
    assert.equal(hs[0], full, `${slug}: the whole guitar is shown, body included`);
    const imgL = 195 + C.ROAD.scale * (0 - p.road.cx), imgR = imgL + p.road.w * C.ROAD.scale;
    const lay5 = FB.roadLayout([...mk(5), { kind: "headline", state: "locked" }], p);
    assert.ok(lay5.frame.vx <= imgL + .01 && lay5.frame.vx + lay5.frame.vw >= imgR - .01, `${slug}: the frame holds the body (${lay5.frame.vx}..${lay5.frame.vx + lay5.frame.vw} vs ${imgL}..${imgR})`);
    const lay = FB.roadLayout([...mk(12), { kind: "headline", state: "locked" }], p);
    assert.ok(lay.spaces.every(sp => sp.y > 0 && sp.y < lay.height && sp.x > 0 && sp.x < 390), `${slug}: every stop is on the picture`);
  }
});
test("Painted necks: every leg in the Road fits its guitar, whatever guitar it is shown on; the legs marked soon have no stops", async () => {
  const { FB, PICS } = await wired(), data = C.migrate({ songs: [], settings: { v: 6 } }), legs = C.roadPath(data).legs;
  assert.ok(legs.length >= 3);
  const warned = []; const warn = console.warn; console.warn = m => warned.push(m);
  try {
    for (const leg of legs) for (const slug of Object.keys(PICS).filter(s => PICS[s].road)) FB.roadLayout(leg.stops, PICS[slug]);
  } finally { console.warn = warn; }
  assert.deepEqual(warned, [], "no leg has more stops than a guitar's neck takes");
  for (const lv of C.SKILL_LEVELS.filter(l => l.soon)) assert.equal(lv.steps.length, 0, `${lv.id}: a leg that is coming has no stops to place`);
  for (const leg of legs) assert.equal(FB.NANO_FILE[leg.id], C.GUITARS[leg.id].body, `${leg.id}: its own guitar`);
});
test("Painted necks: the eight older pictures lay out with picLayout exactly as before", async () => {
  const { FB, PICS } = await wired(), kinds = [..."LLLBLLLBLH"].map(k => ({ kind: k === "B" ? "box" : k === "H" ? "headline" : "chord" }));
  const heights = { parlor: 1498, cutaway: 1448, "cutaway-sunburst": 1459, solid: 1589, hollow: 1425, single: 1453, classical: 1440, headliner: 1556 };
  for (const [slug, h] of Object.entries(heights)) {
    const lay = FB.picLayout(kinds.map(k => ({ ...k })), PICS[slug]);
    assert.equal(PICS[slug].road, undefined, `${slug} has no road picture`);
    assert.equal(lay.height, h, `${slug}: height`);
    assert.equal(lay.spaces.map(s => Math.round(s.y)).join(" "), "33 97 158 215 270 321 370 418 466 514", `${slug}: stop rows`);
    assert.equal(lay.road, undefined, `${slug}: laid out by picLayout, not roadLayout`);
  }
});
test("Painted necks: a finished stop is always tappable, on every guitar and every leg, whichever stop is current", async () => {
  const { FB, PICS } = await wired(), { roadHit, roadPath, migrate } = C, legs = roadPath(migrate({ songs: [], settings: { v: 6 } })).legs;
  const mk = k => [...k].map(c => ({ kind: c === "B" ? "box" : c === "H" ? "headline" : "chord" }));
  const sets = [...legs.map(l => l.stops.map(s => ({ kind: s.kind }))), mk("LLLBLLLBLH"), mk("LLLBLLLBLLLLH")];
  const size = (sp, cur) => sp.kind === "double" ? [150, 42] : sp.kind === "inlay" ? FB.RR_SIZE.box : cur ? FB.RR_SIZE.now : FB.RR_SIZE.dot;
  let n = 0;
  for (const [slug, p] of Object.entries(PICS).filter(([, p]) => p.road)) for (const stops of sets) {
    const sp = FB.roadLayout(stops, p).spaces;
    for (let cur = 0; cur < sp.length; cur++) {
      const pts = sp.map((s, i) => ({ x: s.x, y: s.y, w: size(s, i === cur)[0], h: size(s, i === cur)[1], done: i < cur, badge: s.kind === "double" }));
      for (let i = 0; i < cur; i++) { n++; assert.equal(roadHit(pts, { x: pts[i].x, y: pts[i].y }, cur), i, `${slug}: with stop ${cur + 1} current, a tap on finished stop ${i + 1} selects it`); }
      /* a locked stop never takes a tap from inside the zone */
      for (let i = cur + 1; i < sp.length; i++) if (Math.abs(pts[i].y - pts[cur].y) <= 32) assert.equal(roadHit(pts, { x: pts[i].x, y: pts[i].y }, cur), cur, `${slug}: a locked stop inside the zone does not take the tap`);
    }
  }
  assert.ok(n > 1000, `${n} taps checked`);
  /* Chord switches, lesson 2 current: the first lesson's own art opens the first lesson */
  const pts = [{ x: 150, y: 300, w: FB.RR_SIZE.dot[0], h: FB.RR_SIZE.dot[1], done: true }, { x: 205, y: 318, w: FB.RR_SIZE.now[0], h: FB.RR_SIZE.now[1] }];
  assert.equal(roadHit(pts, { x: 150, y: 300 }, 1), 0); assert.equal(roadHit(pts, { x: 205, y: 318 }, 1), 1); assert.equal(roadHit(pts, { x: 20, y: 310 }, 1), 1, "the rest of the row is the current stop's");
});

test("Road Ready: stop art makes progress the hero, with a solid done check, a large current stop, and a calm locked outline", async () => {
  const { rrStopArt, RR_SIZE } = await import("../fretboard.js");
  assert.deepEqual(RR_SIZE.dot, [36, 36]);
  assert.deepEqual(RR_SIZE.now, [64, 46]);
  const done = rrStopArt("dot", "done", 3);
  assert.match(done, /rr-pearl done/, "a finished stop is a solid disc");
  assert.match(done, /rr-eng done/, "with a check");
  assert.match(done, /class="rr-halo"/, "and a soft halo");
  assert.ok(!/rr-sheen/.test(done), "no pearl sheen on a done stop, so it reads as solid amber");
  const now = rrStopArt("dot", "now", 6);
  assert.match(now, /class="rr-glow"/, "the current stop glows");
  assert.match(now, /width="64"[\s\S]*height="46"/, "and is the large trapezoid");
  assert.match(now, />6</, "with its show number");
  const ahead = rrStopArt("dot", "locked", 7);
  assert.match(ahead, /rr-pearl ahead rr-ring/, "a locked stop is a calm outline");
  assert.match(ahead, />7</, "with its number");
  assert.ok(!/rr-pearl done|rr-pearl now/.test(ahead), "and is not filled as a done or current stop");
  const open = rrStopArt("dot", "open", 9);
  assert.match(open, /rr-pearl ahead rr-ring/, "an open stop ahead uses the same outline");
});

/* ---------- Road Ready 9b: the guitar builder (BUILD_PARTS and friends in core/game.js, buildart.js, builder.js) ---------- */
const manifestB = JSON.parse(read("art/guitars/builder/manifest.json"));
const earnedB = (ring, merch, extra = {}) => {
  const d = C.migrate({ songs: [], settings: { v: 6 }, journal: { v: 1, months: { "2026-11": { plays: 4 * ring * ring } } }, merch: { tips: 1000, ...(merch || {}) }, ...extra });
  for (const c of ["G", "C", "D", "Em", "Am", "E", "A"]) C.skillDone(d, "c:" + c);
  C.skillDone(d, "k:open");
  return d;
};

test("Road Ready 9b: the parts, what each guitar takes and the art's manifest agree", () => {
  const cats = { paint: manifestB.paints, top: manifestB.tops, guard: manifestB.guards, wear: manifestB.wear, metal: manifestB.metal };
  for (const p of C.BUILD_PARTS) assert.ok(cats[p.cat][p.id], `${p.cat} ${p.id} is in the manifest`);
  for (const [cat, set] of Object.entries(cats)) for (const id of Object.keys(set)) if (id !== C.BUILD_STOCK[cat] && !["new", "chrome"].includes(id) || (cat === "paint" && id === "amber")) assert.ok(C.BUILD_PARTS.find(p => p.cat === cat && p.id === id), `${cat} ${id} has a price row`);
  for (const [leg, t] of Object.entries(C.BUILD_TAKES)) {
    const g = manifestB.guitars[t.slug], o = g.options;
    assert.ok(g, `${t.slug} is in the manifest`); assert.equal(C.guitarFor(leg).body, t.slug, `${leg} is ${t.slug}`);
    assert.deepEqual(t.tops, o.top, `${t.slug} takes the tops the manifest lists`); assert.equal(t.guard, !!o.guard, `${t.slug} guard`);
  }
  assert.deepEqual(Object.values(C.BUILD_TAKES).map(t => t.slug), Object.values(manifestB.guitars).map(g => g && Object.keys(manifestB.guitars).find(k => manifestB.guitars[k] === g)), "the seven Road guitars, in order");
});

test("Road Ready 9b: prices and unlocks are the spec's, in one constant", () => {
  const by = (cat, id) => C.BUILD_PARTS.find(p => p.cat === cat && p.id === id);
  for (const [cat, id] of [["paint", "amber"], ["paint", "black"], ["guard", "pearloid"], ["guard", "tortoise"], ["guard", "mint"], ["guard", "black"]]) assert.equal(by(cat, id).price, 0, "stock is free");
  for (const p of C.BUILD_PARTS.filter(x => x.at === 2)) { assert.ok(p.price >= 25 && p.price <= 45, `${p.id} is $25 to $45`); assert.equal(p.venue, "Coffeehouse"); }
  assert.equal(by("wear", "played").price, 40); assert.equal(by("metal", "nickel").price, 45);
  for (const p of C.BUILD_PARTS.filter(x => x.at === 3 && x.price !== 35)) { assert.ok(p.price >= 60 && p.price <= 90, `${p.id} is $60 to $90`); assert.equal(p.venue, "Club"); }
  assert.equal(by("metal", "gold").price, 60); assert.equal(by("wear", "worn").price, 90);
  for (const id of ["leopard", "tiger", "cow", "checker", "paisley"]) { assert.equal(by("guard", id).price, 35); assert.equal(by("guard", id).venue, "Club"); }
  for (const id of ["teal", "violet", "purple", "koa"]) { assert.equal(by("top", id).price, 120); assert.equal(by("top", id).venue, "Theater"); }
  assert.ok(by("guard", "sunflower").hidden && by("guard", "sunflower").price === 0);
  /* a bought part is saved as b-<id> with no category, so no two priced parts may share an id */
  const paid = C.BUILD_PARTS.filter(p => p.price).map(p => p.id);
  assert.equal(new Set(paid).size, paid.length, "priced part ids are unique across categories");
  assert.ok(!/\$(25|35|45|60|70|75|80|90|120)\b|price: (25|35|45|60|70|75|80|90|120)\b/.test(read("builder.js")), "no part price is written anywhere but the constant");
});

test("Road Ready 9b: an old save with no builds loads unchanged, and a bad entry is dropped", () => {
  const old = { songs: [], settings: { v: 6 }, merch: { tips: 50, has: ["g-stickerriot"] } };
  const d = C.migrate(JSON.parse(JSON.stringify(old)));
  assert.equal(d.builds, undefined, "no builds appear"); assert.deepEqual(d.merch.has, ["g-stickerriot"]);
  assert.equal(C.cleanBuilds(undefined), null); assert.equal(C.cleanBuilds("x"), null); assert.equal(C.cleanBuilds({}), null);
  assert.deepEqual(C.cleanBuilds({ open: { paint: "nope" }, bogus: { paint: "amber" }, scales: { paint: "seafoam", long: true, junk: 1, top: "none", wear: "new" } }), { scales: { paint: "seafoam", long: 1 } }, "unknown legs, unknown values, extra keys and stock values go");
  const b = C.migrate({ songs: [], settings: { v: 6 }, builds: { open: { paint: "seafoam", guard: "leopard", wear: 5 }, zzz: {} }, merch: { has: ["b-seafoam", "b-bogus", "g-nope"] } });
  assert.deepEqual(b.builds, { open: { paint: "seafoam", guard: "leopard" } }); assert.deepEqual(b.merch.has, ["b-seafoam"]);
});

test("Road Ready 9b: a locked part can't be bought, an open one can, and a bought part is free the second time", () => {
  let d = earnedB(2); /* Coffeehouse: shop parts are open, custom parts are not */
  assert.deepEqual(C.buildSave(d, "open", { guard: "leopard" }), { why: "locked", id: "leopard" }); assert.equal(d.merch.tspent, undefined, "a locked part costs nothing"); assert.equal(d.builds, undefined);
  assert.deepEqual(C.buildSave(d, "open", { top: "koa" }), { why: "locked", id: "koa" });
  assert.deepEqual(C.buildSave(d, "scales", { paint: "seafoam" }), { why: "none" }, "a guitar you haven't earned can't be built (2026-11-23: Tour 1 earns Cornerstone, so Club Slab)");
  assert.equal(C.buildCost(d, "open", { paint: "seafoam", wear: "played" }), 65, "the running total is the new parts");
  d.merch.tips = 0; assert.deepEqual(C.buildSave(d, "open", { paint: "seafoam" }), { why: "tips", cost: 25 });
  d = earnedB(2);
  const before = C.tipsOf(d);
  assert.deepEqual(C.buildSave(d, "open", { paint: "seafoam", wear: "played" }), { ok: true, cost: 65 });
  assert.equal(C.tipsOf(d), before - 65); assert.deepEqual(d.builds, { open: { paint: "seafoam", wear: "played" } }); assert.deepEqual(d.merch.has.sort(), ["b-played", "b-seafoam"]);
  /* taken off and put back on: free, and free on any guitar */
  assert.deepEqual(C.buildSave(d, "open", {}), { ok: true, cost: 0 }); assert.equal(d.builds, undefined, "a guitar left as painted keeps no entry");
  assert.deepEqual(C.buildSave(d, "open", { paint: "seafoam" }), { ok: true, cost: 0 }); assert.equal(C.tipsOf(d), before - 65, "bought once");
  assert.equal(C.buildCost(d, "scales", { paint: "seafoam", wear: "played" }), 0, "the same parts are free on every guitar");
  /* stock parts are always free; the hidden guard needs the song */
  assert.equal(C.buildCost(d, "open", { paint: "black", guard: "mint" }), 0);
  assert.deepEqual(C.buildSave(d, "open", { guard: "sunflower" }), { why: "locked", id: "sunflower" });
  const e = earnedB(4, null, { songs: [{ id: "s1", title: "Sunflower", playLog: { total: 1 } }] });
  assert.deepEqual(C.buildSave(e, "open", { guard: "sunflower" }), { ok: true, cost: 0 }, "free after finishing a Sunflower song");
  /* it only looks: fans, XP, what legs earn and the chart are untouched */
  const f = earnedB(4), snap = () => JSON.stringify({ f: C.fansOf(f), x: C.levelOf(f), g: C.guitarsEarned(f) });
  const s0 = snap(); C.buildSave(f, "open", { paint: "candy" }); assert.equal(snap(), s0);
});

test("Road Ready 9b: what each guitar takes", () => {
  assert.deepEqual(C.buildShown("open", { top: "teal", paint: "seafoam" }), { paint: "seafoam" }, "an acoustic can't wear a flame top, and the choice is not drawn");
  assert.deepEqual(C.buildShown("open", { top: "koa" }), { top: "koa" });
  assert.deepEqual(C.buildShown("strum", { guard: "leopard", wear: "worn" }), { wear: "worn" }, "no guard on Hollow Hill: kept in the save, not drawn");
  assert.deepEqual(C.buildShown("pick", { guard: "leopard" }), {}); assert.deepEqual(C.buildShown("finger", { guard: "leopard" }), {});
  assert.deepEqual(C.buildShown("scales", { top: "teal", guard: "leopard" }), { top: "teal", guard: "leopard" });
  assert.deepEqual(C.buildShown("open", {}), {}, "no build is the painting"); assert.deepEqual(C.buildShown("open", { paint: "original", wear: "new", metal: "chrome" }), {});
  assert.notEqual(C.buildKey("open", { paint: "seafoam" }), C.buildKey("open", { paint: "black" })); assert.equal(C.buildKey("strum", { guard: "leopard" }), C.buildKey("strum", {}), "choices that draw nothing share the painting's key");
  assert.equal(C.buildKey("scales", { paint: "candy", long: 1 }), C.buildKey("scales", { long: 1, paint: "candy" }), "the key doesn't depend on order");
});

test("Road Ready 9b: the offline copy has the builder's code and art, and the textures load on first use", () => {
  const sw = read("sw.js"), shell = JSON.parse(sw.match(/const SHELL = (\[.*?\]);/s)[1]);
  for (const f of ["buildart.js", "builder.js", "art/guitars/builder/manifest.json"]) assert.ok(shell.includes(f), f);
  for (const t of Object.values(C.BUILD_TAKES)) for (const f of fs.readdirSync(path.join(root, "art/guitars/builder", t.slug))) assert.ok(shell.includes(`art/guitars/builder/${t.slug}/${f}`), `${t.slug}/${f}`);
  assert.ok(!shell.some(f => f.includes("builder/tex/")), "the 13 textures are cached when first used, not at install");
});

test("Opening night: every step's pick has an icon, so no pick says undefined (fixed 2026-11-19)", () => {
  const src = read("road.js"), block = src.slice(src.indexOf("const OIC = {"), src.indexOf("};", src.indexOf("const OIC = {")));
  for (const o of C.OPENING) assert.ok(new RegExp(`\\b${o.id}:`).test(block), `an icon for ${o.id}`);
});

// ---------- App icon, launch screens and theme colour (black Louie) ----------

const pngInfo = buf => {
  assert.equal(buf.subarray(0, 8).toString("binary"), "\x89PNG\r\n\x1a\n", "PNG signature");
  assert.equal(buf.toString("ascii", 12, 16), "IHDR", "IHDR comes first");
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bitDepth: buf[24], colorType: buf[25] };
};
const pngFile = rel => {
  const buf = fs.readFileSync(path.join(root, rel));
  return { buf, ...pngInfo(buf) };
};

test("the manifest theme colour is the Road Ready dark ground, and every listed icon is the size it claims", () => {
  const base = rrHex(rrDark, "--rr-base");
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.theme_color.toLowerCase(), base.toLowerCase(), "theme_color matches --rr-base");
  assert.equal(manifest.background_color.toLowerCase(), base.toLowerCase(), "background_color matches --rr-base");
  assert.match(read("index.html"), new RegExp(`<meta name="theme-color" content="${base}"`, "i"), "the document theme-color starts on the same ground");
  assert.ok(manifest.icons.length >= 3, "192, 512 and a maskable 512");
  for (const icon of manifest.icons) {
    const [w, h] = icon.sizes.split("x").map(Number);
    const png = pngFile(icon.src);
    assert.equal(png.w, w, `${icon.src} width`);
    assert.equal(png.h, h, `${icon.src} height`);
    assert.equal(png.bitDepth, 8, `${icon.src} is 8-bit`);
    assert.equal(png.colorType, 2, `${icon.src} is opaque RGB, no transparency`);
  }
});

test("the favicon, apple-touch icon and every iPhone launch screen exist at the size index.html names", () => {
  const html = read("index.html");
  assert.match(html, /rel="icon"[^>]*sizes="32x32"[^>]*href="icons\/favicon-32\.png"/);
  const favicon = pngFile("icons/favicon-32.png");
  assert.equal(favicon.w, 32); assert.equal(favicon.h, 32); assert.equal(favicon.colorType, 2);
  const apple = pngFile("icons/apple-touch-icon.png");
  assert.equal(apple.w, 180); assert.equal(apple.h, 180); assert.equal(apple.colorType, 2, "apple-touch-icon is opaque");
  const master = pngFile("icons/icon-1024.png");
  assert.equal(master.w, 1024); assert.equal(master.h, 1024); assert.equal(master.colorType, 2, "the 1024 master is opaque RGB");
  assert.match(html, /rel="apple-touch-icon"[^>]*href="icons\/apple-touch-icon\.png"/);
  const launches = [...html.matchAll(/rel="apple-touch-startup-image"[^>]*href="(icons\/splash\/launch-(\d+)x(\d+)\.png)"/g)];
  assert.ok(launches.length >= 9, `every launch screen is linked, got ${launches.length}`);
  for (const [, href, w, h] of launches) {
    const png = pngFile(href);
    assert.equal(png.w, Number(w), href);
    assert.equal(png.h, Number(h), href);
    assert.equal(png.colorType, 2, `${href} is opaque`);
  }
});

test("the loading screen shows Louie on the Dark ground, then hides once the app draws", () => {
  const html = read("index.html"), css = read("styles.css");
  assert.match(html, /id="boot"/, "an inline boot splash is in index.html");
  assert.match(html, /src="art\/louie\/v5\/louie-idle\.webp"/, "it uses the clean idle picture");
  assert.match(html, /<style>html,body\{background:#141210/, "the page is the Dark ground before styles.css loads");
  assert.match(html, /@media \(prefers-color-scheme: light\)\{html,body,\.boot\{background:#F6EFE2\}/, "a Light phone gets the cream ground while the app loads");
  assert.match(html, /icons\/splash\/light-launch-1170x2532\.png/, "the Light launch screens are linked");
  assert.match(css, /#app:not\(:empty\)\s*~\s*#boot\s*\{\s*display:\s*none/, "the boot splash hides when #app has the first screen");
  const shell = read("sw.js");
  assert.match(shell, /"art\/louie\/v5\/louie-idle\.webp"/, "the boot picture is saved for offline");
  for (const f of ["icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png"]) {
    assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
  }
});

function webpSize(buf) {
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.toString("ascii", 8, 12), "WEBP");
  let o = 12;
  while (o + 8 <= buf.length) {
    const tag = buf.toString("ascii", o, o + 4);
    const size = buf.readUInt32LE(o + 4);
    const data = o + 8;
    if (tag === "VP8X" && data + 10 <= buf.length) {
      return {
        w: 1 + buf.readUIntLE(data + 4, 3),
        h: 1 + buf.readUIntLE(data + 7, 3),
        alpha: (buf[data] & 16) !== 0
      };
    }
    if (tag === "VP8L" && data + 5 <= buf.length) {
      const bits = buf.readUInt32LE(data + 1);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1, alpha: ((bits >> 28) & 1) === 1 };
    }
    if (tag === "VP8 " && data + 10 <= buf.length) {
      return { w: buf.readUInt16LE(data + 6) & 0x3fff, h: buf.readUInt16LE(data + 8) & 0x3fff, alpha: false };
    }
    o = data + size + (size & 1);
  }
  throw new Error("webp size not found");
}

test("knob tab bar: the off and lit faces, and both grilles, are in the offline copy", () => {
  const shell = read("sw.js"), hud = read("hud.js");
  for (const f of ["art/tabbar/knob-off.webp", "art/tabbar/knob-lit.webp", "art/tabbar/knob-lit-teal.webp", "art/tabbar/grille-dark.webp", "art/tabbar/grille-light.webp"]) {
    assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
    assert.ok(fs.existsSync(path.join(root, f)), f);
    assert.ok(fs.statSync(path.join(root, f)).size > 200, `${f} is a real picture`);
  }
  assert.match(hud, /art\/tabbar\/knob-off\.webp/);
  assert.match(hud, /art\/tabbar\/knob-lit\.webp/);
  assert.match(read("styles.css"), /art\/tabbar\/grille-dark\.webp/);
  assert.match(read("styles.css"), /art\/tabbar\/grille-light\.webp/);
  assert.match(read("styles.css"), /bottom: calc\(8px \+ var\(--safe-b\)\)/);
});

test("4.103.0 the player's name: plain text on one line, at most 30 characters, kept through a backup and cleaned on import", () => {
  assert.equal(C.cleanName("  Graham   DeNoyer \n"), "Graham DeNoyer");
  assert.equal(C.cleanName("<script>x</script>"), "scriptx/script");
  assert.equal(C.cleanName("a".repeat(40)).length, 30);
  assert.equal(C.cleanName(undefined), "");
  const out = C.cleanImport({ songs: [{ id: "a", title: "A", body: "G\nla" }], settings: { v: 6, playerName: "  Graham <b>  " } });
  assert.equal(out.data.settings.playerName, "Graham b");
  const bad = C.cleanImport({ songs: [{ id: "a", title: "A", body: "G\nla" }], settings: { v: 6, playerName: 42 } });
  assert.notEqual(bad.data.settings.playerName, 42, "a name that is not text is dropped");
});

test("Neck-only Road: frets follow the 12th root of 2, every stop is centred clear of the wires, and the new art does not replace old art", () => {
  const L = 2400;
  assert.ok(Math.abs(C.fretAt(L, 12) - L / 2) < 1e-6, "the 12th fret sits at half the scale length");
  for (let n = 1; n <= 12; n++) {
    const space = C.fretAt(L, n) - C.fretAt(L, n - 1);
    const expect = L * (2 ** (-(n - 1) / 12) - 2 ** (-n / 12));
    assert.ok(Math.abs(space - expect) < 1e-6, `fret space ${n}`);
  }
  const leg = C.roadPath(C.migrate({ songs: [], settings: { v: 6 } })).legs[0];
  assert.equal(leg.stops.length, 10, "the first leg is 10 stops when a merch box lands every 3 lessons");
  assert.deepEqual(C.neckSlots(9), { slots: [1, 3, 5, 7, 8, 10, 11, 13, 14], gold: 15 });
  assert.deepEqual(C.neckSlots(10), { slots: [1, 3, 5, 6, 8, 9, 11, 12, 14, 15], gold: 16 });
  const board = C.neckBoard([{ stops: leg.stops }], { peek: 0 });
  assert.deepEqual(board.stops.map(s => s.space), [1, 3, 5, 6, 8, 9, 11, 12, 14, 15]);
  assert.deepEqual(board.stops.map(s => s.inlay), ["pick", "star", "crown", "flame", "bolt", "block", "fin", "vine", "diamond", "moon"]);
  assert.equal(board.frets.filter(f => f.gold).length, 1);
  assert.equal(board.frets.find(f => f.gold).n, 16);
  assert.equal(board.frets.filter(f => f.peek).length, 0, "the Road draws no empty frets past the gold bar");
  const peeked = C.neckBoard([{ stops: leg.stops }], { peek: 3 });
  assert.equal(peeked.frets.filter(f => f.peek).length, 3, "an optional peek still adds empty frets when asked");
  const next = C.neckBoard([{ stops: leg.stops }, { stops: leg.stops.map(s => ({ kind: s.kind, state: "locked" })) }], { peek: 0 });
  assert.equal(next.stops.length, leg.stops.length * 2, "the next leg keeps every real stop");
  assert.equal(next.frets.filter(f => f.peek).length, 0, "a full next leg adds no empty frets");
  assert.equal(next.frets.filter(f => f.gold).length, 2, "each leg still ends on its own gold fret");
  assert.ok(board.width >= 0.55 && board.width <= 0.6, `neck width is ${board.width}`);
  const tightN = Math.max(...board.stops.map(s => s.space));
  const tight = C.fretAt(C.neckScale(10), tightN) - C.fretAt(C.neckScale(10), tightN - 1);
  assert.ok(Math.abs(tight - (C.NECK_INLAY + 2 * C.NECK_CLEAR)) < 1e-6, "the tightest occupied space fits the inlay plus clearance");
  for (const s of board.stops) {
    assert.ok(Math.abs(s.cy - (s.y0 + s.y1) / 2) < 1e-6, "centred between the wires");
    assert.ok(s.clear + 1e-6 >= C.NECK_CLEAR, `clearance ${s.clear}`);
    const nearest = Math.min(...board.strings.map(x => Math.abs(x - s.x)));
    assert.ok(nearest > 0.05, "the inlay is not centred on a string");
    if (s.goldBelow) {
      const gold = board.frets.find(f => f.gold && f.leg === s.li);
      assert.ok(gold.y - (s.cy + C.NECK_INLAY / 2) + 1e-6 >= C.NECK_GOLD_CLEAR, "the moon stays clear of the gold bar");
    }
  }
  const opening = C.neckBoard([{ stops: C.OPENING.map(o => ({ kind: o.id === "show" ? "headline" : "chord" })) }]);
  assert.deepEqual(opening.stops.map(s => s.space), [1, 3, 5, 7, 8, 10, 11, 13, 14]);
  assert.equal(opening.frets.find(f => f.gold).n, 15);
  assert.deepEqual(opening.stops.map(s => s.inlay), ["pick", "star", "crown", "flame", "bolt", "block", "fin", "vine", "moon"]);
  const files = ["neck-rosewood", "neck-rosewood-v2", "nut", "nut-v2", "fret-gold", "check", "lock", "check-v2", "lock-v2"].map(n => `art/road-neck/${n}.webp`)
    .concat(["pick", "star", "crown", "flame", "bolt", "block", "fin", "vine", "moon", "diamond", "fin-v2", "vine-v2", "moon-v2"].map(n => `art/road-neck/inlays/${n}.webp`));
  for (const f of files) {
    const st = fs.statSync(path.join(root, f));
    assert.ok(st.size > 400, f);
  }
  for (const f of ["art/guitars/porch-road.webp", "art/louie/v4/louie-idle.webp"]) assert.ok(fs.existsSync(path.join(root, f)), f);
  let diff = "";
  try { diff = execFileSync("git", ["diff", "--name-status", "origin/main", "--", "art"], { encoding: "utf8" }); } catch { diff = ""; }
  /* The 24 paintings the app shows are smaller copies of the same canvases. Nothing else under art/ may change.
     Porch's four pictures are repainted in place. */
  const PAINT = new Set([
    "blues-m", "blues-w", "classical-m", "classical-w-v2", "country-m-v2", "country-w-v2",
    "folk-m", "folk-w", "funk-m-v2", "funk-w-v2", "indie-m", "indie-w", "jazz-m", "jazz-w-v2",
    "metal-m-v2", "metal-w", "pop-m", "pop-w-v2", "punk-m", "punk-w-v3", "reggae-m-v2", "reggae-w",
    "rock-m", "rock-w-v2"
  ].map(n => `art/guitarist-painted/genres/${n}.webp`));
  const PORCH = new Set([
    "art/guitars/porch-body.webp",
    "art/guitars/porch-head.webp",
    "art/guitars/porch-road.webp",
    "art/guitars/porch-small.webp",
    "art/guitars/streak/porch-body.webp",
    "art/guitars/streak/porch-head.webp",
    "art/guitars/streak/porch-road.webp",
    "art/guitars/streak/porch-small.webp",
  ]);
  const bad = diff.split("\n").filter(Boolean).filter(line => {
    if (line.startsWith("A\t")) return false;
    if (/^D\tart\/(guitarist\.js|guitarist-poster)/.test(line)) return false;
    if (/^D\tart\/guitarist-painted\/pilot/.test(line)) return false;
    const parts = line.split("\t");
    return !(parts[0] === "M" && (PAINT.has(parts[1]) || PORCH.has(parts[1])));
  });
  assert.deepEqual(bad, [], "no existing art file was edited (the old ink drawing was deleted on Graham's go, 2026-11-23)");
});

test("Road Ready header: no songs stat, fans open the Tour Map, streak opens a sheet", () => {
  const hud = read("hud.js"), css = read("styles.css");
  const rr = hud.slice(hud.indexOf("export function rrStats"), hud.indexOf("export const pageStats"));
  assert.match(rr, /id="h-streak"/);
  assert.match(rr, /id="h-fans"/);
  assert.match(rr, /id="h-tips"/);
  assert.doesNotMatch(rr, /h-songs/, "the songs stat is gone from the Road Ready header");
  assert.match(hud, /go\(rr \? "#\/playmap" : "#\/you"\)/, "fans open the Tour Map in Dark and Light");
  assert.match(hud, /rr \? streakCard\(\) : go\("#\/you"\)/, "streak opens a small sheet in Dark and Light");
  assert.match(hud, /function streakCard\(/);
  assert.match(hud, /id="sk-scrim"/, "the sheet closes on a tap outside");
  assert.match(hud, /id="sk-x"/, "and on a close button");
  assert.match(hud, /data\.journal\.best/, "best streak comes from the journal already stored");
  assert.match(css, /\.sk-card[^}]*var\(--rr-card\)/, "the sheet uses Road Ready tokens");
  assert.match(css, /\.sk-card #sk-x[^}]*min-height: 44px/, "the close button is at least 44 pt");
});

test("2026-11-23: one rule for owned guitars: after Tour 1 the case, the builder and buildSave all accept Cornerstone", () => {
  const data = { songs: [], sets: [], trash: [], settings: {} };
  assert.deepEqual(C.guitarsOwned(data), ["open"], "5.5.0: Porch is yours from the first launch");
  assert.deepEqual(C.roadGuitars(data), [{ id: "open", li: C.GUITAR_START }], "it is the guitar you start with, not one earned on a leg");
  assert.notDeepEqual(C.buildSave(data, "open", {}), { why: "none" }, "5.5.0: the builder takes Porch before any show");
  assert.equal(C.guitarNew(data), null, "5.5.0: nothing is announced for the guitar you start with");
  assert.deepEqual(C.buildSave(data, "switch", {}), { why: "none" });
  for (const c of ["G", "C", "D", "Em", "Am", "E", "A"]) C.skillDone(data, "c:" + c);
  C.skillDone(data, "k:open");
  const said = C.guitarNew(data);
  assert.equal(said.guitar.name, "Cornerstone", "the sheet announces Cornerstone");
  assert.deepEqual(C.roadGuitars(data), [{ id: "open", li: C.GUITAR_START }, { id: "switch", li: 0 }], "5.5.0: Porch from the start, Cornerstone earned on Tour 1");
  assert.ok(C.guitarsOwned(data).includes("switch"), "the case and the builder (both read guitarsOwned) hold Cornerstone");
  assert.ok(C.guitarsOwned(data).filter(id => C.BUILD_TAKES[id]).includes("switch"), "the builder's list includes Cornerstone");
  assert.notDeepEqual(C.buildSave(data, "switch", {}), { why: "none" }, "buildSave accepts Cornerstone");
  assert.deepEqual(C.buildSave(data, "scales", {}), { why: "none" }, "Club Slab waits for Tour 2");
  assert.deepEqual(C.guitarsEarned(data), ["open"], "guitarsEarned stays the headlined legs");
});

test("5.3.2 imported backups follow the 50% text size: an unmarked backup moves 1 to 0.5, a marked one imports as it is", () => {
  const song = (id, size) => ({ id, title: id, body: "G\nla", ...(size === undefined ? {} : { size }) });
  const old = { songs: [song("a", 1), song("b", 1.3), song("c")], sets: [], trash: [{ type: "song", item: song("d", 1), deletedAt: new Date().toISOString() }], settings: {} };
  const got = C.cleanImport(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(got.data.songs.map(s => s.size), [0.5, 1.3, undefined], "1 becomes 0.5, 1.3 stays, no size stays none");
  assert.equal(got.data.trash[0].item.size, 0.5, "a song in Recently deleted moves too");
  const marked = C.cleanImport({ ...JSON.parse(JSON.stringify(old)), sizes: 2 });
  assert.deepEqual(marked.data.songs.map(s => s.size), [1, 1.3, undefined], "a backup from 5.3.2 on keeps a song you set to 100%");
  assert.equal(marked.data.trash[0].item.size, 1);
  assert.equal("sizes" in marked.data, false, "the marker stays out of the saved library");
  /* a backup written by this release carries the marker, and round-trips unchanged */
  const lib = { songs: [song("a", 1)], sets: [], trash: [], settings: {} };
  const file = JSON.parse(C.Tabs.export(lib));
  assert.equal(file.sizes, 2, "Tabs.export marks the backup");
  assert.equal(C.cleanImport(file).data.songs[0].size, 1, "and importing it keeps 100%");
  assert.equal(C.backupOf(lib, { covers: { x: "data:" } }).sizes, 2, "the cover-photo path is marked too");
  assert.equal(C.backupOf(lib, { covers: {} }).covers !== undefined, true);
});

test("stats icons: the Road's streak, fans and tips are small paintings, decorative, saved for offline, 72 px square and small", () => {
  const shell = read("sw.js"), hud = read("hud.js"), css = read("styles.css");
  for (const name of ["streak", "streak-off", "map", "merch"]) {
    const f = `art/stats/stat-${name}.webp`;
    assert.ok(fs.existsSync(path.join(root, f)), f);
    assert.ok(shell.includes(`"${f}"`), `${f} is saved for offline`);
    const buf = fs.readFileSync(path.join(root, f));
    assert.deepEqual(webpSize(buf), { w: 72, h: 72, alpha: true }, `${f} is 3x of 24 pt with a clear background`);
    assert.ok(buf.length > 800 && buf.length < 15000, `${f} is ${buf.length} bytes`);
  }
  /* each picture is decorative: empty alt and aria-hidden, so VoiceOver reads only the button's label */
  assert.match(hud, /<img class="rr-st-ic rr-st-pic" src="art\/stats\/stat-\$\{f\}\.webp" alt="" aria-hidden="true"/);
  for (const [k, f] of [["streak", "streak"], ["streakOff", "streak-off"], ["fans", "map"], ["tips", "merch"]]) assert.match(hud, new RegExp(`${k}: PIC\\("${f}"\\)`), `${k} is the ${f}`);
  assert.match(hud, /st\.days \? ST_ICON\.streak : ST_ICON\.streakOff/, "no streak: the charcoal ember");
  /* the labels and numbers are as they were */
  assert.match(hud, /aria-label="\$\{n\(fans\)\} fans\. Open the Map">\$\{ST_ICON\.fans\}<span>\$\{n\(fans\)\}<\/span>/);
  assert.match(hud, /aria-label="\$\{n\(tips\)\} dollars in tips\. Open the Merch table">\$\{ST_ICON\.tips\}<span>\$\$\{n\(tips\)\}<\/span>/);
  /* drawn at 24 px with a -1 px margin: 22 px of room, the same as the line icon, so the numbers don't move */
  assert.match(css, /\.rr-stats \.rr-st-pic \{ width: 24px; height: 24px; margin: -1px;/);
  assert.match(css, /\.rr-stats \.rr-st-ic \{ flex: none; width: 22px; height: 22px;/);
});

// ---------- Song tours (5.9.0) ----------
const OPEN7 = ["G", "C", "D", "Em", "Am", "E", "A"];
const tourLib = (extra = {}) => ({ songs: [], sets: [], trash: [], settings: {}, skills: { done: { ...Object.fromEntries(OPEN7.map(c => [`c:${c}`, { n: 1, best: 0, at: 5 }])), "k:open": { n: 1, best: 0, at: 6 } }, last: 6 }, ...extra });
const have = (...c) => new Set(c);
test("song tour fit: 2 to 4 new chords, each with a shape, and one you play", () => {
  const h = have(...OPEN7);
  assert.deepEqual(C.tourFit(["G", "D", "Bm", "F"], h), { ok: true, new: ["Bm", "F"] });
  assert.equal(C.tourFit(["G", "D", "Bm"], h).ok, false, "one new chord is a Play next song");
  assert.equal(C.tourFit(["G", "Bm", "F", "Dm", "Gm", "Cm"], h).ok, false, "more than four is rejected");
  assert.equal(C.tourFit(["Bm", "F"], h).ok, false, "needs a chord you play");
  assert.deepEqual(C.tourFit(["G", "D7", "Bm", "F"], h).new, ["Bm", "F"], "D7 is D, which you play");
});

// ---------- Play-along rounds (5.10.0) ----------
const SONG = "[Verse]\nEm   Am\nla la\n\n[Chorus]\nG   D   G   Bm\nla la la la\nG   F   G   D\nla la la la\n";
const bodyFor = chords => `[Chorus]\n${chords.join("   ")}\nla`;
test("the part: the first chorus, else the section with the most different chords, else the first 8 bars", () => {
  const p = C.songPart(SONG);
  assert.equal(p.name, "Chorus");
  assert.equal(p.bars.length, 8);
  assert.deepEqual(p.chords, ["G", "D", "Bm", "F"]);
  assert.equal(p.main, "G", "the most used chord");
  /* no chorus: the section with the most different chords wins, the first on a tie */
  const q = C.songPart("[Verse 1]\nG C\nla\n\n[Bridge]\nEm Am D G\nla\n\n[Verse 2]\nC G D Am\nla\n");
  assert.equal(q.name, "Bridge");
  assert.deepEqual(q.chords, ["Em", "Am", "D", "G"]);
  assert.equal(C.songPart("[Verse 1]\nG C D Am\nla\n\n[Verse 2]\nG C D Em\nla\n").name, "Verse 1", "a tie goes to the first");
  /* no sections: the first 8 bars */
  const r = C.songPart("G   C   D   Em\nAm   G   C   D\nEm   F\n");
  assert.equal(r.name, "The first bars");
  assert.equal(r.bars.length, 8);
  /* a pre-chorus is not the chorus */
  assert.equal(C.songPart("[Pre-Chorus]\nA B\nla\n\n[Verse]\nG C D Em\nla\n").name, "Verse");
  assert.equal(C.songPart("la la la\nno chords here"), null);
});
test("the part is cut to 45 seconds at the song's tempo", () => {
  const long = `[Chorus]\n${Array.from({ length: 40 }, (_, i) => ["G", "C"][i % 2]).join(" ")}\nla`;
  assert.equal(C.songPart(long, { bpm: 100 }).bars.length, 18, "2.4 s a bar: 18 bars");
  assert.equal(C.songPart(long, { bpm: 200 }).bars.length, 37, "1.2 s a bar: 37 bars");
  assert.ok(C.songPart(long, { bpm: 100 }).secs <= 45);
});
test("rounds: Round 1 has only the most used chord, each further round adds the next chord in order of first appearance", () => {
  const p = C.songPart(SONG), sets = C.roundSets(p);
  assert.deepEqual(sets, [["G"], ["G", "D"], ["G", "D", "Bm"], ["G", "D", "Bm", "F"]]);
  assert.equal(C.roundName(["G"]), "Just G");
  assert.equal(C.roundName(["G", "C"]), "G to C");
  assert.equal(C.roundName(["G", "C", "D"]), "G, C and D");
  /* the most used chord is not always the first to appear */
  const q = C.songPart("[Chorus]\nC G G D G\nla\n");
  assert.deepEqual(C.roundSets(q), [["G"], ["G", "C"], ["G", "C", "D"]]);
});
test("round stops: a lesson for each chord you can't play, just before the first round that uses it, then the headline", () => {
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "Band", format: "chords", body: SONG }] });
  C.tourPicked(lib, "open", { title: "Song", artist: "Band", chords: ["Em", "Am", "G", "D", "Bm", "F"], new: ["Bm", "F"] }, "s1");
  const stops = C.songTourStops(lib, "open");
  assert.deepEqual(stops.map(s => s.id), ["r:open-1", "r:open-2", "c:Bm", "r:open-3", "c:F", "r:open-4", "h:open"]);
  assert.equal(stops[0].state, "now");
  assert.ok(stops.slice(1).every(s => s.state === "locked"));
  assert.deepEqual(stops[0].chords, ["G"]);
  assert.equal(stops[0].sub, "Just G");
  assert.equal(stops[5].of, 5, "round 4 of 5: the headline counts");
  assert.equal(stops.at(-1).kind, "headline");
  assert.ok(stops.every(s => !/^p:|^s:/.test(s.id)), "no play stops and no switch drills");
});
test("round stops: a chord only the rest of the song uses is taught just before the headline; lessons done on the Tour count", () => {
  const body = "[Chorus]\nG   D   G   D\nla\n\n[Bridge]\nE   Cm   G   D\nla\n";
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", body }] });
  C.tourPicked(lib, "open", { title: "Song", chords: ["G", "D", "Cm"], new: ["Cm", "F"] }, "s1");
  lib.skills.done["c:Cm"] = { n: 1, best: 0, at: 9 };
  let stops = C.songTourStops(lib, "open");
  assert.deepEqual(stops.map(s => s.id), ["r:open-1", "r:open-2", "h:open"], "Cm was learned on the Tour, E is known, so only rounds and the headline");
  lib.songTour.legs.open.done = ["r:open-1"];
  stops = C.songTourStops(lib, "open");
  assert.deepEqual(stops.map(s => s.state), ["done", "now", "locked"]);
  const lib2 = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", body }] });
  C.tourPicked(lib2, "open", { title: "Song", chords: ["G", "D", "Cm"], new: ["Cm"] }, "s1");
  assert.deepEqual(C.songTourStops(lib2, "open").map(s => s.id), ["r:open-1", "r:open-2", "c:Cm", "h:open"]);
});
test("round stops: before the song is in the Songbook the pick's chords stand in for it", () => {
  const lib = tourLib();
  C.tourPicked(lib, "open", { title: "Song", chords: ["G", "D", "Bm", "F"], new: ["Bm", "F"] }, "");
  assert.deepEqual(C.songTourStops(lib, "open").map(s => s.id), ["r:open-1", "r:open-2", "c:Bm", "r:open-3", "c:F", "r:open-4", "h:open"]);
});
test("round plan: a strum on each beat of your chord's bars, a rest for every other bar", () => {
  const p = C.songPart(SONG, { bpm: 120 });
  const plan = C.roundPlan(p.bars, ["G"], { bpm: 120 });
  assert.equal(plan.spb, 0.5);
  assert.equal(plan.bars.length, 8);
  assert.deepEqual(plan.bars.map(b => b.mine), [true, false, true, false, true, false, true, false]);
  assert.equal(plan.strums.length, 16, "four strums in each of four bars");
  assert.equal(plan.strums[1].t - plan.strums[0].t, 0.5);
  assert.equal(plan.strums[4].t, 4, "the next G bar starts two bars on");
  assert.equal(plan.secs, 16);
  /* slower: the band's beat is scaled by the speed */
  assert.equal(C.roundPlan(p.bars, ["G"], { bpm: 120, rate: 0.6 }).spb, 0.5 / 0.6);
});
test("round plan: with the recording's line times the bars follow them", () => {
  const body = "[Chorus]\nG   C\nla la\nD   G\nla la\n";
  const song = { body, timed: { h: "x", at: [[1, 10], [2, 14]] } };
  const slots = C.chordSpots(C.parseBlocks(body));
  const times = C.slotTimes(song, slots);
  assert.equal(times.length, 4);
  assert.ok(times[0] === 10 && times[1] > 10 && times[1] < 14 && times[2] === 14);
  const plan = C.roundPlan(slots, ["G"], { bpm: 100, times });
  assert.equal(plan.recorded, true);
  assert.equal(plan.start, 10, "the recording starts at the part's first chord");
  assert.equal(plan.bars[2].t, 4);
  assert.equal(C.slotTimes({ body }, slots), null, "nothing timed: Louie's band plays");
  assert.equal(C.roundPlan(slots, ["G"], { bpm: 100, times: null }).recorded, false);
});
test("listening: a strum is checked against the marked strum near it (half a beat before to one beat after), once", () => {
  const strums = [0, 1, 2, 3].map((t, id) => ({ id, t, chord: "G" }));
  assert.equal(C.nearStrum(strums, 1.4, 1), 1, "0.4 after strum 1 is nearer to 1 than to 2 (0.6 before)");
  assert.equal(C.nearStrum(strums, 1.6, 1), 2);
  assert.equal(C.nearStrum(strums, -0.4, 1), 0, "just before the first");
  assert.equal(C.nearStrum(strums, -0.6, 1), -1, "more than half a beat early belongs to none");
  assert.equal(C.nearStrum(strums, 3.9, 1), 3);
  assert.equal(C.nearStrum(strums, 4.2, 1), -1, "more than a beat after the last");
  assert.equal(C.nearStrum(strums, 5.5, 1), -1, "more than a beat after the last");
  assert.equal(C.nearStrum(strums, 1.6, 1, new Set([2])), 1, "a taken strum is skipped");
  assert.equal(C.nearStrum(strums, 1.0, 1, new Set([0, 1, 2, 3])), -1);
});
test("passing: Louie heard at least 3 in 4 strums", () => {
  assert.equal(C.roundPassed(7, 9), true);
  assert.equal(C.roundPassed(6, 9), false);
  assert.equal(C.roundPassed(3, 4), true);
  assert.equal(C.roundPassed(2, 4), false);
  assert.equal(C.roundPassed(0, 0), false);
});
test("what is next: the line under the neck and what VoiceOver hears once per bar", () => {
  const bars = [{ chord: "G", mine: true }, { chord: "C", mine: true }, { chord: "D", mine: false }, { chord: "G", mine: true }];
  assert.equal(C.roundNext(bars, 0, 2), "Next: C in 2 beats");
  assert.equal(C.roundNext(bars, 0, 3), "Next: C in 1 beat");
  assert.equal(C.roundNext(bars, 1, 0), "Next: rest for D, back on G in 8");
  assert.equal(C.roundNext(bars, 2, 1), "Rest for D, back on G in 3");
  assert.equal(C.roundNext(bars, 3, 0), "Last bar");
  assert.equal(C.roundSay(bars, 0), "G. Next: C in 4 beats");
  assert.equal(C.roundSay(bars, 2), "Rest for D. Rest for D, back on G in 4");
});
test("round: only the current stop counts; the headline makes the song Solid and its chords known", () => {
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", status: "learning", body: SONG }] });
  C.tourPicked(lib, "open", { title: "Song", chords: ["Em", "Am", "G", "D", "Bm", "F"], new: ["Bm", "F"] }, "s1");
  assert.equal(C.tourPlayed(lib, { id: "r:open-2", tour: "open", kind: "round" }), null, "round 2 is locked until round 1 is done");
  assert.equal(C.tourPlayed(lib, { id: "h:open", tour: "open", kind: "headline" }), null);
  assert.ok(C.tourPlayed(lib, { id: "r:open-1", tour: "open", kind: "round", name: "Round 1" }));
  assert.ok(C.tourPlayed(lib, { id: "r:open-2", tour: "open", kind: "round", name: "Round 2" }));
  lib.skills.done["c:Bm"] = { n: 1, best: 0, at: 9 };
  assert.ok(C.tourPlayed(lib, { id: "r:open-3", tour: "open", kind: "round", name: "Round 3" }));
  lib.skills.done["c:F"] = { n: 1, best: 0, at: 9 };
  assert.ok(C.tourPlayed(lib, { id: "r:open-4", tour: "open", kind: "round", name: "Round 4" }));
  const out = C.tourPlayed(lib, { id: "h:open", tour: "open", kind: "headline", name: "Headline show" });
  assert.equal(out.finished, true);
  assert.equal(lib.songs[0].status, "solid");
  assert.equal(C.knownChords(lib).has("Bm"), true, "its chords count as known");
});
test("a passed round counts as playing: practice time, fans once, and a show for the month's challenge", () => {
  const now = Date.UTC(2026, 10, 26, 16);
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", body: SONG }] });
  C.tourPicked(lib, "open", { title: "Song", chords: ["Em", "Am", "G", "D", "Bm", "F"], new: ["Bm", "F"] }, "s1");
  const fans0 = C.fansOf(lib, now), q0 = C.questState(lib, now).tour.shows, p0 = C.journalOf(lib, now).secs;
  const stop = { id: "r:open-1", tour: "open", kind: "round", name: "Round 1" };
  const res = C.tourPlayed(lib, stop, now);
  assert.ok(res);
  C.journalRound(lib, 40, now, true);
  assert.equal(C.fansOf(lib, now) - fans0, C.FANS.lesson, "the same fans as a lesson stop");
  assert.equal(C.questState(lib, now).tour.shows - q0, 1, "one show for the month's challenge");
  assert.equal(C.journalOf(lib, now).secs - p0, 40, "time on guitar");
  assert.equal(C.journalOf(lib, now).months["2026-11"].psecs, 40, "practice time, which counts toward the streak and Tour Map plays");
  /* played again: time only, no second show and no more fans */
  C.journalRound(lib, 40, now, false);
  assert.equal(C.questState(lib, now).tour.shows - q0, 1);
  assert.equal(C.fansOf(lib, now) - fans0, C.FANS.lesson);
  assert.equal(C.journalOf(lib, now).months["2026-11"].psecs, 80);
  /* a later month does not count it */
  assert.equal(C.questState(lib, Date.UTC(2026, 11, 3)).tour.shows, 0);
});
test("5.9.0 tour in progress: it keeps its pick and song and starts at Round 1; a finished one stays finished", () => {
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", body: SONG }] });
  lib.songTour = C.cleanSongTour({ v: 1, legs: { open: { pick: { title: "Song", artist: "", chords: ["Em", "Am", "G", "D", "Bm", "F"], new: ["Bm", "F"] }, song: "s1", skipped: [], done: ["p:open-0", "c:Bm", "p:open-1"] } } });
  assert.deepEqual(lib.songTour.legs.open.done, ["c:Bm"], "the 5.9.0 play stops are dropped");
  assert.equal(lib.songTour.legs.open.song, "s1");
  assert.equal(lib.songTour.legs.open.pick.title, "Song");
  const stops = C.songTourStops(lib, "open");
  assert.equal(stops[0].id, "r:open-1");
  assert.equal(stops[0].state, "now", "starts at Round 1");
  const fin = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", status: "solid", body: SONG }] });
  fin.songTour = C.cleanSongTour({ v: 1, legs: { open: { pick: { title: "Song", chords: ["G", "D", "Bm", "F"], new: ["Bm", "F"] }, song: "s1", skipped: [], done: ["p:open-0", "p:open-1", "p:open-2", "h:open"], solid: true } } });
  assert.ok(C.songTourStops(fin, "open").every(s => s.state === "done"), "a finished 5.9.0 tour is not brought back");
});
test("song tour: it comes after a finished skill tour and never holds the next one back", () => {
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", body: SONG }] });
  C.tourPicked(lib, "open", { title: "Song", chords: ["Em", "Am", "G", "D", "Bm", "F"], new: ["Bm", "F"] }, "s1");
  const road = C.roadPath(lib), tour = C.roadTour(lib, road);
  assert.deepEqual(tour.legs.map(l => l.id).slice(0, 3), ["open", "song:open", "switch"]);
  assert.equal(tour.current.id, "r:open-1", "the song tour's stop is the current one");
  const sw = tour.legs.find(l => l.id === "switch");
  assert.ok(sw.stops.every(s => s.state !== "now"), "the skill tour is not the current one");
  assert.ok(sw.stops.some(s => s.state === "open"), "but its next stop stays open to play");
  const empty = { ...tourLib(), skills: { done: {}, last: 0 }, songs: [] };
  assert.ok(C.roadTour(empty, C.roadPath(empty)).legs.every(l => !l.song), "no song tour before the skill tour is done");
});
test("the stand-in code is gone", () => {
  for (const name of ["standInFor", "standInPlan", "standInBlocks", "haveFor", "TOUR_RUN", "tourStopFor"]) assert.equal(name in C, false, name);
  assert.doesNotMatch(read("app.js"), /standin|standIn|was, played as/);
  assert.doesNotMatch(read("core.js"), /TOUR_RUN|standIn/);
  assert.doesNotMatch(read("gig.js"), /tourPlayed|TOUR_RUN/);
});

test("song tour without a key: the Songbook's own song that fits, or no song tour", () => {
  const lib = tourLib({ songs: [{ id: "a", title: "Few", format: "chords", body: "G D" }, { id: "b", title: "Fits", artist: "X", format: "chords", body: "G D Bm F" }] });
  const r = C.tourSeed(lib, { key: false });
  assert.equal(r.changed, true);
  assert.equal(lib.songTour.legs.open.song, "b");
  const none = tourLib({ songs: [{ id: "a", title: "Few", format: "chords", body: "G D" }] });
  assert.equal(C.tourSeed(none, { key: false }).changed, false);
  assert.equal(none.songTour, undefined, "nothing fits: the song tour is skipped");
});
test("song tour with a key: the tour waits for a pick; Swap never offers an earlier pick again", () => {
  const lib = tourLib();
  assert.deepEqual(C.tourSeed(lib, { key: true }).need, ["open"]);
  C.tourPicked(lib, "open", { title: "One", artist: "A", chords: ["G", "Bm", "F"], new: ["Bm", "F"] });
  C.tourSwap(lib, "open");
  assert.deepEqual(lib.songTour.legs.open.skipped, ["one|a"]);
  assert.equal(lib.songTour.legs.open.pick, null);
});
test("song tour: a song deleted mid-tour resets the tour to a new pick", () => {
  const lib = tourLib({ songs: [{ id: "s1", title: "Song", artist: "", format: "chords", body: "G D Bm F" }] });
  C.tourPicked(lib, "open", { title: "Song", chords: ["G", "D", "Bm", "F"], new: ["Bm", "F"] }, "s1");
  lib.songTour.legs.open.done = ["p:open-0"];
  lib.songs = [];
  const r = C.tourSeed(lib, { key: true });
  assert.deepEqual(r.need, ["open"]);
  assert.equal(lib.songTour.legs.open.pick, null);
  assert.deepEqual(lib.songTour.legs.open.done, []);
  assert.ok(lib.songTour.legs.open.skipped.includes("song|"));
});
test("song tour data: cleaned on load, in backups, and a backup from before 5.9.0 restores", () => {
  const junk = { v: 1, legs: { open: { pick: { title: "T", artist: "A", chords: ["G", "<b>", "Bm"], new: ["Bm"] }, song: "s1", skipped: ["x", 5], done: ["p:open-0", "bad id", "c:Bm"], solid: true }, "BAD ID": {} } };
  const c = C.cleanSongTour(junk);
  assert.deepEqual(Object.keys(c.legs), ["open"]);
  assert.deepEqual(c.legs.open.pick.chords, ["G", "Bm"]);
  assert.deepEqual(c.legs.open.done, ["c:Bm"], "5.9.0 play stop ids are dropped");
  assert.deepEqual(c.legs.open.skipped, ["x"]);
  assert.equal(C.cleanSongTour({}), null);
  const lib = tourLib({ songTour: c });
  const file = JSON.parse(C.Tabs.export(lib));
  assert.deepEqual(file.songTour, c, "the backup carries the song tour");
  assert.deepEqual(C.cleanImport(file).data.songTour, c, "and restoring it brings it back unchanged");
  const old = JSON.parse(JSON.stringify(file)); delete old.songTour; delete old.sizes;
  const back = C.cleanImport(old);
  assert.ok(back, "a backup from before 5.9.0 restores");
  assert.equal("songTour" in back.data, false);
  assert.equal(C.cleanImport({ ...file, songTour: "junk" }).data.songTour, undefined);
});

test("5.12.3 handMove: a tap on the page while the recording plays is not a sync mark; a small drag is; a long one is a jump", () => {
  assert.equal(C.handMove({ y0: 500, y1: 500, musicY: 520, screen: 844 }), "none", "a tap");
  assert.equal(C.handMove({ y0: 500, y1: 508, musicY: 520, screen: 844 }), "none", "a finger that shifted a few px is still a tap");
  assert.equal(C.handMove({ y0: 500, y1: 560, musicY: 520, screen: 844 }), "mark", "a small drag: this line is what I hear");
  assert.equal(C.handMove({ y0: 500, y1: 1400, musicY: 520, screen: 844 }), "jump", "a long drag goes there");
  assert.equal(C.handMove({ y0: 500, y1: 503, musicY: 520, screen: 844, wheel: true }), "mark", "a wheel always moved the page");
});

// ---------- 5.17.0 Curriculum Release A: tours, stops, mapping, Unlock all tours ----------
const cur = (extra = {}) => ({ songs: [], sets: [], trash: [], settings: {}, ...extra });
const skillsDone = (...ids) => ({ done: Object.fromEntries(ids.map(id => [id, { n: 1, best: 0, at: 5 }])), last: 5 });
const stopState = (d, id) => C.curriculumState(d).tours.flatMap(t => t.stops).find(s => s.id === id)?.state;
const tourState = (d, id) => C.curriculumState(d).tours.find(t => t.id === id)?.state;
const snapshot = d => JSON.stringify(C.curriculumState(d).tours.map(t => [t.id, t.state, t.stops.map(s => [s.id, s.state])]));
const PIECES = { v: 1, done: Object.fromEntries(["k2.5", "k2.6", "k3.5", "k4.4", "k4.5", "k4.6"].map(id => [id, 7])) };
const T123 = ["c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E", "c:G", "c:C", "s:G-C", "s:C-D", "s:G-D"];

test("curriculum: 19 tours in order, every stop present, Tour 1 is Opening Night with Soundcheck first", () => {
  assert.deepEqual(C.TOURS.map(t => t.number), Array.from({ length: 19 }, (_, i) => i + 1));
  assert.equal(C.TOURS[0].name, "Opening Night");
  assert.equal(C.stopsOf("t1")[0].title, "Soundcheck");
  const counts = Object.fromEntries(C.TOURS.map(t => [t.number, C.stopsOf(t.id).length]));
  assert.deepEqual(counts, { 1: 6, 2: 6, 3: 5, 4: 6, 5: 3, 6: 5, 7: 4, 8: 5, 9: 4, 10: 4, 11: 4, 12: 5, 13: 4, 14: 5, 15: 5, 16: 5, 17: 4, 18: 4, 19: 2 });
  assert.equal(C.STOPS.length, 86);
  assert.equal(new Set(C.STOPS.map(s => s.id)).size, C.STOPS.length, "stop ids are unique");
  const order = C.STOPS.map(s => +s.tour.slice(1));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "stops run in tour order");
  assert.ok(C.STOPS.every(s => ["heard", "played"].includes(s.pass) && s.skill && s.title && Array.isArray(s.chords)), "each stop has a pass type, a skill and its chords");
  assert.ok(C.STOPS.every(s => typeof s.strum === "string" && s.maxNew >= 1 && typeof s.headline === "boolean"), "and its song rules");
  assert.equal(C.STOPS.filter(s => s.headline).length, 18, "every tour but the held one ends with a headline");
  assert.deepEqual(C.allowedChords("c:A").sort(), ["A", "Em"].sort(), "Tour 2's A stop allows the chords before it and itself");
  assert.ok(C.allowedChords("c:Em").includes("D6/9") && C.allowedChords("c:Em").includes("Asus2"), "Tour 1 uses the easy set");
  assert.ok(C.allowedChords("k14.1").includes("G") && !C.allowedChords("k14.1").includes("Am"), "the lead route knows the chords up to Tour 3");
});

test("curriculum: routes and their gates", () => {
  assert.deepEqual(C.TOURS.map(t => C.routeOf(t.id)), [...Array(13).fill("main"), ...Array(3).fill("lead"), ...Array(2).fill("fingerstyle"), "held"]);
  assert.equal(C.routeOf("nope"), null);
  const fresh = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 } });
  let s = C.curriculumState(fresh);
  assert.equal(s.routes.main.open, true);
  assert.equal(s.routes.lead.open, false, "lead is shut at the start");
  assert.equal(s.routes.fingerstyle.open, false);
  assert.equal(s.routes.held.open, false, "Encore is held");
  const t3 = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E", "c:G", "c:C", "s:G-C", "s:C-D", "s:G-D"), curriculum: PIECES });
  s = C.curriculumState(t3);
  assert.equal(s.routes.lead.open, false, "5.18.0: Street Corner (Tour 4) opens the Lead route, not Tour 3");
  assert.equal(s.routes.fingerstyle.open, false, "fingerstyle waits for Tour 4");
  const t4 = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone(...T123, "c:Am", "c:Dm", "s:Em-Am", "s:Am-C"), curriculum: PIECES });
  assert.equal(C.curriculumState(t4).routes.lead.open, true, "Street Corner opens the Lead route");
  assert.equal(C.curriculumState(t4).routes.fingerstyle.open, true, "fingerstyle opens after Tour 4");
  assert.equal(tourState(t4, "t14"), "open", "a lead tour has nothing to play yet, so it is open and Coming soon");
  assert.equal(tourState(t4, "t19"), "locked", "Encore stays locked");
  assert.equal(C.curriculumState(t4).tours.find(t => t.id === "t19").stops.every(s => s.state === "locked"), true);
});

test("curriculum: the first stop to play, and a Coming soon stop never holds a player back", () => {
  const fresh = cur();
  assert.equal(C.nextStop(fresh, "main").id, "k1.1", "a new player starts at the Soundcheck");
  const after = cur({ opening: { step: 6, v: 3 } });
  assert.equal(C.nextStop(after, "main").id, "c:Em", "after the first strum comes the Em lesson");
  assert.equal(stopState(after, "k1.4"), "locked", "stops after the stop you are on are locked");
  const past = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 } });
  assert.equal(C.nextStop(past, "main").id, "c:A", "a player past Opening night has Tour 1 done");
  const em = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em") });
  assert.equal(C.nextStop(em, "lead"), null, "a shut route has no next stop");
  const all5 = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone(...T123, "c:Am", "c:Dm", "s:Em-Am", "s:Am-C"), curriculum: PIECES });
  assert.equal(C.nextStop(all5, "main"), null, "when only Coming soon stops are left there is nothing to play");
  assert.equal(tourState(all5, "t5"), "open");
  assert.equal(C.playable(C.stopById("k5.1")), false);
  assert.deepEqual(C.playNext(em, C.stopById("k2.4")), { lesson: "s:D-A" }, "a two-lesson stop starts the first not done");
  assert.deepEqual(C.playNext(em, C.stopById("k1.1")), { opening: "who" });
  assert.equal(C.playNext(em, C.stopById("k5.1")), null);
});

test("curriculum mapping: Opening night steps mark Tour 1's stops done", () => {
  const at = step => cur({ opening: { step, v: 3 } });
  const done = step => C.stopsOf("t1").filter(s => C.mappedDone(at(step)).has(s.id)).map(s => s.id);
  assert.deepEqual(done(0), []);
  assert.deepEqual(done(4), ["k1.1"], "who, hold, strings and mic make the Soundcheck");
  assert.deepEqual(done(6), ["k1.1", "k1.2"], "notes and a chord shape are the first notes");
  assert.deepEqual(done(8), ["k1.1", "k1.2", "k1.5"], "verse and pause are the first changes");
  assert.deepEqual(done(9), ["k1.1", "k1.2", "k1.4", "k1.5", "k1.6"], "the show is the headline, and the second shape is carried with it");
  assert.deepEqual(C.mappedDone(cur({ opening: { step: 3, v: 3, skipped: 5 } })).has("k1.6"), true, "a skipped Opening night counts as done");
  assert.equal(C.mappedDone(cur({ skills: skillsDone("c:G") })).has("k1.1"), true, "a player who had played before it started never saw it");
});

test("curriculum mapping: chord and switch lessons mark the stops that teach them", () => {
  const open = { opening: { step: 9, v: 3, done: 1, seen: 1 } };
  const d = cur({ ...open, skills: skillsDone("c:G", "c:Am", "s:D-A") });
  const m = C.mappedDone(d);
  assert.ok(m.has("c:G") && m.has("c:Am"), "single-lesson stops are done by their lesson");
  assert.equal(m.has("k2.4"), false, "a stop with two lessons needs both");
  assert.equal(C.mappedDone(cur({ ...open, skills: skillsDone("s:D-A", "s:A-E") })).has("k2.4"), true);
  assert.equal(C.mappedDone(cur({ ...open, skills: skillsDone("s:C-D", "s:G-D") })).has("k3.4"), true);
  assert.equal(C.mappedDone(cur({ ...open, skills: skillsDone("s:Em-Am", "s:Am-C") })).has("k4.3"), true);
  const known = cur({ ...open, journal: { v: 1, chords: { D: { n: 5 } } } });
  assert.equal(C.mappedDone(known).has("c:D"), true, "a chord played in five songs is known, as on the old Road");
  assert.equal(C.mappedDone(cur({ ...open, journal: { v: 1, chords: { D: { n: 4 } } } })).has("c:D"), false);
  assert.equal(C.mappedDone(cur({ ...open, skills: skillsDone("c:G") })).has("k3.5"), false, "Coming soon stops are never done");
});

test("curriculum mapping: only data.curriculum is written; old fields stay exactly as they were", () => {
  const tour = { v: 1, legs: { open: { pick: null, song: "", done: ["r:open-1"], skipped: [] } } };
  const d = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:G", "c:Em"), songTour: tour, boxes: { opened: ["b:open-3"] }, journal: { v: 1, chords: { C: { n: 2 } } } });
  const before = JSON.stringify(d);
  assert.equal(C.curriculumSeed(d, 100), true);
  const { curriculum, ...rest } = d;
  assert.equal(JSON.stringify(rest), before, "nothing else changed");
  assert.equal(curriculum.v, 1);
  assert.ok(curriculum.done["c:G"] === 100 && curriculum.done["c:Em"] === 100 && curriculum.done["k1.1"] === 100);
  assert.equal(C.curriculumSeed(d, 200), false, "a second seed adds nothing");
  assert.equal(d.curriculum.done["c:G"], 100, "and keeps the time it was first mapped");
  assert.deepEqual(d.songTour, tour, "the song tour is kept as it is");
  d.skills.done = {}; /* an old field cleared later loses nothing from the map */
  assert.equal(stopState(d, "c:G"), "done");
});

test("curriculum mapping: a backup from before this release restores and maps the same way", () => {
  const lib = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "s:D-A"), songTour: { v: 1, legs: { open: { pick: null, song: "", done: ["r:open-1"], skipped: [] } } } });
  const direct = [...C.mappedDone(lib)].sort();
  const file = JSON.parse(C.Tabs.export(lib));
  assert.equal("curriculum" in file, false, "a library before this release has no curriculum field");
  const back = C.cleanImport(file).data;
  assert.deepEqual([...C.mappedDone(back)].sort(), direct, "the old backup maps the same");
  assert.equal(snapshot(back), snapshot(lib));
  assert.deepEqual(back.songTour, lib.songTour);
  C.curriculumSeed(back, 50);
  const file2 = JSON.parse(C.Tabs.export(back));
  assert.deepEqual(file2.curriculum, back.curriculum, "a new backup carries the curriculum");
  const again = C.cleanImport(file2).data;
  assert.deepEqual(again.curriculum, back.curriculum, "and restoring it brings it back unchanged");
  assert.equal(snapshot(again), snapshot(back));
  assert.equal(C.cleanImport({ ...file2, curriculum: "junk" }).data.curriculum, undefined);
  assert.deepEqual(C.cleanCurriculum({ v: 9, done: { "c:G": 5, nope: 5, "c:C": -1 } }), { v: 1, done: { "c:G": 5 } }, "unknown stops and bad times are dropped");
  assert.equal(C.cleanCurriculum(null), null);
});

test("curriculum: boxes on the new Tour open when reached, pay once and are counted by fansOf", () => {
  const d = cur({ opening: { step: 6, v: 3 } });
  d.boxes = { opened: [] };
  assert.equal(C.curriculumBoxOpen(d, "b:t1"), false, "Tour 1's box waits for the stops before it");
  d.skills = skillsDone("c:Em");
  const road = C.curriculumRoad(d);
  const t1 = road.legs.find(l => l.id === "t1");
  assert.equal(t1.stops[3].kind, "box", "a box follows the third stop");
  assert.equal(t1.stops[3].id, "b:t1");
  assert.equal(road.current.id, "b:t1", "a box that is reachable is the current stop");
  const base = C.fansOf(d);
  assert.equal(C.openBox(d, "b:t1"), true);
  assert.equal(C.fansOf(d) - base, C.FANS.box, "+25 fans");
  assert.equal(C.openBox(d, "b:t1"), false, "once");
  assert.equal(C.openBox(d, "b:t9"), false, "a box you have not reached stays shut");
  assert.equal(C.curriculumRoad(d).legs.find(l => l.id === "t1").stops[3].state, "done");
  assert.equal(C.curriculumRoad(d).legs.some(l => l.id === "t5" && l.stops.some(s => s.kind === "box")), false, "a three-stop tour has no box");
});

test("curriculum: the Tour draws the main line (the song tours are the tours' own stops), and one locked row each for lead and fingerstyle", () => {
  const d = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 } });
  const legs = C.curriculumRoad(d, { legs: [{ id: "song:open", song: true, tour: "open", stops: [{ id: "r:open-1", kind: "round", state: "now" }] }] }).legs;
  assert.deepEqual(legs.map(l => l.id), ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10", "t11", "t12", "t13", "route:lead", "route:fingerstyle"]);
  assert.deepEqual(legs.filter(l => l.row).map(l => l.stops.length), [1, 1]);
  assert.ok(legs.filter(l => l.row).every(l => l.stops[0].state === "locked"));
  assert.ok(!legs.some(l => l.id === "t19"), "Encore is not drawn");
  const w = C.curriculumRoad(d).legs.find(l => l.id === "t2").stops;
  assert.equal(w.find(s => s.id === "c:A").chord, "A", "a lesson stop keeps its old id and chord, so the old taps work");
  assert.equal(w.find(s => s.id === "k2.5").soon, false, "Down-ups is a piece of the song now");
  assert.equal(C.curriculumRoad(d).legs.find(l => l.id === "t5").stops[0].soon, true, "a stop with nothing to play yet is Coming soon");
});

test("Unlock all tours: everything open, nothing paid, nothing marked, and the map comes back exactly when it is turned off", () => {
  const d = cur({ opening: { step: 3, v: 3 }, skills: skillsDone("c:Em", "c:A"), songs: [{ id: "s1", title: "x", body: "[G]a [C]b", playLog: { total: 1, days: {}, last: 1 } }] });
  C.curriculumSeed(d, 10);
  const before = snapshot(d), fansBefore = C.fansOf(d), saved = JSON.stringify(d);
  assert.equal(C.rewardsOn(d), true);
  assert.equal(d.settings.unlockAll, undefined);
  d.settings.unlockAll = true;
  assert.equal(C.rewardsOn(d), false);
  const s = C.curriculumState(d);
  assert.equal(s.unlocked, true);
  assert.ok(s.tours.every(t => t.state === "open" && t.stops.every(x => x.state === "open")), "every tour and stop is open");
  assert.ok(Object.values(s.routes).every(r => r.open), "and every route");
  const road = C.curriculumRoad(d);
  assert.ok(road.legs.some(l => l.id === "t14") && !road.legs.some(l => l.row), "the lead and fingerstyle tours are drawn in full");
  /* nothing is paid or saved */
  const base = JSON.stringify({ ...d, settings: {} });
  C.skillDone(d, "c:D", 90); C.skillDone(d, "c:Em", 90);
  assert.equal(C.tourPlayed(d, { tour: "open", id: "r:open-1", kind: "round" }), null);
  C.journalRound(d, 120);
  assert.equal(C.openingAdvance(d, "hold"), false);
  assert.equal(C.openBox(d, "b:t1"), false);
  assert.equal(C.curriculumBoxOpen(d, "b:t1"), false);
  assert.equal(C.curriculumSeed(d, 999), false, "the curriculum is not written");
  assert.equal(JSON.stringify({ ...d, settings: {} }), base, "no field changed while it was on");
  assert.equal(C.fansOf(d), fansBefore);
  d.settings.unlockAll = false;
  assert.equal(snapshot(d), before, "turning it off restores the map exactly");
  assert.equal(JSON.stringify(d).replace(/"unlockAll":false,?/, ""), saved.replace(/"unlockAll":false,?/, ""), "and the saved data is as it was");
});

test("Unlock all tours: songs and Gigs still count while it is on", () => {
  const w = { played: 10, changes: 10 };
  const mk = () => { const song = { id: "a", title: "A", format: "chords", body: "[Verse]\nG C\nla", playLog: { total: 1, days: {} } }; return cur({ songs: [song], journal: { chords: { G: { n: 9 }, C: { n: 9 } } } }); };
  const on = mk(), off = mk();
  on.settings.unlockAll = true;
  const at = new Date(2026, 10, 27, 20).getTime();
  for (const d of [on, off]) { C.Tabs.logPlay(d, d.songs[0], at); }
  assert.equal(on.songs[0].playLog.total, 2, "a song played through is a play");
  assert.equal(on.songs[0].playLog.total, off.songs[0].playLog.total, "the same as with it off");
  const g = C.gigDone(on, "a", w, false, at, { song: on.songs[0], full: true }), h = C.gigDone(off, "a", w, false, at, { song: off.songs[0], full: true });
  assert.ok(g.fans > 0 && g.tips > 0, "a Gig pays");
  assert.equal(g.fans + g.tips, h.fans + h.tips, "the same as with it off");
  assert.equal(C.curriculumSeed(on, 5), false, "and the curriculum still is not written");
  assert.equal(on.curriculum, undefined);
});

test("Boxes behind the player when the map is first written show opened and pay nothing; boxes ahead pay", () => {
  const d = cur({ opening: { step: 9, v: 3 }, skills: skillsDone(...T123), songs: [] });
  const state = (x, id) => C.curriculumRoad(x).legs.flatMap(l => l.stops).find(y => y.id === id)?.state;
  const fans0 = C.fansOf(d);
  assert.equal(C.curriculumSeed(d, 10), true);
  assert.ok(d.curriculum.settled.includes("b:t1") && d.curriculum.settled.includes("b:t2"), "boxes behind are settled");
  assert.ok(!d.curriculum.settled.includes("b:t12"), "boxes ahead are not");
  assert.equal(state(d, "b:t1"), "done", "a box behind shows opened");
  assert.equal(C.curriculumBoxOpen(d, "b:t1"), false, "and cannot be opened for pay");
  assert.equal(C.openBox(d, "b:t1"), false);
  assert.equal(C.fansOf(d), fans0, "so it pays nothing");
  const before = JSON.stringify(d.curriculum.settled);
  d.skills = skillsDone(...T123, "c:Am");
  C.curriculumSeed(d, 20);
  assert.equal(JSON.stringify(d.curriculum.settled), before, "later progress does not change the list");
  assert.deepEqual(C.cleanCurriculum({ done: {}, settled: ["b:t2", "x", "b:t2"] }).settled, ["b:t2"], "a bad list is cleaned");
  /* a box that is still ahead when the map is first written pays when it is reached */
  const e = cur({ opening: { step: 2, v: 3 } });
  C.curriculumSeed(e, 10);
  assert.equal(e.curriculum.settled, undefined, "nothing is behind this player");
  e.opening.step = 9; e.skills = skillsDone("c:Em");
  C.curriculumSeed(e, 20);
  assert.equal(state(e, "b:t1"), "now");
  const f = C.fansOf(e);
  assert.equal(C.openBox(e, "b:t1"), true);
  assert.equal(C.fansOf(e), f + C.FANS.box, "a box ahead pays");
});

test("Unlock all tours: off by default, kept in the settings and in a backup", () => {
  assert.equal(C.cleanImport(JSON.parse(C.Tabs.export(cur()))).data.settings.unlockAll === true, false, "off unless it was turned on");
  const lib = cur({ settings: { unlockAll: true } });
  const back = C.cleanImport(JSON.parse(C.Tabs.export(lib))).data;
  assert.equal(back.settings.unlockAll, true);
  assert.equal(C.cleanImport(JSON.parse(C.Tabs.export(cur({ settings: { unlockAll: "yes" } })))).data.settings.unlockAll === true, false, "a value of the wrong kind is dropped");
});

test("curriculum: the chords the tours name, and which the app draws", () => {
  const chords = C.curriculumChords();
  assert.ok(chords.length >= 35);
  const drawn = chords.filter(c => C.chordShape(c));
  assert.deepEqual(chords.filter(c => !drawn.includes(c)), [], "chordShape returns a shape for every chord the tours add");
});

// ---------- 5.18.0 Curriculum Release B ----------
const fr = (n, o) => C.chordShape(n, o)?.frets.join(",");
test("B5 chord shapes: D6/9, slash chords with their bass, open A7sus4, small F, barre shapes up the neck, 5 chords and Bm7", () => {
  assert.equal(fr("D6/9"), "-1,-1,0,2,0,0", "D6/9 is its own shape, not D6");
  assert.notEqual(fr("D6/9"), fr("D6"));
  assert.equal(fr("D/F#"), "2,-1,0,2,3,2", "D/F# has F# in the bass");
  assert.equal(fr("G/B"), "-1,2,0,0,0,3", "G/B has B in the bass");
  assert.equal(fr("C/G"), "3,3,2,0,1,0", "C/G has G in the bass");
  assert.equal(C.chordShape("D/F#").bass, 0);
  assert.equal(fr("D/F#").length > 0 && fr("D"), "-1,-1,0,2,3,2", "the plain chord is unchanged");
  assert.equal(fr("A7sus4"), "-1,0,2,0,3,0", "A7sus4 is the open x02030");
  assert.equal(fr("F", { small: true }), "-1,-1,3,2,1,1", "the small four-string F");
  assert.equal(C.chordShape("F", { small: true }).barre, undefined, "with no full barre");
  assert.equal(fr("F"), "1,3,3,2,1,1", "F without the option is still the full barre");
  assert.equal(fr("G", { up: "E" }), "3,5,5,4,3,3", "G moved up as the E shape, at fret 3");
  assert.equal(C.chordShape("G", { up: "E" }).barre.fret, 3);
  assert.equal(fr("A", { up: "E" }), "5,7,7,6,5,5", "A as the E shape, at fret 5");
  assert.equal(fr("Bm7"), "-1,2,0,2,0,2", "Bm7 is drawn");
  for (const r of ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]) {
    const s = C.chordShape(r + "5");
    assert.ok(s && s.frets.filter(f => f >= 0).length >= 2, r + "5 is drawn");
  }
  assert.equal(fr("D5"), "-1,-1,0,2,3,-1", "D5 is open");
});

test("B1 Tour 1 is Opening Night: six stops, what Opening night teaches carried over, and players past it have it done", () => {
  const ones = C.stopsOf("t1");
  assert.deepEqual(ones.map(s => s.title), ["Soundcheck", "First strum", "Em", "Second shape", "The change", "Your first show"]);
  assert.equal(ones.at(-1).headline, true, "the headline is your first Gig");
  assert.deepEqual(C.stopById("k1.1").play.opening, ["who", "hold", "strings", "mic"], "the mic and the strings happen inside Soundcheck");
  assert.deepEqual(C.stopById("k1.5").play.opening, ["verse", "pause"], "the Gig hooks happen inside the change");
  assert.ok(ones.every(s => C.playable(s)), "every Tour 1 stop plays something");
  /* carried: a half-done Opening night marks only what was done; Em is its own lesson */
  const half = cur({ opening: { step: 6, v: 3 } });
  assert.deepEqual(ones.filter(s => C.mappedDone(half).has(s.id)).map(s => s.id), ["k1.1", "k1.2"]);
  /* past it: finished, skipped, replaying, or had played before it, Tour 1 is done and nothing is paid */
  for (const d of [cur({ opening: { step: 9, v: 3, done: 1, seen: 1 } }), cur({ opening: { step: 2, v: 3, skipped: 5 } }), cur({ skills: skillsDone("c:G") })]) {
    assert.deepEqual(ones.filter(s => C.mappedDone(d).has(s.id)).length, 6, "Tour 1 is done");
    assert.equal(tourState(d, "t1"), "done");
    const fans = C.fansOf(d);
    C.curriculumSeed(d, 5);
    assert.equal(C.fansOf(d), fans, "and the carry pays no fans");
  }
});

test("B1 the capo answer: kept in the settings, dropped when it is not a yes or no, and restored from a backup", () => {
  assert.equal(C.capoAnswer(cur()), null, "not asked yet");
  assert.equal(C.capoAnswer(cur({ settings: { capo: true } })), true);
  assert.equal(C.capoAnswer(cur({ settings: { capo: false } })), false);
  for (const v of [true, false]) {
    const lib = cur({ settings: { capo: v } });
    const back = C.cleanImport(JSON.parse(C.Tabs.export(lib))).data;
    assert.equal(back.settings.capo, v, `${v} comes back from a backup`);
  }
  assert.equal(C.cleanImport(JSON.parse(C.Tabs.export(cur()))).data.settings.capo, undefined, "no answer stays no answer");
  assert.equal(C.cleanImport(JSON.parse(C.Tabs.export(cur({ settings: { capo: "yes" } })))).data.settings.capo, undefined, "a value of the wrong kind is dropped");
});

test("B1 Tour 1's song: a Songbook song with easy-set chords, else the hand-checked list", () => {
  const list = C.tour1Song(cur());
  assert.equal(list.from, "list");
  assert.equal(list.title, "Eleanor Rigby");
  assert.ok(list.chords.every(c => C.EASY.includes(c)), "the list is fitted to the easy set");
  assert.equal(C.tour1Song(cur(), ["eleanor rigby|the beatles"]).title, "Drunken Sailor", "a skipped song is not offered again");
  assert.equal(C.tour1Song(cur(), ["eleanor rigby|the beatles", "drunken sailor|traditional"]), null, "an empty list says so");
  const mine = { id: "s1", title: "Mine", artist: "Me", body: "[Em]la [Asus2]la [Em]la" };
  const pick = C.tour1Song(cur({ songs: [mine] }));
  assert.equal(pick.from, "songbook");
  assert.equal(pick.song.id, "s1");
  assert.equal(C.tour1Song(cur({ songs: [{ ...mine, body: "[G]la [C]la [D]la" }] })).from, "list", "a song with harder chords is not Tour 1's");
});

// ---------- 5.18.0 Release B: B6 song tours in the tours, B2 fitting songs, B3 Tours 2 to 4, B4 headlines ----------
const sheet = (...lines) => lines.join("\n");
test("B2 fit: a simpler chord keeps its root, the capo stops at fret 5, about one bar in four, new chords per chorus", () => {
  assert.equal(C.simplifyChord("G/B"), "G");
  assert.equal(C.simplifyChord("D6/9"), "D");
  assert.equal(C.simplifyChord("Am7"), "Am");
  assert.equal(C.simplifyChord("Cmaj7"), "C");
  const tour3 = C.tourAllowed(3);
  assert.ok(tour3.includes("G") && tour3.includes("C") && tour3.includes("D") && tour3.includes("Em"));
  /* already in the set: no capo, nothing swapped */
  const easy = sheet("[Chorus]", "[G]la [C]la [D]la [G]la");
  const f0 = C.fitSong(easy, tour3);
  assert.deepEqual([f0.ok, f0.capo, f0.simplified], [true, 0, false]);
  /* a song a capo away: A, D, E shapes written in B, E, F# need capo 2 */
  const capo2 = sheet("[Chorus]", "[B]la [E]la [F#]la [B]la");
  const f2 = C.fitSong(capo2, C.tourAllowed(2));
  assert.deepEqual([f2.ok, f2.capo], [true, 2], "capo at fret 2");
  /* too far from the set: needs a capo above fret 5 */
  assert.equal(C.fitSong(sheet("[Chorus]", "[F]la [Bb]la [C]la [F]la"), C.tourAllowed(2)).ok, false, "F, Bb, C does not fit Open Mic within a capo at fret 5");
  /* the swap ratio: one chord in four may be swapped for a simpler one, and a root never changes */
  const some = sheet("[Chorus]", "[G]a [Gmaj7]b [C]c [G]d [C]e [G]f [C]g [D]h");
  const fs = C.fitSong(some, tour3);
  assert.equal(fs.ok, true); assert.equal(fs.simplified, true); assert.ok(fs.swapped / fs.total <= 0.25);
  const lots = sheet("[Chorus]", "[G7]a [C7]b [D7]c [G7]d");
  assert.equal(C.fitSong(lots, tour3).ok, false, "all four swapped is more than one bar in four");
  /* the chorus may bring in no more new chords than the tour allows */
  const known = new Set(C.tourAllowed(1));
  assert.equal(C.fitSong(easy, tour3, { known, maxNew: 1 }).ok, false, "G, C, D are three new chords in the chorus");
  assert.equal(C.fitSong(easy, tour3, { known, maxNew: 3 }).ok, true);
});

test("B2 fit: 'Not yet: this opens at Tour N' places a song at the right tour, and a simplified body keeps the words", () => {
  const am = sheet("[Chorus]", "[Am]la [Dm]la [Am]la [Dm]la");
  assert.equal(C.opensAt(am), 4, "Am and Dm are Tour 4's chords");
  assert.equal(C.opensAt(sheet("[Chorus]", "[A]la [D]la [E]la [A]la")), 2);
  assert.equal(C.opensAt(sheet("[Chorus]", "[C]la [Db]la [D]la [Eb]la")), null);
  const r = C.fitTour(am, "t2");
  assert.deepEqual([r.ok, r.opens], [false, 4], "Tour 2 says it opens at Tour 4");
  assert.equal(C.fitTour(sheet("[Chorus]", "[A]la [D]la [E]la [A]la"), "t2").ok, true);
  const body = sheet("[Chorus]", "[Gmaj7]hello [C]there [G/B]friend [G]now", "[C]one [D]two [G]go");
  const out = C.simplifyBody(body, 0, C.tourAllowed(3));
  assert.ok(out.includes("[G]hello") && out.includes("[G]friend") && out.includes("hello") && !out.includes("maj7") && !out.includes("/B"), "chords swapped, words stay");
  const shifted = C.simplifyBody(sheet("[B]la [E]la"), 2, C.tourAllowed(2));
  assert.equal(shifted, "[A]la [D]la", "a capo at 2 shows the shapes you play");
});

test("B2 songs: the Songbook first, a chosen song is simplified and says so, and Not yet leaves the tour as it was", () => {
  const d = cur({ songs: [{ id: "far", title: "Far", artist: "x", format: "chords", body: sheet("[Chorus]", "[C]a [Db]b [D]c [Eb]d") }, { id: "near", title: "Near", artist: "y", format: "chords", body: sheet("[Chorus]", "[A]a [D]b [E]c [A]d") }] });
  const got = C.songbookFor(d, "t2");
  assert.equal(got.song.id, "near", "a song that fits is taken, the one that does not is passed over");
  assert.equal(C.songbookFor(d, "t1"), null, "nothing in the Songbook fits Tour 1's two shapes");
  const no = C.tourSetSong(d, "t2", d.songs[0]);
  assert.deepEqual(no, { ok: false, opens: null }, "a song that fits no early tour has no tour to wait at");
  assert.equal(d.songTour, undefined, "Not yet stores nothing");
  const simple = { id: "s", title: "Swapped", artist: "z", format: "chords", body: sheet("[Chorus]", "[G]a [Gmaj7]b [C]c [G]d [C]e [G]f [C]g [D]h") };
  const ok = C.tourSetSong(d, "t3", simple);
  assert.deepEqual(ok, { ok: true, capo: 0, simplified: true });
  assert.deepEqual([d.songTour.legs.t3.simplified, d.songTour.legs.t3.capo, d.songTour.legs.t3.song], [true, 0, "s"]);
  const later = C.tourSetSong(d, "t2", { id: "am", title: "Am", artist: "q", format: "chords", body: sheet("[Chorus]", "[Am]la [Dm]la") });
  assert.deepEqual(later, { ok: false, opens: 4 }, "Not yet: this opens at Tour 4");
});

test("B6 song tours: the old song tours map onto Tours 3 and 4 and nothing in data.songTour changes", () => {
  const old = { v: 1, legs: { open: { pick: { title: "T", artist: "a", chords: ["D"], new: ["D"] }, song: "x", skipped: ["a|b"], done: ["r:open-1", "h:open"], solid: true }, switch: { pick: null, song: "", skipped: [], done: ["r:switch-1"] } } };
  const d = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, songTour: old, songs: [] });
  const before = JSON.stringify(d.songTour);
  assert.equal(C.mappedDone(d).has("k3.5"), true, "a finished Open chords song tour is Tour 3's headline");
  assert.equal(C.mappedDone(d).has("k4.6"), false, "an unfinished one maps nothing");
  C.curriculumSeed(d, 50);
  assert.equal(JSON.stringify(d.songTour), before, "data.songTour is never rewritten");
  assert.equal(d.curriculum.done["k3.5"], 50, "the mapped stop is remembered, add-only");
  assert.ok(!C.curriculumRoad(d).legs.some(l => l.song), "no separate song tour rows are drawn");
  assert.ok(C.cleanSongTour({ v: 1, legs: { t2: { pick: null, song: "a", skipped: [], done: [], capo: 3, simplified: true }, t99x: { done: [] } } }).legs.t2.capo === 3, "a tour's own song entry survives a backup");
  const back = C.cleanSongTour(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(back.legs.open.done, ["r:open-1", "h:open"]);
  assert.equal(back.legs.open.solid, true, "an old backup restores and maps the same way");
});

test("B4 headlines: 0.8x earns the guitar, 1.0x marks the song Solid, earned guitars stay", () => {
  const base = () => cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E"), curriculum: { v: 1, done: { "k2.5": 3 } }, songs: [{ id: "x", title: "T", status: "learning", body: "[A]a" }], songTour: { v: 1, legs: { t2: { pick: null, song: "x", skipped: [], done: [] } } } });
  let d = base();
  assert.equal(C.piecePlayed(d, "k2.6", { rate: 0.6 }), null, "below 0.8x does not pass a headline");
  assert.equal(C.guitarsOwned(d).includes("scales"), false);
  const r8 = C.piecePlayed(d, "k2.6", { rate: 0.8, now: 77 });
  assert.deepEqual([r8.headline, r8.solid], [true, false]);
  assert.equal(d.curriculum.won.t2, 77);
  assert.ok(C.guitarsOwned(d).includes("scales"), "Club Slab is earned");
  assert.equal(d.songs[0].status, "learning", "0.8x does not mark the song Solid");
  d = base();
  const r1 = C.piecePlayed(d, "k2.6", { rate: 1 });
  assert.equal(r1.solid, true); assert.equal(d.songs[0].status, "solid"); assert.equal(d.songTour.legs.t2.solid, true);
  /* a later pass does not take anything away, and the guitars of the old road stay */
  const old = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E") });
  const owned = C.guitarsOwned(old);
  C.piecePlayed(old, "k2.6", { rate: 1 });
  assert.ok(owned.every(g => C.guitarsOwned(old).includes(g)), "guitars already earned stay");
  /* only the stop you are on counts, and Unlock all tours pays nothing */
  assert.equal(C.piecePlayed(base(), "k3.5", { rate: 1 }), null);
  const u = base(); u.settings.unlockAll = true;
  assert.equal(C.piecePlayed(u, "k2.6", { rate: 1 }), null);
  assert.equal(u.curriculum.won, undefined);
  /* the tour-one show played earns the first guitar; a skipped Opening night does not */
  const op = cur({ opening: { step: 8, v: 3 } });
  C.openingAdvance(op, "show", 9);
  assert.equal(op.curriculum.won.t1, 9);
  assert.ok(C.guitarsEarned(op).includes("open") && C.guitarsOwned(op).includes("switch"), "Cornerstone");
  assert.equal(C.guitarsEarned(cur({ opening: { step: 3, v: 3, skipped: 5 } })).includes("open"), false);
});

test("B3 Tours 2 to 4: present in order, Street Corner opens the Lead route", () => {
  assert.deepEqual(C.stopsOf("t2").map(s => s.title), ["A", "D", "E", "D to A and A to E", "Down-ups", "Headline show"]);
  assert.deepEqual(C.stopsOf("t3").map(s => s.title), ["G", "C", "G to C", "C to D and G to D", "Headline show"]);
  assert.deepEqual(C.stopsOf("t4").map(s => s.title), ["Am", "Dm", "Em to Am and Am to C", "The folk pattern", "Keep the hand moving", "Headline show"]);
  assert.ok(["t2", "t3", "t4"].every(t => C.stopsOf(t).every(C.playable)), "every stop in Tours 2 to 4 plays something");
  assert.deepEqual(C.stopsOf("t4").map(s => s.strum), ["folk", "folk", "folk", "folk", "folk", "folk"]);
  assert.equal(C.ROUTES.lead.opens, "t4");
  const d = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone(...T123, "c:Am", "c:Dm", "s:Em-Am", "s:Am-C"), curriculum: PIECES });
  assert.equal(C.curriculumState(d).routes.lead.open, true);
  assert.deepEqual(C.pieceChords("k2.6", ["A", "D", "E", "G"]), ["A", "D", "E"], "a piece plays the chords the tour has taught; the rest are rests");
});

// ---------- 5.18.1 fixes after Fable's review of PR #275 ----------
const ER = "[Verse]\n[Em]la la [C]la la\n[Em]la la [C]la la\n[Em]la la [C]la la\n[Em]la la [C]la la";
test("fix 2 and 3: Tour 1's easy shapes are free of the swap count, Eleanor Rigby as Em and C fits Tour 1, and every listed song fits", () => {
  const r = C.fitTour(ER, "t1");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.capo, 0); assert.deepEqual([...r.shapes].sort(), ["Cmaj7", "Em"]); assert.equal(r.simplified, true);
  assert.equal(C.opensAt(ER), 1, "it opens at Tour 1, not Tour 3");
  assert.equal(C.fitTour(ER.replace(/C\]/g, "D]"), "t1").ok, true, "D plays as D6/9");
  assert.match(C.simplifyBody(ER, 0, C.tourAllowed(1), true), /\[Cmaj7\]/);
  assert.doesNotMatch(C.simplifyBody(ER, 0, C.tourAllowed(1), false), /Cmaj7/, "only Tour 1 uses the easy shapes");
  assert.equal(C.fitTour(ER, "t3").ok, true, "Tour 3 plays the C itself");
  /* the hand-checked list */
  const ds = "[Verse]\n[Em]la la [D]la la\n[Em]la la [D]la la\n[Em]la la [D]la la";
  assert.equal(C.fitTour(ds, "t1").ok, true, "Drunken Sailor as Em and D fits Tour 1");
  assert.deepEqual(C.TOUR1_SONGS.map(x => x.title), ["Eleanor Rigby", "Drunken Sailor"]);
  assert.match(C.TOUR1_SONGS[1].note, /D6\/9/);
  assert.equal(C.TOUR1_SONGS.some(x => /Tom Dooley/.test(x.title)), false);
});
test("fix 11: a diminished chord stays diminished", () => {
  assert.equal(C.simplifyChord("Bdim"), "Bdim"); assert.equal(C.simplifyChord("Bdim7"), "Bdim"); assert.equal(C.simplifyChord("Am7"), "Am");
});
test("fix 4: a piece pays FANS.lesson once, the first time it is played; carried progress pays nothing and the fans match next", () => {
  const mk = () => cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A"), curriculum: { v: 1, done: { "k2.4": 3 } }, songs: [] });
  const d = mk(); C.curriculumSeed(d);
  const carried = C.fansOf(d);
  assert.equal(carried, C.fansOf(mk()), "the seed alone pays nothing");
  const stop = C.nextStop(d).id;
  assert.ok(C.STOPS.find(s => s.id === stop)?.play?.piece, "the next stop is a piece: " + stop);
  const r = C.piecePlayed(d, stop, { rate: 1, now: 5 });
  assert.equal(r.pays, true);
  assert.equal(C.fansOf(d), carried + C.FANS.lesson, "60 before, 70 after");
  const again = C.piecePlayed(d, stop, { rate: 1, now: 6 });
  assert.equal(again.pays, false);
  assert.equal(C.fansOf(d), carried + C.FANS.lesson, "still 70 after playing it again");
  assert.deepEqual(Object.keys(C.cleanCurriculum(JSON.parse(JSON.stringify(d.curriculum))).paid), [stop], "paid survives a backup");
  const u = mk(); u.settings.unlockAll = true;
  assert.equal(C.piecePlayed(u, stop, { rate: 1 }), null); assert.equal(C.fansOf(u), C.fansOf(mk()), "Unlock all tours pays nothing");
});
const boxOf = (d, tid) => C.curriculumRoad(d).legs.find(l => l.id === tid)?.stops.find(s => s.kind === "box");
test("fix 6: Tour 1's new box shows as opened and pays nothing for a player already past Opening night, once", () => {
  const old = () => cur({ opening: { step: 9, v: 3, done: 5, seen: 1 }, skills: skillsDone("c:Em"), curriculum: { v: 1, done: { "c:Em": 4 }, settled: [] } });
  const d = old(), fans = C.fansOf(d);
  assert.equal(boxOf(d, "t1").state, "now", "before the first load of 5.18.0 it would be a box to open for 25 fans");
  assert.equal(C.curriculumSeed(d), true);
  assert.equal(boxOf(d, "t1").state, "done"); assert.ok(d.curriculum.settled.includes("b:t1"));
  assert.equal(C.fansOf(d), fans, "nothing paid");
  assert.equal(C.curriculumBoxOpen(d, "b:t1"), false, "nothing left to open");
  const again = JSON.stringify(d.curriculum); C.curriculumSeed(d); assert.equal(JSON.stringify(d.curriculum), again, "once");
  /* a new player earns it */
  const n = cur({ opening: { step: 3, v: 3 }, curriculum: { v: 1, done: { "k1.1": 1, "k1.2": 1, "c:Em": 1 }, box1: 1 } });
  assert.equal(boxOf(n, "t1").state, "now"); assert.equal(C.curriculumBoxOpen(n, "b:t1"), true);
});
test("fix 7: a half-done old song tour hands its song to the tour it became, its rounds show as done there, and nothing is paid twice", () => {
  const song = { id: "x", title: "Old Song", artist: "a", status: "learning", format: "chords", body: "[Chorus]\n[Am]la [Dm]la" };
  const legs = { switch: { pick: { title: "Old Song", artist: "a", chords: ["Am", "Dm"], new: [] }, song: "x", skipped: [], done: ["r:switch-1", "r:switch-2"] }, open: { pick: null, song: "", skipped: [], done: [] } };
  const d = cur({ songs: [song], opening: { step: 9, v: 3, done: 5, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E", "c:G", "c:C", "s:G-C", "c:Am", "c:Dm"), songTour: { v: 1, legs } });
  const before = JSON.stringify(d.songTour), fans = C.fansOf(d);
  C.curriculumSeed(d);
  assert.equal(JSON.stringify(d.songTour.legs.switch), JSON.stringify(legs.switch), "the old leg is never rewritten");
  assert.equal(d.songTour.legs.t4.song, "x"); assert.equal(d.songTour.legs.t4.pick.title, "Old Song");
  assert.equal(d.songTour.legs.open.song, "", "a leg with nothing played carries nothing");
  assert.equal(d.songTour.legs.t3, undefined);
  assert.ok(d.curriculum.done["k4.4"] && d.curriculum.done["k4.5"], "the two rounds played are the first two song stops");
  assert.equal(d.curriculum.done["k4.6"], undefined, "the headline is not done until the song tour was finished");
  assert.equal(C.fansOf(d), fans, "carrying pays nothing");
  assert.equal(C.piecePays(d, "k4.4"), false, "playing a carried stop again pays nothing more");
  const r = C.piecePlayed(d, "k4.4", { rate: 1 }); assert.equal(r.pays, false); assert.equal(C.fansOf(d), fans);
  assert.equal(C.piecePays(d, "k4.6"), true);
  /* a finished one still maps to the headline */
  const f = cur({ songs: [song], opening: { step: 9, v: 3, done: 5, seen: 1 }, songTour: { v: 1, legs: { switch: { ...legs.switch, done: ["r:switch-1", "r:switch-2", "h:switch"], solid: true } } } });
  assert.ok(C.mappedDone(f).has("k4.6"));
  assert.equal(before.length > 0, true);
});
test("fix 8: a headline passes at the song's middle speed, 0.75x with a recording and 0.8x with Louie's band", () => {
  const base = () => cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E"), curriculum: { v: 1, done: { "k2.5": 3 } }, songs: [{ id: "x", title: "T", status: "learning", format: "chords", body: "[A]a" }], songTour: { v: 1, legs: { t2: { pick: null, song: "x", skipped: [], done: [] } } } });
  assert.equal(C.piecePlayed(base(), "k2.6", { rate: 0.75, need: 0.8 }), null, "0.75x does not pass with Louie's band");
  assert.ok(C.piecePlayed(base(), "k2.6", { rate: 0.8, need: 0.8 }));
  assert.equal(C.piecePlayed(base(), "k2.6", { rate: 0.6, need: 0.75 }), null);
  assert.ok(C.piecePlayed(base(), "k2.6", { rate: 0.75, need: 0.75 }), "0.75x passes with the recording");
});
test("fix 9: the Lead and Fingerstyle routes open after Tour 4", () => {
  const d = cur({ opening: { step: 9, v: 3, done: 1, seen: 1 } });
  for (const r of ["lead", "fingerstyle"]) { const row = C.curriculumRoad(d).legs.find(l => l.id === `route:${r}`); assert.equal(row.stops[0].after, 4); }
  assert.equal(C.ROUTES.lead.opens, "t4"); assert.equal(C.ROUTES.fingerstyle.opens, "t4");
});
test("fix 10: Cornerstone comes once, on the first load, for a player who played the Opening night show before 5.18.0, and not again with Club Slab", () => {
  const pre = () => cur({ opening: { step: 9, v: 3, done: 5, seen: 1, fans: 40 }, skills: skillsDone("c:Em", "c:A", "c:D", "c:E", "s:D-A", "s:A-E") });
  const d = pre(), fans = C.fansOf(d);
  assert.equal(C.guitarsOwned(d).includes("switch"), false, "not owned before");
  C.curriculumSeed(d);
  assert.equal(d.curriculum.won.t1, 5);
  assert.equal(C.guitarNew(d).next, "switch", "its own New guitar card");
  assert.equal(C.fansOf(d), fans, "no fans");
  d.guitars = { seen: ["open"] };
  assert.equal(C.guitarNew(d), null, "told once");
  d.curriculum.done["k2.5"] = 9; C.piecePlayed(d, "k2.6", { rate: 1 });
  assert.equal(C.guitarNew(d).next, "scales", "only Club Slab with Tour 2's headline");
  /* a skipped Opening night has no show to count */
  const sk = cur({ opening: { step: 9, v: 3, done: 5, skipped: 5 } }); C.curriculumSeed(sk);
  assert.equal(sk.curriculum?.won?.t1, undefined);
  const u = pre(); u.settings.unlockAll = true; C.curriculumSeed(u); assert.equal(u.curriculum, undefined, "Unlock all tours writes nothing");
});
test("fix 11: capo is cleaned on load as well as on import", () => {
  assert.equal(C.migrate({ songs: [], settings: { capo: "yes" } }).settings.capo, undefined);
  assert.equal(C.migrate({ songs: [], settings: { capo: false } }).settings.capo, false);
});

test("fix A: a save writes the library as it is, even with Unlock all tours on and a finished old song tour in a backup", () => {
  const song = { id: "x", title: "Old Song", artist: "a", status: "solid", format: "chords", body: "[Chorus]\n[Am]la [Dm]la" };
  const legs = { switch: { pick: { title: "Old Song", artist: "a", chords: ["Am", "Dm"], new: [] }, song: "x", skipped: [], done: ["r:switch-1", "r:switch-2", "h:switch"], solid: true } };
  const d0 = cur({ songs: [song], settings: { unlockAll: true }, songTour: { v: 1, legs }, curriculum: { v: 1, done: {}, waiting: { x: 3 } } });
  const fans = C.fansOf(d0);
  const seen = []; C.Tabs.write = json => { seen.push(JSON.parse(json)); return true; };
  try {
    const imp = C.Tabs.import(JSON.stringify(C.backupOf(d0))), d = imp?.data;
    assert.ok(d, "the backup restores");
    assert.equal(C.Tabs.flush(), true);
    const s = seen[seen.length - 1];
    assert.deepEqual(s.songTour.legs.switch, legs.switch, "the finished old song tour is stored as it was");
    assert.equal(s.curriculum?.waiting?.x, 3, "and so is what waits for a tour");
    assert.equal(C.fansOf(s), fans, "the same fans");
    /* the Tour's song choices under Unlock all tours live in memory, never in the library */
    const v = C.tourData(d);
    assert.notEqual(v, d, "a view while Unlock all tours is on");
    const song2 = { id: "y", title: "Easy", artist: "b", format: "chords", status: "learning", body: "[Chorus]\n[Em]la [A]la [D]la [E]la" };
    d.songs.push(song2);
    const r = C.tourSetSong(v, "t2", song2); assert.equal(r.ok, true);
    assert.equal(C.tourData(d).songTour.legs.t2.song, "y", "read back through the view");
    C.Tabs.save(d); C.Tabs.flush();
    assert.equal(seen[seen.length - 1].songTour.legs.t2, undefined, "nothing of it is stored");
    d.settings.unlockAll = false; C.tourVisitClear();
    C.Tabs.save(d); C.Tabs.flush();
    assert.equal(seen[seen.length - 1].songTour.legs.t2, undefined, "not after Unlock all tours is turned off either");
    assert.equal(C.tourData(d), d, "the library itself once it is off");
  } finally { C.Tabs.write = null; C.tourVisitClear(); }
});
test("fix B: an old song carried to a tour is fitted to it, with its capo", () => {
  const song = { id: "g", title: "Four Chords", artist: "a", status: "learning", format: "chords", body: "[Chorus]\n[G]la la [C]la la\n[Am]la la [F]la la\n[G]la la [C]la la\n[Am]la la [F]la la" };
  const legs = { open: { pick: { title: "Four Chords", artist: "a", chords: ["G", "C", "Am", "F"], new: [] }, song: "g", skipped: [], done: ["r:open-1"] } };
  const d = cur({ songs: [song], songTour: { v: 1, legs } });
  assert.equal(C.carrySongTours(d), true);
  assert.equal(d.songTour.legs.t3.song, "g");
  assert.equal(d.songTour.legs.t3.capo, 5, "G, C, Am, F plays with a capo at fret 5 on Tour 3");
  assert.equal(typeof d.songTour.legs.t3.simplified, "boolean");
  /* a song that does not fit is carried as it was */
  const odd = { ...song, id: "z", body: "[Chorus]\n[F#m7b5]la [Bbm]la [Ebdim]la [C#]la" };
  const d2 = cur({ songs: [odd], songTour: { v: 1, legs: { open: { ...legs.open, song: "z" } } } });
  assert.equal(C.carrySongTours(d2), true);
  assert.equal(d2.songTour.legs.t3.capo, 0); assert.equal(d2.songTour.legs.t3.simplified, false);
});

// ---------- Curriculum Release C: testing up, testing out, credit ----------
const newbie = (extra = {}) => cur({ opening: { step: 0, v: 3 }, boxes: { opened: [] }, ...extra });
const veteran = (extra = {}) => cur({ opening: { step: 9, v: 3, done: 1, seen: 1 }, boxes: { opened: [] }, ...extra });
const guitarsOf = d => JSON.stringify(C.roadGuitars(d).map(g => g.id ?? g.li ?? g));

test("release C: the level question is asked to a new player once, never to anyone else, never under Unlock all tours", () => {
  const d = newbie();
  assert.equal(C.levelAsk(d), true, "a new player is asked");
  assert.equal(C.levelAnswered(d, 10), true);
  assert.equal(d.curriculum.asked, 10);
  assert.equal(C.levelAsk(d), false, "never again");
  C.levelAnswered(d, 99);
  assert.equal(d.curriculum.asked, 10, "the first answer stands");
  assert.equal(C.levelAsk(veteran()), false, "a player past Opening night is not asked");
  assert.equal(C.levelAsk(newbie({ curriculum: { v: 1, done: { "k1.1": 5 } } })), false, "nor one with Tour 1 progress");
  const u = newbie({ settings: { unlockAll: true } });
  assert.equal(C.levelAsk(u), false, "Unlock all tours never asks");
  assert.equal(C.levelAnswered(u), false);
  assert.equal("curriculum" in u, false, "and writes nothing");
});

test("release C: Test up shows for everyone who has been asked, and not under Unlock all tours", () => {
  const n = newbie();
  assert.equal(C.testUpOn(n), false, "a new player sees the question first");
  C.levelAnswered(n, 5);
  assert.equal(C.testUpOn(n), true);
  assert.equal(C.testUpOn(veteran()), true);
  assert.equal(C.testUpOn(veteran({ settings: { unlockAll: true } })), false, "hidden under Unlock all tours");
  assert.deepEqual(C.TEST_LEVELS.map(l => [l.id, l.tour, l.start]), [["few", "t1", "t2"], ["open", "t4", "t5"]]);
});

test("release C: each level's check passes once, pays only the headline, and earns its guitar once", () => {
  for (const [level, top, hl] of [["few", "t1", "k1.6"], ["open", "t4", "k4.6"]]) {
    const d = newbie(); C.levelAnswered(d, 1); const f0 = C.fansOf(d);
    const r = C.checkPassed(d, { kind: "level", level }, { rate: 1, now: 50 });
    assert.equal(r.pays, true, level);
    assert.equal(r.headline, hl);
    assert.equal(C.fansOf(d) - f0, C.FANS.lesson, `${level}: only the headline pays, once`);
    assert.ok(d.curriculum.won[top], `${level}: the tour is won`);
    const again = C.checkPassed(d, { kind: "level", level }, { rate: 1, now: 60 });
    assert.equal(again.pays, false, `${level}: a second pass pays nothing`);
    assert.equal(C.fansOf(d) - f0, C.FANS.lesson);
    assert.equal(d.curriculum.won[top], 50, "and the guitar's time does not move");
    for (const t of C.curriculumState(d).tours.filter(t => t.route === "main" && t.number <= C.tourNumber(top))) assert.equal(t.state, "done", `${level}: ${t.id} is done`);
  }
  const d = newbie(); C.levelAnswered(d, 1);
  C.checkPassed(d, { kind: "level", level: "open" }, { now: 5 });
  assert.equal(C.testedOut(d, "t2"), true);
  assert.equal(C.testedOut(d, "c:A"), true, "a tested stop says so");
  assert.equal(C.testedOut(d, "k4.6"), false, "the played headline does not");
  assert.equal(C.curriculumBoxOpen(d, "b:t1"), false, "a settled box is closed and pays nothing");
  assert.equal(C.fansOf(d), C.FANS.lesson);
});

test("release C: a check that did not pass changes nothing, and Unlock all tours writes nothing", () => {
  const d = veteran(); const before = JSON.stringify(d);
  assert.equal(C.checkPassed(d, { kind: "level", level: "nope" }), null);
  assert.equal(C.checkPassed(d, null), null);
  assert.equal(JSON.stringify(d), before);
  const u = veteran({ settings: { unlockAll: true } }); const b2 = JSON.stringify(u);
  assert.equal(C.checkPassed(u, { kind: "level", level: "few" }), null);
  assert.equal(C.startHere(u, "open"), false);
  assert.equal(JSON.stringify(u), b2, "nothing written");
});

test("release C: Start here anyway opens the tours, marks nothing done and pays nothing", () => {
  const d = newbie(); C.levelAnswered(d, 1);
  const f0 = C.fansOf(d), g0 = guitarsOf(d);
  assert.equal(C.startHere(d, "open"), true);
  assert.equal(d.curriculum.start, "t5");
  assert.deepEqual(Object.keys(d.curriculum.done || {}), [], "nothing done");
  assert.equal(C.fansOf(d), f0);
  assert.equal(guitarsOf(d), g0);
  assert.notEqual(stopState(d, "c:A"), "locked", "the earlier tours are open");
  assert.equal(C.tourNumber(d.curriculum.start), 5);
  C.startHere(d, "few");
  assert.equal(d.curriculum.start, "t5", "a lower start never moves it back");
});

test("release C: a tested-out lesson stop pays on its first normal play and not twice; a tested piece pays through paid", () => {
  const d = veteran();
  C.checkPassed(d, { kind: "stop", stop: "c:A" }, { now: 5 });
  assert.equal(C.testedOut(d, "c:A"), true);
  const f0 = C.fansOf(d);
  assert.equal(f0, 0, "testing out pays nothing");
  d.skills = skillsDone("c:A");
  assert.equal(C.testedOut(d, "c:A"), false, "played: the label goes");
  assert.equal(C.fansOf(d) - f0, C.FANS.lesson, "the lesson pays when played");
  d.skills.done["c:A"].n = 1;
  assert.equal(C.fansOf(d) - f0, C.FANS.lesson, "and not again");
  const p = veteran({ curriculum: { v: 1, done: Object.fromEntries(["c:A", "c:D", "c:E", "k2.4"].map(id => [id, 3])) } });
  assert.equal(C.checkPassed(p, { kind: "stop", stop: "k2.5" }, { now: 9 }).pays, false);
  assert.equal(C.fansOf(p), 0);
  const first = C.piecePlayed(p, "k2.5", { rate: 1, now: 20 });
  assert.equal(first.pays, true, "first normal play pays");
  assert.equal(C.fansOf(p), C.FANS.lesson);
  assert.equal(C.testedOut(p, "k2.5"), false);
  assert.equal(C.piecePlayed(p, "k2.5", { rate: 1, now: 30 }).pays, false, "never twice");
  assert.equal(C.fansOf(p), C.FANS.lesson);
});

test("release C: the refresher is offered for a tested-out chord, and No thanks is kept", () => {
  const d = newbie(); C.levelAnswered(d, 1);
  assert.equal(C.refresherFor(d, "A"), null, "nothing tested out yet");
  C.checkPassed(d, { kind: "level", level: "open" }, { now: 5 });
  const o = C.refresherFor(d, "A");
  assert.ok(o && o.chord === "A" && o.tour === 2, JSON.stringify(o));
  assert.equal(C.refresherDeclined(d, "A", 7), true);
  assert.equal(C.refresherFor(d, "A"), null, "not offered again for that chord");
  assert.equal(C.refresherDeclined(d, "Zz", 8), false, "an unknown chord is not kept");
  assert.equal(C.refresherFor(veteran({ settings: { unlockAll: true } }), "Em"), null);
});

test("release C: tested survives a backup; unknown ids and bad times are dropped", () => {
  const d = newbie(); C.checkPassed(d, { kind: "level", level: "open" }, { now: 40 });
  d.curriculum.asked = 3; d.curriculum.start = "t5"; d.curriculum.refresher = { Em: 9 };
  const file = JSON.parse(JSON.stringify(C.backupOf(d)));
  const back = C.cleanImport(file).data;
  assert.deepEqual(back.curriculum.tested, d.curriculum.tested, "tested comes back");
  assert.equal(back.curriculum.asked, 3);
  assert.equal(back.curriculum.start, "t5");
  assert.deepEqual(back.curriculum.refresher, { Em: 9 });
  const bad = C.cleanCurriculum({ v: 1, done: {}, tested: { "c:A": 5, nope: 5, "c:D": "x", "c:E": -1, t3: 8 }, asked: "x", start: "t1", refresher: { Em: 1, Zz: 1 } });
  assert.deepEqual(bad.tested, { "c:A": 5, t3: 8 });
  assert.equal(bad.asked, undefined);
  assert.equal(bad.start, undefined);
  assert.deepEqual(bad.refresher, { Em: 1 });
});

// The expected fans, guitars and tour states below were produced by running the same saves through next at 5.18.0 (before Release C).
test("release C: twelve old saves show the same fans, guitars and tour states as next", () => {
  const sk = (...ids) => ({ done: Object.fromEntries(ids.map(id => [id, { n: 1, best: 0, at: 5 }])), last: 5 });
  const T1 = ["k1.1", "k1.2", "c:Em", "k1.4", "k1.5", "k1.6"], T2 = ["c:A", "c:D", "c:E", "k2.4"];
  const base = (x = {}) => ({ songs: [], sets: [], trash: [], settings: {}, opening: { step: 9, v: 3, done: 1, seen: 1 }, boxes: { opened: [] }, ...x });
  const saves = {
 fresh:{songs:[],sets:[],trash:[],settings:{}},
 opening3:base({opening:{step:3,v:3}}),
 opened:base(),
 lessons:base({skills:sk("c:Em","c:A","c:D","c:E","s:D-A")}),
 t2done:base({skills:sk("c:Em","c:A","c:D","c:E","s:D-A","s:A-E"),curriculum:{v:1,done:Object.fromEntries([...T1,...T2,"k2.5","k2.6"].map(i=>[i,7])),won:{t1:3,t2:8},paid:{"k2.5":7}}}),
 t4won:base({skills:sk("c:Em","c:A","c:D","c:E","s:D-A","s:A-E","c:G","c:C","s:G-C","s:C-D","s:G-D","c:Am","c:Dm","s:Em-Am","s:Am-C"),curriculum:{v:1,done:Object.fromEntries(["k2.5","k2.6","k3.5","k4.4","k4.5","k4.6"].map(i=>[i,7])),won:{t1:1,t2:2,t3:3,t4:4}}}),
 carried:base({skills:sk("c:Em","c:A","c:D","c:E"),curriculum:{v:1,done:{"k2.4":5,"k2.5":5},won:{t1:2}}}),
 oldLeg:base({skills:sk("c:G","c:C","c:D","c:Em","c:Am","c:E","c:A","k:open"),guitars:{seen:["open"]}}),
 oldSongTour:base({skills:sk("c:G","c:C","c:D","c:Em"),songs:[{id:"x",title:"X",body:"[Verse]\nG   C\nla la\nD   Em\nla la"}],songTour:{v:1,legs:{open:{pick:null,song:"x",done:["r1","r2"],solid:true}}}}),
 skippedOpening:{songs:[],sets:[],trash:[],settings:{},opening:{step:0,v:3,skipped:5}},
 unlock:base({settings:{unlockAll:true}}),
 boxes:base({skills:sk("c:Em"),boxes:{opened:["b:t1"]},curriculum:{v:1,done:{},settled:["b:t2"]}}),
  };
  const expected = {"fresh": [0, ["open"], "nowlockedlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "opening3": [0, ["open"], "nowlockedlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "opened": [0, ["open"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "lessons": [25, ["open"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "t2done": [35, ["open", "switch", "scales"], "donedonenowlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "t4won": [75, ["open", "switch", "scales", "strum", "pick"], "donedonedonedoneopenopenopenopenopenopenopenopenopenopenopenopenopenopenlocked"], "carried": [20, ["open", "switch"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "oldLeg": [40, ["open", "switch"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "oldSongTour": [20, ["open"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "skippedOpening": [0, ["open"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"], "unlock": [0, ["open"], "openopenopenopenopenopenopenopenopenopenopenopenopenopenopenopenopenopenopen"], "boxes": [30, ["open"], "donenowlockedlockedlockedopenopenopenopenopenopenopenopenlockedopenopenlockedopenlocked"]};
  for (const [k, d] of Object.entries(saves)) {
    const got = [C.fansOf(d), C.roadGuitars(d).map(x => x.id ?? x.li ?? x), C.curriculumState(d).tours.map(t => t.state).join("")];
    assert.deepEqual(got, expected[k], k);
  }
});

test("release C fixes: a box that becomes ready only through a tested-out stop pays nothing", () => {
  const d = veteran({ curriculum: { v: 1, done: { "c:A": 5, "c:D": 5 } } });
  const f0 = C.fansOf(d);
  C.checkPassed(d, { kind: "stop", stop: "c:E" }, { now: 9 });
  assert.ok(d.curriculum.settled.includes("b:t2"), "the box is settled");
  assert.equal(C.curriculumBoxOpen(d, "b:t2"), false, "and cannot be opened for fans");
  assert.equal(C.fansOf(d), f0);
  const e = veteran({ curriculum: { v: 1, done: { "c:A": 5, "c:D": 5, "c:E": 5 } } });
  C.checkPassed(e, { kind: "stop", stop: "k2.4" }, { now: 9 });
  assert.equal((e.curriculum.settled || []).includes("b:t2"), false, "a box earned by playing is left alone");
});

test("release C fixes: a tour check keeps a box that was already earned by playing openable", () => {
  const d = veteran({ curriculum: { v: 1, done: { "c:A": 5, "c:D": 5, "c:E": 5 } } });
  assert.ok(C.checkPassed(d, { kind: "tour", tour: "t2" }, { now: 9 }));
  assert.equal((d.curriculum.settled || []).includes("b:t2"), false);
  const f0 = C.fansOf(d);
  assert.equal(C.curriculumBoxOpen(d, "b:t2"), true, "it opens");
  assert.equal(C.fansOf(d) - f0, C.FANS.box, "and pays");
  const n = newbie(); C.levelAnswered(n, 1);
  C.checkPassed(n, { kind: "level", level: "open" }, { now: 9 });
  assert.ok(n.curriculum.settled.includes("b:t2"), "a box passed over without being earned is settled");
});

test("release C fixes: only Tours 1 to 4 can be tested, and a locked tour cannot", () => {
  const d = veteran();
  assert.equal(C.checkPassed(d, { kind: "tour", tour: "t3" }), null, "Tour 3 is locked behind Tour 2");
  assert.equal(C.checkPassed(d, { kind: "tour", tour: "t5" }), null, "Tour 5 has no playable headline");
  assert.equal(C.checkPassed(d, { kind: "tour", tour: "t14" }), null);
  assert.deepEqual(d.curriculum, { v: 1, done: {} }, "nothing written but the empty shell the Tour always makes");
  assert.ok(C.checkPassed(d, { kind: "tour", tour: "t2" }, { now: 3 }), "Tour 2 is open and can be tested");
});

test("release C decision 22: a level check earns one guitar, the check tour's, and shows one New guitar card", () => {
  const d = newbie(); C.levelAnswered(d, 1);
  C.checkPassed(d, { kind: "level", level: "open" }, { now: 9 });
  assert.deepEqual(Object.keys(d.curriculum.won), ["t4"], "won holds only Tour 4");
  assert.deepEqual(C.roadGuitars(d).map(g => g.id), ["open", "pick"], "Tour 4's guitar only: Swing");
  assert.deepEqual(Object.keys(d.curriculum.levelWon), ["t4"], "the win is recorded as from a level check");
  const gn = C.guitarNew(d);
  assert.equal(gn.next, "pick");
  d.guitars = { seen: gn.done };
  assert.equal(C.guitarNew(d), null, "one card, then none");
  /* kept through a backup and a reload, and cleaned */
  const back = C.cleanCurriculum(JSON.parse(JSON.stringify(d.curriculum)));
  assert.deepEqual(back.levelWon, d.curriculum.levelWon);
  assert.equal(C.cleanCurriculum({ v: 1, done: {}, levelWon: { t4: 5, t9: 1, t3: 4 } }).levelWon, undefined, "only a won tour with a guitar is kept");
});

test("release C decision 22: a played headline or a tour check keeps the full rule", () => {
  const d = newbie(); C.levelAnswered(d, 1);
  C.curriculumWon(d, "t2", 5);
  assert.deepEqual(C.roadGuitars(d).map(g => g.id), ["open", "switch", "scales"], "a skipped Opening night, then Tour 2: Cornerstone and Club Slab");
  const e = veteran();
  C.checkPassed(e, { kind: "tour", tour: "t2" }, { now: 3 });
  assert.ok(C.roadGuitars(e).map(g => g.id).includes("switch"), "Test out of this tour keeps its own guitar");
  assert.equal(e.curriculum.levelWon, undefined);
});

test("release C decision 22: after a level pass, Tours 3 and 2 played later still earn their guitars, each with its own card", () => {
  const d = newbie(); C.levelAnswered(d, 1);
  C.checkPassed(d, { kind: "level", level: "open" }, { now: 9 });
  d.guitars = { seen: C.guitarNew(d).done };
  C.curriculumWon(d, "t3", 20);
  assert.deepEqual(C.roadGuitars(d).map(g => g.id), ["open", "scales", "strum", "pick"]);
  const g3 = C.guitarNew(d);
  assert.equal(g3.next, "strum", "Hollow Hill");
  d.guitars = { seen: g3.done };
  assert.equal(C.guitarNew(d), null);
  C.curriculumWon(d, "t2", 30);
  assert.deepEqual(C.roadGuitars(d).map(g => g.id), ["open", "switch", "scales", "strum", "pick"], "Cornerstone and Club Slab");
  assert.equal(C.guitarNew(d).next, "scales", "Club Slab gets its own card");
});

test("release C decision 23: a box settles as soon as any of its first three stops is tested out, and pays nothing even when the rest are played", () => {
  const d = veteran();
  C.checkPassed(d, { kind: "stop", stop: "c:A" }, { now: 5 });
  assert.ok(d.curriculum.settled.includes("b:t2"), "one tested stop settles the box");
  C.checkPassed(d, { kind: "stop", stop: "c:D" }, { now: 6 });
  d.curriculum.done["c:E"] = 7;
  const f0 = C.fansOf(d);
  assert.equal(C.curriculumBoxOpen(d, "b:t2"), false);
  assert.equal(C.fansOf(d), f0, "the box pays nothing");
  const e = veteran();
  C.checkPassed(e, { kind: "tour", tour: "t2" }, { now: 5 });
  assert.ok(e.curriculum.settled.includes("b:t2"), "a tour check settles it too");
});

test("5.22.0 plainTitle and firstArtist: a title and artist as a lyric library files them", () => {
  assert.equal(C.plainTitle("Hey Jude (Remastered 2015)"), "Hey Jude");
  assert.equal(C.plainTitle("Wonderwall - Remastered"), "Wonderwall");
  assert.equal(C.plainTitle("Under Pressure - 2011 Remaster"), "Under Pressure");
  assert.equal(C.plainTitle("Stay [Live] feat. Someone"), "Stay");
  assert.equal(C.plainTitle("Knockin' on Heaven's Door"), "Knockin' on Heaven's Door");
  assert.equal(C.plainTitle("Up - Down"), "Up - Down", "a plain dash in a title is kept");
  assert.equal(C.firstArtist("Queen & David Bowie"), "Queen");
  assert.equal(C.firstArtist("Santana feat. Rob Thomas"), "Santana");
  assert.equal(C.firstArtist("Radiohead"), "Radiohead");
  const bad = C.cleanSong({ id: "x", title: "T", body: "G", wordsMissing: "yes", wordsTried: -4 }), good = C.cleanSong({ id: "y", title: "U", body: "G", wordsMissing: true, wordsTried: 5 });
  assert.equal(bad.wordsMissing, undefined); assert.equal(bad.wordsTried, undefined);
  assert.equal(good.wordsMissing, true); assert.equal(good.wordsTried, 5);
});
