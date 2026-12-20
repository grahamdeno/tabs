// Phone layout fixes: chord bars do not start iOS text selection, the editor
// keeps Edit/Preview quiet and Done as the one teal action, and Songbook search
// hides the song-count chips and the tab bar.
import test from "node:test";
import assert from "node:assert/strict";
import { phone, LIB, useBrowser, skip, settled, tool } from "./harness.mjs";

useBrowser();

const songs141 = Array.from({ length: 141 }, (_, i) => ({
  id: "s" + i, title: "Song " + i, artist: "Sample", key: "G", format: "chords", duration: 30,
  body: "[Verse]\nG              C\nA very long lyric line that used to shrink the editor type"
}));

for (const theme of ["dark", "light", "headliner"]) {
  for (const size of [{ width: 402, height: 874 }, { width: 393, height: 852 }]) {
    test(`chord bars refuse text selection (${theme}, ${size.width}x${size.height})`, { skip: skip() }, async t => {
      const page = await phone(t, {
        ...LIB,
        songs: [{ id: "n", title: "Harbor Lights", artist: "Sample song", key: "G", format: "chords", duration: 90, body: "[Verse]\nG              D\nSaw the harbor lights come on at six" }],
        settings: { ...LIB.settings, theme, nudge: true, plainChords: false }
      }, { ...size, colorScheme: theme === "light" ? "light" : "dark" });
      await page.evaluate(() => { location.hash = "#/song/n"; });
      await page.waitForSelector(".sheet .tls");
      await settled(page);
      const bars = await page.evaluate(() => {
        const read = sel => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const s = getComputedStyle(el);
          return { user: s.userSelect || s.webkitUserSelect, callout: s.webkitTouchCallout || "" };
        };
        return { tls: read(".sheet .tls"), ch: read(".sheet .c[data-ch]"), card: read(".scard") };
      });
      for (const [name, got] of Object.entries(bars)) {
        if (!got) continue;
        assert.equal(got.user, "none", `${name} user-select is none`);
        if (got.callout) assert.equal(got.callout, "none", `${name} touch-callout is none`);
      }
    });

    test(`editor Edit and Preview stay quiet, lyrics stay readable (${theme}, ${size.width}x${size.height})`, { skip: skip() }, async t => {
      const page = await phone(t, {
        ...LIB, songs: [songs141[0]],
        settings: { ...LIB.settings, theme }
      }, { ...size, colorScheme: theme === "light" ? "light" : "dark" });
      await page.evaluate(() => { location.hash = "#/song/s0"; });
      await page.waitForSelector("#play");
      await tool(page, "edit");
      await page.waitForSelector(".ce-ch");
      await settled(page);
      const got = await page.evaluate(() => {
        const lyric = document.querySelector(".ce-w .ce-t");
        const chip = document.querySelector(".ce-ch:not(.ce-pl)");
        const plus = document.querySelector(".ce-ly > .ce-pl");
        const last = [...document.querySelectorAll(".ce-ly > .ce-ch:not(.ce-pl)")].at(-1);
        const done = document.getElementById("ce-done");
        const preview = document.querySelector("#ed-seg [data-v='sheet']");
        const edit = document.querySelector("#ed-seg [data-v='text']");
        const add = document.querySelector(".ce-add");
        const bar = document.querySelector(".cebar");
        const pr = plus.getBoundingClientRect(), lr = last.getBoundingClientRect();
        return {
          previewOn: preview.classList.contains("on"),
          editOn: edit.classList.contains("on"),
          lyric: parseFloat(getComputedStyle(lyric).fontSize),
          chipFont: parseFloat(getComputedStyle(chip).fontSize),
          chipH: chip.getBoundingClientRect().height,
          chipW: chip.getBoundingClientRect().width,
          plusAfter: pr.left >= lr.right - 1,
          plusGap: pr.left - lr.right,
          doneBg: getComputedStyle(done).backgroundColor,
          pill: getComputedStyle(document.getElementById("ed-seg"), "::before").backgroundColor,
          addH: add.getBoundingClientRect().height,
          addFont: parseFloat(getComputedStyle(add).fontSize),
          barBg: getComputedStyle(bar).backgroundImage + getComputedStyle(bar).backgroundColor,
          pad: parseFloat(getComputedStyle(document.getElementById("sheet")).paddingBottom),
          tools: document.getElementById("ed-toolrow")?.innerHTML || ""
        };
      });
      assert.equal(got.previewOn, true, "Preview is the sheet view");
      assert.equal(got.editOn, false);
      assert.ok(got.lyric >= 18, `editor lyrics are ${got.lyric}px`);
      assert.ok(got.chipFont >= 15, `chord chip label is ${got.chipFont}px`);
      assert.ok(got.chipH >= 43 && got.chipW >= 43, "chips stay thumb sized");
      assert.ok(got.plusAfter, "the + sits after the last chord");
      assert.ok(got.plusGap < 80, `the + is not stranded at the far right (gap ${got.plusGap})`);
      assert.notEqual(got.pill, got.doneBg, "the active Edit/Preview pill is not the same teal as Done");
      assert.ok(got.addH <= 46, `+ Line is toned down (${got.addH}px)`);
      assert.ok(got.addFont <= 15, `+ Line type is quieter (${got.addFont}px)`);
      assert.match(got.barBg, /gradient|rgb/, "the editor dock has a backdrop");
      assert.ok(got.pad >= 160, `the sheet clears the dock (${got.pad}px)`);
      assert.equal(got.tools, "", "Clean up and Scan stay off the sheet view");

      await page.click("#ed-seg [data-v='text']");
      await page.waitForSelector("#ed-body");
      assert.equal(await page.evaluate(() => document.querySelector("#ed-seg [data-v='text']").classList.contains("on")), true);
      await page.click("#ed-seg [data-v='sheet']");
      await page.waitForSelector(".ce-ch");
      assert.equal(await page.evaluate(() => document.getElementById("ed-toolrow")?.innerHTML || ""), "", "returning to Preview clears Clean up and Scan");
    });

    test(`Songbook search hides the song count and the tab bar (${theme}, ${size.width}x${size.height})`, { skip: skip() }, async t => {
      const page = await phone(t, {
        ...LIB, songs: songs141,
        settings: { ...LIB.settings, theme, appleMusic: false }
      }, { ...size, colorScheme: theme === "light" ? "light" : "dark" });
      await page.evaluate(() => { location.hash = "#/library"; });
      await page.waitForSelector("#q");
      await settled(page);
      await page.click("#q");
      await page.waitForFunction(() => document.body.classList.contains("searching"));
      await page.waitForSelector("#qcancel");
      const got = await page.evaluate(() => {
        const cancel = document.getElementById("qcancel").getBoundingClientRect();
        const chips = document.getElementById("chips");
        const tabs = document.getElementById("tabs");
        const count = document.querySelector(".lib-count");
        const peek = [...document.querySelectorAll("#chips, .lib-count, #lib-n")].filter(el => {
          const s = getComputedStyle(el), r = el.getBoundingClientRect();
          if (s.display === "none" || s.visibility === "hidden" || r.width < 1) return false;
          return !(r.right < cancel.left - 4 || r.left > cancel.right + 4 || r.bottom < cancel.top - 8 || r.top > cancel.bottom + 8);
        }).map(el => el.id || el.className);
        return {
          chips: chips ? getComputedStyle(chips).display : "none",
          tabs: getComputedStyle(tabs).display,
          count: count ? getComputedStyle(count).display : "none",
          peek,
          cancelText: document.getElementById("qcancel").textContent.trim(),
          overflow: document.documentElement.scrollWidth > innerWidth + 1
        };
      });
      assert.equal(got.chips, "none", "filter chips with the song count stay hidden while searching");
      assert.equal(got.tabs, "none", "the tab bar hides while search is open");
      assert.equal(got.count, "none");
      assert.deepEqual(got.peek, [], "no song-count text sits on Cancel");
      assert.equal(got.cancelText, "Cancel");
      assert.equal(got.overflow, false);
    });
  }
}
