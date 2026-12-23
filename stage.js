// The stage (4.51.0): the show drawn on the song page itself, not on a copy of it. The line you're on sits on
// a band in the section's colour, edge to edge; lines ahead stay readable and lines behind fade. The chord
// you're on is the one you are asked to play. A chord played again in a row shows once. (4.91.0: nothing is
// marked green or missed; songs don't listen.)
// Behind the words, a quiet stage light in the section's colour that fades out above the band.
// The Gig (gig.js) adds the run, the crowd and Pause on top. A song played plain (practicing, a
// tab, Play together) gets the same stage with nothing on top (4.52.0): stagePlay and stageStop, from app.js.
import { gelOf } from "./core.js";
import { louie } from "./louie.js";
import { diag, READ_AT, musicClock, usesMusic, chordTimes, isLine } from "./app.js";
import { tlTick, tlStop, tlChordEl } from "./timeline.js"; /* timeline: the 5.11.0 try-out */

const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* the sections of the song, top to bottom, with where each starts on the page */
export function sections() {
  const out = [];
  for (const b of diag.blocks || []) {
    if (b.el.classList.contains("sec")) out.push({ name: b.el.textContent.trim(), gel: gelOf(b.el.textContent), y: b.y, el: b.el });
    else if (!out.length && isLine(b.el)) out.push({ name: "", gel: "verse", y: b.y, el: b.el });
  }
  const end = Math.max(1, ...(diag.blocks || []).map(b => b.y));
  return out.map((s, i) => ({ ...s, to: out[i + 1]?.y ?? end })).map(s => ({ ...s, share: Math.max(0.02, (s.to - s.y) / end) }));
}

/* When each chord comes, as a place on the page. Chords on one line share its height, so each is moved
   down by how far along the line it sits: the line's chords are spread over the time the line takes. */
let along = { seq: null, y: [] };
function chordYs() {
  const seq = diag.seq || [], sheet = $("sheet");
  if (along.seq === seq || !sheet) return along.y;
  const box = sheet.getBoundingClientRect(), w = Math.max(1, box.width);
  const ys = [...new Set(seq.map(c => c.y))].sort((a, b) => a - b);
  const lastY = Math.max(0, ...(diag.blocks || []).map(b => b.y));
  along = { seq, y: seq.map(c => {
    const nx = ys.find(y => y > c.y + 2) ?? Math.max(c.y + 40, lastY);
    const x = Math.max(0, Math.min(0.95, (tlChordEl(c.el).getBoundingClientRect().left - box.left) / w));
    return c.y + x * (nx - c.y);
  }) };
  return along.y;
}

/* 4.79.0: where chord `i` of the song sits on the page, from the top of the viewport (null before layout) */
export function chordTop(i) {
  const sheet = $("sheet"), y = chordYs()?.[i];
  return sheet && y != null ? sheet.getBoundingClientRect().top + y : null;
}

let chordSpan = { seq: null, from: -1, y0: 0 };

/* where the song is: the current line, the current chord, the section, and how far along */
export function where(song) {
  const sheet = $("sheet");
  if (!sheet || !diag.blocks?.length) return null;
  const top = sheet.getBoundingClientRect().top, line = innerHeight * READ_AT;
  let b = 0;
  for (let i = 0; i < diag.blocks.length; i++) if (top + diag.blocks[i].y <= line) b = i;
  while (b < diag.blocks.length - 1 && !isLine(diag.blocks[b].el)) b++;
  let sec = null;
  let idx = -1, next = -1, from = -1, chordT = 0;
  const seq = diag.seq || [];
  if (seq.length) {
    const clock = usesMusic(song) ? musicClock(song) : null;
    let ct = clock !== null ? chordTimes(song) : null;
    idx = 0;
    /* where the page says you are: the chord the reading line has reached */
    const ys = chordYs(); let byPage = 0;
    for (let i = 0; i < seq.length; i++) if (top + ys[i] <= line) byPage = i;
    if (ct) { for (let i = 0; i < ct.length; i++) if (ct[i] != null && ct[i] <= clock) idx = i; }
    else idx = byPage;
    /* 5.22.5: with a recording the page follows the lyric times and your own sync points, while the chord clock
       follows the lyric times alone, and lines the lyrics didn't match are guessed. When the two land on
       different lines, the page wins: the lit chord is on the line at the reading line, never a line above it
       up under the top of the screen or a line below it. On the same line, the recording's timing stays. */
    const rowOf = i => seq[i]?.el?.closest(".pr, .crow, .ly");
    if (ct && rowOf(idx) !== rowOf(byPage)) { idx = byPage; ct = null; }
    for (let i = idx + 1; i < seq.length; i++) if (seq[i].name !== seq[idx].name) { next = i; break; }
    /* a chord played again in a row shows once, so the one you're on starts where its run began */
    from = idx; while (from > 0 && seq[from - 1].name === seq[from].name) from--;
    /* Keep the lit line with the chord you're on, so its bar stays above those words. */
    const row = seq[from]?.el?.closest(".pr, .crow, .ly");
    const bi = row ? diag.blocks.findIndex(x => x.el === row) : -1;
    if (bi >= 0) b = bi;
    const endI = next >= 0 ? next : seq.length;
    if (ct && clock != null) {
      const t0 = ct[from], t1 = endI < ct.length ? ct[endI] : (song.duration || (t0 != null ? t0 + 4 : null));
      if (t0 != null && t1 != null && t1 > t0) chordT = Math.max(0, Math.min(1, (clock - t0) / (t1 - t0)));
    } else {
      const ys = chordYs(), yNow = line - top;
      /* The first chord is already current when Play starts, before the reading line reaches it, so the sweep
         starts from wherever the song is when that chord comes on, then runs to the next chord. */
      if (chordSpan.seq !== seq || chordSpan.from !== from) chordSpan = { seq, from, y0: Math.min(ys[from] ?? yNow, yNow) };
      const y1 = endI < ys.length ? ys[endI] : (ys[ys.length - 1] ?? chordSpan.y0) + 48;
      if (y1 > chordSpan.y0) chordT = Math.max(0, Math.min(1, (yNow - chordSpan.y0) / (y1 - chordSpan.y0)));
    }
  }
  for (let i = b; i >= 0; i--) if (diag.blocks[i].el.classList.contains("sec")) { sec = diag.blocks[i].el.textContent.trim(); break; }
  const end = Math.max(1, diag.blocks[diag.blocks.length - 1].y);
  return { b, sec, idx, next, from, chordT, progress: Math.max(0, Math.min(1, (line - top) / end)) };
}

/* ---- drawing on the sheet ---- */
const st = { b: -2, on: -1, seq: null };
const MARKS = ["st-past", "st-now", "st-next", "st-rep", "st-on"];

export function stageStart() {
  stageClear();
  document.body.classList.add("staged");
  const bg = document.createElement("div");
  bg.className = "st-bg"; bg.id = "st-bg"; bg.setAttribute("aria-hidden", "true");
  bg.innerHTML = '<i class="st-lamp"></i><i class="st-beam"></i>';
  document.body.prepend(bg);
}
export function stageClear() {
  const sheet = $("sheet");
  sheet?.querySelectorAll(MARKS.map(m => "." + m).join(",")).forEach(e => e.classList.remove(...MARKS));
  $("st-bg")?.remove();
  $("st-open")?.remove();
  document.body.classList.remove("staged");
  delete document.body.dataset.gel;
  Object.assign(st, { b: -2, on: -1, seq: null });
  tlStop(); /* timeline */
}
/* the section's colour, for the band, the chords and the light */
export function stageGel(gel) { if (document.body.dataset.gel !== gel) document.body.dataset.gel = gel; }

/* the band and the lines around it */
export function stagePaint(w) {
  const sheet = $("sheet");
  if (!sheet || !w) return;
  if (st.seq !== diag.seq) { /* a new layout (a redraw, a new key): mark the repeats and the chords again */
    st.seq = diag.seq; st.b = -2; st.on = -1;
    const seq = diag.seq || [];
    seq.forEach((c, i) => c.el.classList.toggle("st-rep", i > 0 && seq[i - 1].name === c.name));
  }
  /* the chord you're on: not drawn, but marked, for tests */
  if (w.from !== st.on) { const seq = diag.seq || []; seq[st.on]?.el.classList.remove("st-on"); st.on = w.from; seq[w.from]?.el.classList.add("st-on"); }
  if (w.b !== st.b) {
    st.b = w.b;
    let next = -1;
    for (let i = w.b + 1; i < diag.blocks.length; i++) if (isLine(diag.blocks[i].el)) { next = i; break; }
    diag.blocks.forEach((x, i) => {
      x.el.classList.toggle("st-past", i < w.b);
      x.el.classList.toggle("st-now", i === w.b);
      x.el.classList.toggle("st-next", i === next);
    });
  }
}

/* One frame of the stage: the section's colour and the band on the line you're on */
export function stageTick(song, w) {
  openFade();
  if (!w) return;
  stageGel(gelOf(w.sec || "verse"));
  stagePaint(w);
  tlTick(w, diag.seq); /* timeline */
}
/* Unscored play on the stage (4.52.0): no score, no crowd, nothing on top; the folded Play is the pause */
let plain = 0;
export function stagePlay(song) {
  stageStop();
  stageStart();
  document.body.classList.add("staged-plain");
  const loop = () => {
    plain = requestAnimationFrame(loop);
    stageTick(song, where(song));
  };
  plain = requestAnimationFrame(loop);
}
export function stageStop() {
  if (!plain && !document.body.classList.contains("staged-plain")) return;
  cancelAnimationFrame(plain); plain = 0;
  document.body.classList.remove("staged-plain");
  stageClear();
}

/* Louie's count-in (4.56.0): at the start of a song the lines above the reading line are empty (nothing has been
   played yet). That space holds Louie and the count, a big number stepping 1 to 4 with him bouncing on each beat
   and throwing horns up on the last, and one small line under it: the chord you start on and the strum. It goes
   as soon as the first line comes up to it. Only drawn when there is a count-in. */
const LOU = (n, beats, size) => louie("happy", { size, ...(n === beats ? { pose: "hornsUp" } : {}) });
export function stageOpen(song, beats = 0) {
  $("st-open")?.remove();
  if (!beats) return;
  const seq = diag.seq || [], first = seq[0]?.name;
  const top0 = $("sheet")?.firstElementChild; /* the sheet's first row, even a note: the card sits above all of it */
  const low = top0 ? top0.getBoundingClientRect().top - 14 : innerHeight * READ_AT - 40;
  const crowd = document.querySelector("#gig .gg-status"), top = crowd ? crowd.getBoundingClientRect().bottom + 10 : 76;
  const room = low - top;
  if (room < 96) return; /* started further down: no room, and nothing to say */
  const tight = room < 200, size = tight ? 64 : 96;
  const strum = (String(song.body || "").match(/strum:\s*([dux\- ]+)/i) || [])[1]?.trim().toUpperCase();
  const small = [first && `First chord: ${first}`, strum && `Strum: ${strum}`].filter(Boolean).join(" · ");
  const el = document.createElement("div");
  el.id = "st-open"; el.className = "st-open" + (tight ? " tight" : "");
  el.setAttribute("role", "img"); el.setAttribute("aria-label", `Count in, ${beats} beats`);
  el.style.top = top + "px"; el.style.height = room + "px";
  el.dataset.beats = String(beats); el.dataset.size = String(size);
  el.innerHTML = `<div class="so-in" aria-hidden="true"><div class="so-row"><span class="so-lou"></span><b class="so-n"></b></div>${small ? `<p class="so-s">${esc(small)}</p>` : ""}</div>`;
  document.body.appendChild(el);
  el.querySelector(".so-lou").innerHTML = LOU(0, beats, size);
  el.dataset.y0 = String(scrollY);
}
/* the count-in's beat n (1 to beats): the number pops, Louie jumps (horns up and a headbang on the last), the crowd bobs */
export function stageBeat(n) {
  const el = $("st-open");
  if (!el) return;
  const beats = +el.dataset.beats, num = el.querySelector(".so-n"), lou = el.querySelector(".so-lou");
  num.textContent = String(n);
  lou.innerHTML = LOU(n, beats, +el.dataset.size);
  /* 4.68.0: Louie jumps on every beat, and on the last throws the horns and bangs his head */
  for (const x of [num, lou]) { x.classList.remove("beat", "bang"); void x.offsetWidth; x.classList.add("beat"); }
  lou.classList.toggle("bang", n === beats);
  document.querySelector("#gig .gg-fans")?.classList.remove("bob"); void lou.offsetWidth; document.querySelector("#gig .gg-fans")?.classList.add("bob");
}
/* the card goes once the first line starts coming up into it */
function openFade() {
  const el = $("st-open");
  if (!el || el.classList.contains("go") || scrollY <= +el.dataset.y0 + 24) return;
  el.classList.add("go"); setTimeout(() => el.remove(), 400);
}

/* The album cover behind the song (4.59.0 the show, 4.61.0 the whole song screen, Graham, 2026-10-24): the
   recording's cover, blown up and blurred, under a dark layer so white words always read. The screen then looks dark in every palette. One still layer, drawn
   once, so it costs nothing while the words move. No cover, no change. */
export function coverOn(song) {
  const art = song.listen?.art;
  if (!/^https:\/\/[^\s"'()\\]+$/.test(art || "")) return coverOff();
  if (document.getElementById("gg-cover")?.dataset.art === art) return; /* already behind this song */
  coverOff();
  const el = document.createElement("div");
  el.className = "gg-cover"; el.id = "gg-cover"; el.dataset.art = art; el.setAttribute("aria-hidden", "true");
  el.style.backgroundImage = `url("${art}")`;
  document.body.prepend(el);
  /* the dark look waits for the picture, so white words never sit on a light palette */
  const img = new Image();
  img.onload = () => { if (document.getElementById("gg-cover") === el) { el.classList.add("in"); document.body.classList.add("covered"); } };
  img.src = art;
}
export function coverOff() {
  document.getElementById("gg-cover")?.remove();
  document.body.classList.remove("covered");
}
