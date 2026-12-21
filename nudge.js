// Drag a chord left or right over the words (editor, and optional during playback).
// Pointer events: a mostly vertical move is left to the page scroll; a sideways move lifts the chord.
import { chordModel, lyricTextOf, moveChordTo, Tabs } from "./core.js";

const THRESH = 10;
let drag = null; /* { el, i, n, x0, y0, moved, song, save } */
let playNudge = false; /* session only: off by default, no new stored key */

export const nudgeOn = () => playNudge;
export const setNudgeOn = on => { playNudge = !!on; document.body.classList.toggle("nudge-on", playNudge); };
export const nudgeBusy = () => !!drag?.moved;

const lineOf = (body, i) => chordModel(body).find(l => l.kind === "lyric" && l.i === i);

/* Character index in the lyric under clientX, from the line's text nodes. */
export function posAtX(lineEl, text, clientX) {
  if (!lineEl || !text) return 0;
  const walker = document.createTreeWalker(lineEl, 4 /* SHOW_TEXT */);
  let seen = 0, best = 0, bestD = Infinity;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement?.closest(".c, .ce-ch, .tlb, .de-tr, .de-en, .nudge-caret")) continue;
    const s = n.textContent;
    for (let k = 0; k <= s.length; k++) {
      const r = document.createRange();
      r.setStart(n, Math.min(k, s.length));
      r.setEnd(n, Math.min(k, s.length));
      const box = r.getBoundingClientRect();
      const d = Math.abs((box.left || 0) - clientX);
      if (d < bestD) { bestD = d; best = Math.min(text.length, seen + k); }
    }
    seen += s.length;
  }
  return best;
}

function caretAt(lineEl, text, pos) {
  document.querySelectorAll(".nudge-caret").forEach(c => c.remove());
  if (!lineEl) return;
  const caret = document.createElement("i");
  caret.className = "nudge-caret";
  caret.setAttribute("aria-hidden", "true");
  lineEl.appendChild(caret);
  const walker = document.createTreeWalker(lineEl, 4 /* SHOW_TEXT */);
  let seen = 0;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement?.closest(".c, .ce-ch, .tlb, .nudge-caret")) continue;
    const s = n.textContent, next = seen + s.length;
    if (pos <= next) {
      const r = document.createRange();
      const k = Math.max(0, Math.min(s.length, pos - seen));
      r.setStart(n, k); r.setEnd(n, k);
      const box = r.getBoundingClientRect(), host = lineEl.getBoundingClientRect();
      caret.style.left = (box.left - host.left) + "px";
      caret.style.top = (box.top - host.top) + "px";
      caret.style.height = Math.max(16, box.height || 18) + "px";
      return;
    }
    seen = next;
  }
}

function clearDrag() {
  document.querySelectorAll(".nudge-caret").forEach(c => c.remove());
  document.querySelectorAll(".nudge-lift").forEach(c => c.classList.remove("nudge-lift"));
  document.body.classList.remove("nudging");
  drag = null;
}

function lyricLineEl(from) {
  return from.closest(".ce-line, .pr, .ly, .crow") || from.parentElement;
}

/* Bind drag on chord chips. `opt.song` is the song; `opt.commit(body)` writes the new sheet. */
export function bindChordDrag(root, opt) {
  if (!root) return;
  root._nudgeOpt = opt;
  if (root.dataset.nudgeBound) return;
  root.dataset.nudgeBound = "1";
  root.addEventListener("pointerdown", e => {
    const opt = root._nudgeOpt || {};
    if (e.button && e.button !== 0) return;
    let chip = e.target.closest?.(".ce-ch:not(.ce-pl), .sheet .c[data-ch], .sheet .tls");
    if (!chip || !root.contains(chip)) return;
    const editing = document.body.classList.contains("cedit");
    const bar = chip.classList.contains("tls") ? chip : null;
    if (bar) {
      if (!playNudge) return;
      const line = bar.closest(".pr, .crow");
      const k = [...bar.parentElement.children].indexOf(bar);
      chip = line?.querySelectorAll(".c[data-ch]")[k] || null;
      if (!chip) return;
    } else if (!editing && chip.matches(".c[data-ch]") && !playNudge) return;
    const song = opt.song?.() || opt.song;
    if (!song?.body) return;
    const lineEl = lyricLineEl(chip);
    const i = +(chip.dataset.i ?? chip.dataset.line ?? lineEl?.dataset.line ?? lineEl?.dataset.i);
    let n = +(chip.dataset.n ?? "");
    const model = lineOf(song.body, i);
    if (!model) return;
    if (!Number.isFinite(n) || n < 0) {
      const name = chip.dataset.ch || chip.dataset.chord;
      const sorted = [...model.chords].sort((a, b) => a.pos - b.pos);
      const same = [...(lineEl?.querySelectorAll(".c[data-ch], .ce-ch:not(.ce-pl)") || [])];
      n = same.indexOf(chip);
      if (n < 0) n = sorted.findIndex(c => c.chord === name);
    }
    if (n < 0) return;
    drag = { el: bar || chip, i, n, x0: e.clientX, y0: e.clientY, moved: false, song, save: opt.commit, lineEl, text: model.text, pid: e.pointerId };
    e.stopPropagation();
  });
  root.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > THRESH) { clearDrag(); return; } /* vertical: let the page scroll */
      if (Math.abs(dx) < THRESH) return;
      drag.moved = true;
      drag.el.classList.add("nudge-lift");
      document.body.classList.add("nudging");
      try { drag.el.setPointerCapture?.(e.pointerId); } catch { /* capture is optional */ }
    }
    e.preventDefault();
    const pos = posAtX(drag.lineEl, drag.text, e.clientX);
    drag.pos = pos;
    caretAt(drag.lineEl, drag.text, pos);
    drag.el.style.transform = `translate(${dx}px, 0)`;
  });
  const end = e => {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.pid)) return;
    const d = drag;
    const moved = d.moved, pos = d.pos;
    d.el.style.transform = "";
    clearDrag();
    if (!moved || pos == null) return;
    const before = d.song.body;
    const next = moveChordTo(before, d.i, d.n, pos);
    if (next === before) return;
    if (lyricTextOf(next, d.i).replace(/\s+/g, " ").trim() !== lyricTextOf(before, d.i).replace(/\s+/g, " ").trim()) return;
    d.save?.(next, before);
  };
  root.addEventListener("pointerup", end);
  root.addEventListener("pointercancel", end);
}

/* 5.22.3: a moved chord keeps the song's loop (it counts lines, and a move never adds or removes one);
   Undo writes the old sheet back the same way, so the loop is still there after Undo too. */
export function saveSongBody(song, body, data) {
  const lines = t => String(t || "").split("\n").length;
  if (lines(body) !== lines(song.body)) delete song.loop;
  song.body = body;
  if (song.spots || song.ai === "chart") song.spots = "mine";
  Tabs.save(data);
}
