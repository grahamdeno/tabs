# Tabs data

Everything lives on the phone. Backups are the same data as one JSON file.

## Where it is stored

| Store | Key | Holds |
|---|---|---|
| IndexedDB `tabs-library` | store `copy`, key `lib` | **The library** (songs, sets, Recently deleted, settings) as `{ json, at }` |
| localStorage | `tabs-v1` | A copy of the library, written with each save, plus `_savedAt`. Skipped if it no longer fits (about 5 MB) |
| localStorage | `tabs.apikey.v1` | Your Anthropic API key. Never in backups or share links |
| localStorage | `tabs.errors.v1` | The last 20 problems (message, screen, version, time) for Settings > Copy diagnostics. Never sent anywhere, not in backups |
| IndexedDB `tabs-covers` | store `covers`, key = set id | Set cover photos as `data:image/...` URLs |
| IndexedDB `tabs-sketch` | store `clips`, key = song id | The Sing it recording: one audio clip per sung line, or from 4.74.0 `{ blob, from, to }`: the whole take with where that line starts and ends in it (seconds). Not in backups; removed once the song is deleted for good |
| IndexedDB `tabs-booth` | store `takes`, key `id` | Listening booth takes (4.90.0): `{ id, at, chords, player, guitar, body, amp, list, voicing?, place, strum, note, rate, seconds, version, heard, wav }` (`strum`: "pick" or "thumb", 4.93.0; `body` "acoustic" or "electric", `amp` "unplugged" or "clean amp", `list` "main" or "more", `voicing` `{ at, frets, fingers }` for a chord up the neck, 4.94.0), `wav` a 16-bit mono WAV blob at 22,050 Hz. Not in backups; deleted once sent |
| localStorage | `tabs.boothkey.v1` | The booth's GitHub key (this repo only). On this phone only, like the AI key: never in a backup, share link or take |
| localStorage | `tabs.boothserver.v1` | The booth server `{ url, code }` (4.95.0), from Sending setup or an invite link. On this phone only; never in a backup |
| localStorage | `tabs.booth.v1` | The booth's remembered `{ player, guitars, guitar, list, done, setup, place, strum, mode }` (4.94.0): `guitars` is `[{ name, body, amp }]`, `guitar` the one in hand, `list` "main" or "more", `done` maps a guitar's name to the guided steps kept or skipped (ids from `BOOTH_PLAN` and `BOOTH_MORE`), `setup` the guitar and setup last confirmed ("Name|stand:pick"), `mode` "guided" or "free". Before 4.94.0 `guitar` was one name and `done` one list; `boothState` moves that onto the guitar |
| Cache Storage | `tabs-vX.Y.Z`, `tabs-art` | The offline app, and album art from Apple |

Saves are batched (150 ms) and written at once when the app goes to the background. At start the newer readable of the two is used (`pickLibrary` in `core.js`); a copy without `_savedAt` (from an older Tabs, which kept the library in localStorage) counts as newest, so it moves into the database once. Without IndexedDB, localStorage alone is used. Tabs also asks the browser to keep its storage permanently (`navigator.storage.persist()`); Settings shows whether it did and whether the safety copy is on.

## Library

```js
{
  songs: [Song],
  sets: [Set],
  trash: [{ type: "song" | "set", item: Song | Set, deletedAt: ISO date, ... }], // kept 30 days
  settings: Settings
}
```

### Song

| Field | Type | Notes |
|---|---|---|
| `id` | string | Required, unique |
| `title`, `artist` | string | `"Untitled"` when missing |
| `body` | string | Required. The chord sheet or tab as plain text |
| `format` | `"chords"` or `"tab"` | Worked out from `body` when missing |
| `key` | string | `""` means detect from the chords |
| `transpose` | integer -5 to 6 | Semitones |
| `size` | number 0.5 to 1.6 | Text size. New songs start at 0.5 (5.2.0; before that 1, and the floor was 0.6 in storage, 0.7 on the buttons). Once, on the first start of 5.2.0, a song stored at exactly 1 moved to 0.5; any other size stayed. The flag is `tabs.size50.v1` in localStorage, so a size you set later is never moved. An imported backup without the `sizes: 2` marker gets the same move (see Backup file). |
| `duration` | seconds | Song length speed style. Set from the recording when linked to Apple Music, unless you chose your own |
| `recLength` | seconds | The recording's length, kept when Get the song adds it, so the metronome can slow with the speed dial (2.41.0) |
| `groove` | object | What the drums do for this song: `beat` (`"rock"`, `"half"`, `"ballad"` or `"four"`) and `swing` (`"straight"`, `"light"` or `"full"`), each optional (a missing part comes from Settings), and `src`: `"ai"` for what was found, `"you"` once it was changed in Edit. `{ src: "you" }` alone means keep the defaults and don't look it up again. Looked up once, in the background, the first time the song plays with the metronome on, and when Get the song or Play next adds it (2.46.0). A `bass` or `riff` from before 4.42.0 is dropped when it loads |
| `waitForMe` | boolean | Retired in 4.91.0 (Wait for me went with the listening). Still read from old saves; nothing uses it |
| `followTempo` | boolean | Retired in 4.91.0 (Follow my tempo went with the listening). Still read from old saves; nothing uses it |
| `capoOff` | boolean | The chart's own capo is taken off: chords show in the key the song sounds in (2.41.0) |
| `durationSet` | boolean | You moved the length slider; the recording's length is then offered, not applied |
| `speed` | number | 1x speed style |
| `bpm` | integer 30 to 260 | Tempo, for the count-in and metronome. Typed, or tapped in Edit |
| `tuning` | key of `TUNINGS` | Missing means standard |
| `favorite` | boolean | |
| `created` | ISO date | |
| `art` | string | Album art for set covers, found on Apple Music when the title and artist clearly match (https only). A Listen link's own art comes first |
| `backing` | `"band"` | Only set when Play should start the drums instead of the linked Apple Music recording; absent means the recording (when one is linked and Apple Music is on) |
| `recRate` | number | The linked recording's speed for this song, 0.5 to 1; absent means full speed |
| `timed` | `{ h, id?, at?: [[line, seconds], ...], w?: { line: [seconds, ...] }, none? }` | Line times from LRCLIB's synced lyrics for the linked recording: `line` is the sheet line's index, `w` the word times of lines whose lyrics carry them (3.22.0), `h` a fingerprint of the words (looked up again after an edit), `none` when no timing was found. No lyric text is kept |
| `syncs` | `[[where, seconds], ...]` | Marks tying a place on the sheet (0 to 1 down it) to a time in the linked recording, saved when you nudge the page while it plays; up to 12, rising together |
| `yt` | `{ id, title?, channel?, secs?, start? }` (4.96.0) | The song's YouTube video: `id` is the 11-character video id; `secs` is its length; `start` (seconds, 0 to 60, half-second steps) is how late the song starts in the video, from Starts late by |
| `listen` | `{ url, service, title?, artist?, art?, length?, genre?, year?, composer?, tint?, det? }` | `url` and `art` are https only; `length` is the recording's, in seconds; `genre`, `year`, `composer` and `tint` (the album's color, six hex digits) come from Apple Music when it is on, and `det` marks that they were asked for; `feel` = `{ bpm?, swing?, key?, sure?, keySure? }` is measured from the recording's preview (3.18.0) |
| `loop` | `{ a, b, build, name? }` | Practice a section, line numbers; `name` is the section's name for the neck's Learning list (3.21.0) |
| `drums` | `{ intro?, verse?, prechorus?, chorus?, bridge?, solo?, outro?, fill?, level?, src }` | Drums that fit the song (3.23.0): written once by the AI. Each part is one bar of 4/4, `{ kick, snare, hat }`, 16 characters each (`.` rest, `x` hit, `X` accent, `o` ghost note, `O` open hi-hat). `level` is -1 simpler or 1 busier, missing for as written. `src` is `"ai"` |
| `practice` | `{ on?, rate? }` | Practice mode (3.21.0): `on` only when it differs from the default (on for a Learning song), `rate` the practice speed 0.5 to 1. An older `recRate` becomes `rate` |
| `easier` | object | Make it easier result: `{ on, capo, subs, note, before, after }` |
| `de` | `{ v: 1, lang?, src, at, partial?, lines: [{ de, tr?, s: [{ w, n, l, de, tr?, g, lemma, en, pl, built, note }] }] }` | Language practice: the song's sung lines translated once (the field kept its name when Spanish and Russian came in 4.36.0). `lang` is `"de"`, `"es"` or `"ru"` (missing means German); `g` is der/die/das, el/la or m/f/n; `tr` is the sound of Russian in Latin letters. Never backed up or shared |
| `deLevel` | 0 to 4 | Off, Basic, Common, Intermediate, Fluent for this song |
| `tone` | object | Spark tone result |
| `sketch` | object | Made with Sing it: `{ v: 1, key, style: "simple" \| "rich", feel: "simple" \| "folk" \| "ballad" (4.74.0, how Your song strums), lines: [{ n: [[midi, start, length], ...] }] }`, the sung melody per line (seconds, to 0.01), for restyling and chord suggestions. Older sketches may hold `true` |
| `status` | `"learning"`, `"solid"` or `"got"` | Mastery (Road Ready 07): Learning, Solid, Nailed it. `"got"` is shown as Nailed it; the stored values never change, so older saves and backups read the same. Solid (new) counts as neither Learning nor Nailed it wherever the app looks at status |
| `gotAt` | ISO date | When the song was marked Nailed it (stored `"got"`), for Repertoire on Your playing (2.42.0) |
| `playLog` | `{ total, last, days: { "YYYY-MM-DD": n } }` | Last 60 days of counts |
| `spots` | `"placed"`, `"guess"` or `"mine"` (4.41.0) | How the chords got over the words: `placed` where the chord sites have them (the AI answered with line and word positions); `guess` spread over the lines by the phone (two a line), which is lined up once from the chord sites when the song is next opened with an AI key, and whose changes the Gig never counts as misses; `mine` after you edit the sheet, never lined up again. Missing on older songs: one added by Get the song (`ai: "chart"`) whose sheet looks like the guess counts as `guess` |
| `spotsTried` | time | The last time lining it up didn't work; it's tried again a week later |
| `wordsMissing` | true or missing | 5.22.0: Get the song added the chords with no words (no lyric library had them). Louie asks again when the song is opened, at most once a day, and removes this when the words go in |
| `wordsTried` | time | The last time the lyric libraries were asked for this song's words |
| `spotsV` | number (4.49.6) | How the chords were placed. 2: chords played before the singing (word 0) stand ahead of the words, which are indented past them, chords after the last word sit after it, and a stanza can be cut into parts (a Pre-Chorus and its Chorus). A `placed` song without it (or below 2) is lined up once more the next time it opens with an AI key, with Undo |

### Journal

`journal` sits beside `songs` and `sets`: the lifetime counts behind Your playing, since the play log keeps only 60 days. It holds counts, never a list of plays, so it stays small. It's worked out once from the songs already played (play totals, the days still in the log, when each song was added) and then updated as you play; `seeded` is that day, and numbers from before it are estimates. A backup carries it; a missing or broken field is put back to empty.

| Field | Type | Notes |
|---|---|---|
| `v` | 1 | Format version |
| `since`, `seeded` | `YYYY-MM-DD` | The first day it covers; the day it was worked out from the library |
| `secs` | number | Seconds of playing: time a song scrolled, finished or not |
| `chords` | `{ [chord]: { n, first } }` | Plays that used the chord (in the shapes played), and the day of the first |
| `changes` | `{ "a\|b": n }` | Switches between two chords |
| `keys` | `{ [key]: n }` | Plays by the key the song sounds in |
| `months` | `{ "YYYY-MM": { plays, secs, bpm, bpmN, psecs?, rounds? } }` | Per month; `bpm / bpmN` is the average tempo; `rounds` is song tour rounds and headlines passed for the first time (5.10.0, counted as shows by the month's challenge); `psecs` is practice time (3.19.0), every 240 s of it counts as a play on the Tour Map |
| `week` | 168 numbers | Plays per hour of the week, Sunday midnight first |
| `best` | integer | Longest streak in days |
| `firsts` | `[{ kind: "chord" \| "got", name, at }]` | Newest milestones first, 40 kept |
| `tune` | `{ n, checked: [6], drift: [6] }` | Tuner sessions; per string (low E first) how often it was checked and how often it had drifted past 5 cents |

### Set

| Field | Type | Notes |
|---|---|---|
| `id` | string | Required, unique |
| `name` | string | `"Set"` when missing |
| `songIds` | string[] | Order of play. Ids may point at songs in Recently deleted |
| `when` | `YYYY-MM-DDTHH:MM` local time | Optional date of the show |
| `cover` | `{ type: "songs" \| "art" \| "photo", tint? }` | Photo itself is in IndexedDB |
| `runs` | array | Times the set was played through |
| `created` | ISO date | |

### Settings

Defaults are in `DEFAULT_SETTINGS` in `core.js`. `v` is the save format version (now 6); `migrate()` in `core.js` upgrades older saves, one step per version.

#### Playing and the band

| Key | Values | Notes |
|---|---|---|
| `metronome` | boolean | Plays the metronome while a song scrolls |
| `metroSound` | `"drums"` (the default) or `"click"` | (2.40.0) |
| `metroVol` | 0 to 1 | Volume; 0.8 when missing (2.40.0) |
| `metroBeat` | `"auto"` (when missing), `"rock"`, `"half"`, `"ballad"` or `"four"` | The drum beat (2.44.0) |
| `metroSwing` | `"straight"` (when missing), `"light"` or `"full"` | (2.44.0) |
| `metroDrop` | boolean | Silences every other bar (2.44.0) |
| `bandPlays` | boolean, on unless false | Lets Beat play the drums in gigs (4.7.0); the Metronome switch in a show sets it (4.49.12) |
| `chartLevel` | `"easy"`, `"mine"` (My level, the default) or `"rec"` (As recorded) | Get the song's last pick (2.41.0) |
| `nextLevel` | `"same"` or `"step"` | What can I play next?'s level (2.12) |

A song with no `bpm` gets one looked up when the metronome plays, and keeps it.

A play counts only when auto-scroll carried the page most of the way (60% of the distance, in at least half the song's time); a sheet that fits one screen goes by time alone.

#### The Gig and the streak

| Key | Values | Notes |
|---|---|---|
| `gsTimes` | `{ chart, words, tempo, rec, merge }`, each up to 5 numbers (4.57.0) | How long each step of Get the song took the last few times on this phone, in seconds (1 to 120); their averages size its progress bar |
| `gigTime` | retired (4.54.0) | Removed on load. The show scores the chord you play, never the timing |
| `toolsTab` | `"play"`, `"practice"` or `"song"` (Play when missing) | The Tools tab last open (4.32.0) |
| `gigScore` | boolean | Retired in 4.91.0 (shows no longer listen, so there's nothing to turn off). Ignored if present |
| `streakMoment` | boolean, on unless false | Shows the streak celebration once a day (2.43.0) |
| `streakShown` | day | The day the streak celebration last showed (2.43.0) |
| `keepControls` | boolean, off unless true | Keep playing controls on screen (Road Ready 05): the Gig's controls never hide while a song plays. For VoiceOver, Switch Control, or anyone who likes seeing them |
| `unlockAll` | boolean, off unless true | Unlock all tours (5.17.0, Settings > Playing): every tour and stop on the Tour shows as open and plays whatever it has. While it is on, no lesson, skill, song-tour round or opening step is kept or paid and no merch box opens (songs and Gigs still count as plays), no chord is marked as known by a lesson and nothing is written to `data.curriculum` or `data.songTour`: a song chosen for a tour, Use another song and "Not yet" are held in memory for the visit only (`tourData` in `core/curriculum.js`: a view of the library with its own copy of `songTour` and `curriculum.waiting`, dropped when Unlock all tours is turned off or the app reloads), so a save always writes the library as it is (`rewardsOn` in `core/curriculum.js` is the one check). Turning it off gives the map back as it was. Kept in a backup. |
| `capo` | boolean, or missing | Do you have a capo? (5.18.0, Tour 1 asks once and Settings, Playing can change it). `true` or `false` is the answer; missing means not asked yet. A song that needs a capo plays with Louie's band while it is not `true`, and with the recording once it is. In the library and in backups; any other value is dropped on load. |
| `playView` | removed (5.17.2) | Was Chords while playing (5.11.0 to 5.17.1). Timeline over each line is now the only view; a stored value is dropped on load (`migrate`) |
| `plainChords` | tests only | Leaves the timeline bars off so a test can read the chord letters over the words (like `plainPlay`) |

`plainPlay` is for the tests only and keeps Play plain.

#### Look, tips and the tuner

| Key | Values | Notes |
|---|---|---|
| `playerName` | string, at most 30 characters | Your name at the top of Me (4.103.0); set by tapping it there. Cleaned to one line of plain text on load and import |
| `theme` | `"auto"` (follow the phone, the default), `"dark"` or `"light"`; a save may still say `"green"` (Green Room) or `"headliner"` | Those two looks are retired. The stored value is left as it is, including on import, so the change can be undone. When the app reads `green` or `headliner` it shows Light or Dark to match the phone, or Dark when the phone doesn't say. Nothing offers them or switches a player into them. `merch.has` can still list `green` or `headliner`, and tips already spent stay spent. |
| `tipsSeen`, `used` | objects | Which one-time tips have shown and which features you've used, so tips and menu dots appear only when they help. `used["hud-venue"]`, `["hud-streak"]`, `["hud-fans"]` (4.40.0): the stat bar item was tapped once, so its label goes. `used.playHint` (Road Ready 05): the Gig's "Tap anywhere for controls" hint has shown, so it never shows again |
| `micExplained` | boolean | The tuner has explained the microphone |
| `tunerMode` | `"acoustic"`, `"electric"` or `"chromatic"` | |
| `tunerGuided` | boolean | |
| `a4` | Hz | Pitch reference |
| `lastTuned` | time | |
| `playAir` | `{ hum, temp, unit, day }` (4.72.0) | The humidity and temperature (°F or °C by the phone's language) when you last played a song through, with a city set; Tune up first compares the air now against it |
| `tuneShown` | date string (4.72.0) | The day Tune up first was last shown, so it shows once a day at most |
| `deVoiceTip`, `deVoiceTip_es`, `deVoiceTip_ru` | boolean | The word card has said where to get a more natural voice in that language (2.17.1) |
| `lang` | `"de"`, `"es"` or `"ru"` | The one language every song uses for practice (4.36.0). Missing means German if any song is translated, else not picked yet |
| `deLevel` | 1 to 4 | The level a newly translated song starts at |
| `deEnglish` | boolean | English under each line |
| `deTranslit` | boolean | `false` hides the Latin-letter line under Russian at Fluent |

#### Apple Music

| Key | Values | Notes |
|---|---|---|
| `appleMusic` | boolean, off when missing | Plays a song's Apple Music link in the app with MusicKit |
| `appleMusicToken` | https address | The token Worker it asks for a developer token; no MusicKit key or token is stored |

#### YouTube (4.96.0)

| Key | Values | Notes |
|---|---|---|
| `youtube` | boolean, on when missing | `false` stops Play using a song's YouTube video. Apple Music, when on, comes first either way |
| `youtubeServer` | https `*.workers.dev` address | The YouTube search server (`worker/youtube.js`) that finds a song's video; the YouTube key lives only there |

### Data beside the library

These sit next to `songs`, `sets` and `settings` in the saved library. Rival players and the chart's other players are not stored: they are simulated the same way each time from the spot, the week and the tier.

| Key | Shape | Notes |
|---|---|---|
| `data.tour` | `{ lost, below, checked, seen, taken }` (2.52.0; `seen`, `taken` 4.18.0) | Edge hexagons lost on the Tour Map, days in a row below the pressure on your edge, and the day it was last checked. `seen`: how many hexagons you held when the map last looked; `taken`: rival hexagons you've taken since 4.18.0 (corners taken) |
| `data.kept` | `{ days: { "YYYY-MM-DD": count } }` | Last 60 days: plays of songs that were deleted for good, so the weekly count and streak don't change when you tidy up; counts only, no titles |
| `data.skills` | `{ done, last }` (3.6.0) | `done` maps a lesson id (`c:G` a chord, `s:G-C` a switch) to `{ n, best, at }` (times finished, best tempo in BPM for switches, time); `last` is when a lesson last finished. Level checks are worked out from your plays and not stored |
| `data.songTour` | `{ v: 1, legs }` (5.9.0, rounds 5.10.0) | The Tour's song tours, one per finished skill tour that has chord steps, keyed by that tour's id (`open`, `switch`). 5.18.0 (Release B): the Tour's song stops are the tours' own, so Tours 1 to 4 keep their song here under `t1` to `t4` (the old `open` and `switch` entries stay as they were, read only: a finished one (`solid`) marks Tour 3's or Tour 4's headline done, and nothing in it is rewritten or deleted). A tour's entry also has `capo` (0 to 5, the fret the song is played at) and `simplified` (true when some chords are swapped for plainer ones; the real chart is the song itself, one tap away). Each: `pick` (`{ title, artist, chords, new }`: the song Louie picked, its main chords and the 2 to 4 plain chords you did not play, never lyrics), `song` (the id of the Songbook song, empty until Get it), `skipped` (picks you swapped away or that failed, as `title\|artist` in lower case, last 40, so they are not offered again), `done` (the stops finished: rounds `r:<tour>-<n>` and the headline `h:<tour>`; chord lessons are kept in `data.skills.done`, so one done on the Tour counts here; the `p:` play-stop ids of 5.9.0 are dropped on load and a 5.9.0 tour in progress starts at Round 1), `solid` (the headline passed; a tour finished in 5.9.0 keeps this and stays finished). Cleaned on load by `cleanSongTour` (`core/songtour.js`): ids and chord names are checked, lists are capped, a bad tour is dropped. In the library and in backups. A song deleted mid-tour resets its tour to a new pick. A round's strums heard are never stored: the card shows them, and the round is stored only when it passes (or is played through with the mic off). From 5.18.0 (`carrySongTours`, once per leg, add-only) a leg with rounds played hands its song and pick to the tour it became (`open` to `t3`, `switch` to `t4`) when that tour has none, fitted to that tour like any song (`fitTour`: its `capo` and `simplified` are stored, so a song in G, C, Am, F carried to Tour 3 gets capo 5; a song that no longer fits is carried with capo 0 and not simplified); the legs themselves are never rewritten, and the rounds played show as done on that tour's song stops (`oldSongStops`) with nothing paid twice. |
| `data.curriculum` | `{ v: 1, done, settled?, won?, waiting?, paid?, box1?, tested?, levelWon?, asked?, start?, refresher? }` (5.17.0; `won`, `waiting`, `paid` and `box1` from 5.18.0; `tested`, `levelWon`, `asked`, `start` and `refresher` from Release C) | The curriculum map (`core/curriculum.js`): 19 tours and their stops, in three routes (main line 1 to 13, lead 14 to 16, fingerstyle 17 and 18; Tour 19 is held). `done` maps a stop id to the time it was first mapped as done. Today's progress is mapped onto the stops and remembered here: Opening night steps mark Tour 1's stops, the chord and switch lessons in `data.skills.done` (or a chord played in 5 songs to the end) mark the stops that teach them. The old fields (`skills`, `opening`, `songTour`, `boxes`, `journal`) are never rewritten or deleted by it, and `data.songTour` is kept as it is. A stop stays done here even if an old field is cleared later. It is only ever added to (`curriculumSeed`); Unlock all tours writes nothing. Cleaned on load by `cleanCurriculum`: unknown stop ids and bad times are dropped. In the library and in backups. `settled` (optional) lists new boxes (`b:t<n>`) that were behind the player when the map was first written: they show as opened and pay nothing; boxes ahead pay when tapped. Written once, with one addition: the first time 5.18.0 runs, Tour 1's new box (`b:t1`) is added to it for a player already past the stops before it, so it shows as opened and pays nothing (`box1` marks that this was done). `won` (5.18.0, optional) maps a tour id (`t1` to `t4`) to the time its headline was played: Tour 1's is the Opening night show (a player who played it before 5.18.0 gets it once, on the first load, with the New guitar card and no fans), the others a headline piece passed at the song's middle speed (0.75x with a recording, 0.8x with Louie's band). It decides the tour's guitar (Tour 1 the first leg's, so Cornerstone, then Club Slab, Hollow Hill, Swing) and is only added to. A piece-only stop (a round of the tour's song) is done when it is in `done`, written when the round passes; a headline passed at 1.0x also makes the song Solid. `paid` (5.18.0, optional) maps a piece stop id to the time it paid its fans (`FANS.lesson`, counted by `fansOf`): a piece pays once, the first time it is played, and never for progress carried from before 5.18.0 or from the old song tours (read from `data.songTour`, which is never rewritten). `waiting` (5.18.0, optional) maps a Songbook song id to the tour number (2 to 4) it opens at, for a song you chose that was too early ("Not yet: this opens at Tour N"). Release C (testing up, testing out and credit; all optional, add-only, cleaned on load and import by `cleanCurriculum`, never written under Unlock all tours, no migration): `tested` maps a stop id or a tour id to the time it was tested out (a level check, "Test out of this tour" or a stop's "Test out"); an id that is not a stop or tour, or a time that is not a number above 0, is dropped. A tested stop is done and shows "Tested out" until it is played normally (a lesson in `data.skills.done`, or a piece in `paid`); it pays nothing when tested out, and pays its fans the first time it is played normally, once. `paid` also keeps a headline's id (Tour 1's show included) when a passed check paid it. A passed check marks the headline of the check tour as won and paid once (`won` decides the guitar, so it is earned once), and settles the boxes of the tours it covers. `asked` is the time the first-open question ("Have you played guitar before?") was answered; it is asked once, to a new player. `start` is a main-line tour id (`t2` or later): "Start here anyway" opens the tours before it, marks nothing done and pays nothing. `refresher` maps a chord name to the time "No thanks" closed the refresher offer, so it is not offered again for that chord. The counts of failed tries (two tries, then the choices; two missed rounds, then the refresher) are kept in memory for the visit only. A new box on the Tour is kept as `b:t<n>` in `data.boxes.opened` (never `b:` ids that the old Road made). `levelWon` is `{ tourId: time }` for a tour won by passing a level check; such a tour gives only its reward guitar (the next in the guitar order), not its own. A tour whose headline is played, or tested out with Test out of this tour, is not listed and keeps the full rule. |
| `data.gig` | `{ shows, fans, best, ready, seeded }` (4.1.0; 4.91.0) | Shows played as a gig and the bonus fans they earned (counted in your fans). `ready` maps a song id to up to 3 days (`YYYY-MM-DD`) it was played Gig-ready (the whole song at full speed without pausing): 1 day is 3 stars, 3 days is 4 (`starsOf`). `best` maps a song id to its best scored show (0 to 100) from before 4.91.0; it's no longer written, and on the first load of 4.91.0 a best of 80 or more made that song Gig-ready once (`seeded: true` marks that done) |
| `data.quests` | `{ fans, day, got, month, tour, crowd, req }` (4.5.0) | Fans earned from Tour quests (counted in your fans; 4.74.0 adds 50 here for your first song made with Sing it), the day `got` lists the setlist goals already credited (`two`, `crowd`, `mins`, `set`), the month whose tour was credited when `tour` is true, today's best gig crowd `{ day, n }`, and the request line `{ day, id, done }`. The request itself is worked out from the date, not stored, unless `heard` `{ day, id }` names the song you just played in Apple Music (4.10.0) |
| `cover` | `{ title, artist, url?, art?, at, id?, done? }` (4.10.0) | The cover quest: a song you listened to that wasn't in the library, its id once added, and whether its first gig was played |
| `data.quests.fq` | `{ wk, with, claimed? }` (4.13.0) | The Friend quest |
| `data.xp` | `{ days: { "YYYY-MM-DD": n }, life }` (4.6.0; `life` 4.17.0) | `days`: the last 60 days of XP earned outside plays (gigs, setlist goals, battles); plays give their XP from the play log. `life`: the same XP over all time, for your level on Your profile (started from `days` the first time) |
| `data.charts` | `{ tier, week, records, last, battle, fans }` (4.6.0) | Your chart tier (0 Garage to 7), the Monday of the week the chart was last settled, records `[{ tier, week, rank }]` for weeks in the top 5, last week's result `{ week, tier, rank, xp, up, down?, seen? }` (down: 4.11.0), today's battle `{ day, rival, songId, target, result?, pct? }` and fans from battles won |
| `data.ach` | `{ level, badges }` (4.44.0) | The level and badge ids already celebrated with a callout, so each is celebrated once; set quietly the first time, so badges from before 4.44.0 aren't celebrated |
| `data.band` | removed (5.20.0) | Was the friends you had met (4.7.0 to 5.19.0). Your band was removed (Graham, 2026-11-28); a saved one is dropped on load and on import |
| `data.duels` | `{ name, list }` (4.12.0) | The name your friends see on your challenges, and up to 100 duels `{ id, title, artist, songId, opp, mine, theirs, started, at }` where `mine` and `theirs` are `{ pct, combo, crowd }` (or null until played) and `started` is `"me"` or `"them"` |
| `friends` | `{ [name]: { xp, wk, at } }` | A friend's XP that week as of their last link (4.13.0) |
| `data.rehearse` | `{ misses, lands, sc }` (4.8.0) | `lands` (4.23.0) is the same shape as `misses` for the changes you landed in gigs (they feed "Your changes"); `misses` maps a chord change `"C>F"` to `{ n, days }`, the times you missed it in gigs per day (last 14 days); `sc` is today's soundcheck `{ day, pairs, got, done? }` (the switch lesson ids it's made of, the ones done, and whether its XP was earned); `lesson` (4.21.0) is the neck's lesson of the day `{ day, plan: { warm, learn, play }, done, xp? }`: the warm-up and new change as `{ id, a, b }` (plus `why`, or `song`, `times`, `inSongs`), the song part as `{ songId, title, sec, secName, rate }` (`sec` is the section's order among the song's labels, -1 for the whole song), the parts done (0 to 2), and whether its 40 XP was earned |
| `data.merch` | `{ spent, test, own, has, louie, backdrop, guitar, rainDays, told, tips, tspent, tconv, lconv, hlseen }` (4.14.0; `test` 4.16.0; tips 4.70.0; looks 4.78.0) | 4.78.0: `has` can hold the looks bought (`green`) or kept from before (`green`, `headliner`); Headliner is otherwise worked out from a done headline show, so it is never stored. `lconv`: the once-only keeping of the look in use before 4.78.0. `hlseen`: the Road has said Headliner is yours. Road Ready 9b: `has` can also hold builder parts as `b-<id>` (`b-seafoam`, `b-leopard` ...), bought once and free on every guitar; the price is added to `tspent`. The look worn is `settings.theme`. 4.70.0: the Merch table is paid in tips. `tips`: tips earned at shows (and, once, the fans you had to spend: `tconv` marks that it was done), `tspent`: tips spent; what you can spend is `tips + test - tspent`. `spent` is the fans spent before 4.70.0, kept for the change. `test`: tips added from Settings > Help to try the Merch table; they only add to what you can spend, never to XP, the chart or your venue. Free finishes (Pink, Teal, 4.16.0) can be worn without being in `has`. Fans spent at the Merch table (taken off the fans you've earned to give what you have to spend), gear held `{ rain, double, take }` (Double set counts the gigs left), the finishes and backdrops bought, the ones on (`stock` and `basement` when missing), the days a Rain check covered (last 60; they count for the streak, never as plays or XP), and the items Show complete has already pointed out Road Ready 9a (the Guitar shop): a bought guitar is `g-<slug>` in `has` (one of the 16 in `GUITAR_SHOP`, for example `g-highline`; unknown ones are dropped on load). `guitar` is the one you chose, a slug that must also be in `has`; missing means the earned guitar of the leg you're on, so old saves and backups load unchanged. The price is taken with `tspent` like any other purchase. It changes only how the guitar looks: never fans, XP, tips earned, scores or what a leg earns. |
| `data.fame` | `{ day, idle, lost, base, down, back, warn }` (4.70.0) | Fans that fade and venues you can lose. `day`: the last day this was settled; `idle`: days in a row with no play or practice; `lost`: fans faded away (taken off the fans you've earned); `base`: the most fans you've had at your venue; `warn`: the day the Road warned your crowd was thinning; `down`: venues lost (taken off the one your plays earned); `back`: lifetime plays when it changed (3 more win a venue back) |
| `data.opening` | `{ step, fans, micOff, done, seen, skipped, replay, started }` (4.40.0) | Opening night, the first leg of the Road. `step` is how many of the five steps are done (mic, chord, verse, pause, show); `fans` the lesson fans its first four steps gave (counted in your fans, once); `micOff` when Not now was chosen for the microphone (Opening night's shows play unscored); `done`, `seen`, `skipped` and `started` are times. Missing for a new player (it starts on Opening night) and for anyone who had a play or a lesson before 4.40.0 (they never see it) |
| `data.guitars` | `{ seen }` (4.82.0) | The legs whose "new guitar" sheet you have seen, by leg id. The guitar a leg earns is the next leg's (`guitarNew`); showing it marks every headlined leg seen. |
| (removed 2026-11-23) the selfie portrait | IndexedDB database `tabs-portrait` and localStorage `tabs.xaikey.v1` | Make my portrait and its xAI key are gone. On the first start of this version the app deletes both once (flag `tabs.portraitgone.v1` in localStorage, so it never runs again). Nothing reads them any more. |
| `data.me` | `{ genre, who, lefty }` (4.85.0; painted only 2026-11-23) | Your guitarist (`meOf`, cleaned by `cleanMe`). `genre` is one of rock, punk, metal, blues, country, folk, jazz, classical, indie, funk, reggae, pop; `who` is `m` or `w`; `lefty` is true or false. A missing or invalid value becomes rock, `m` and false. The picture is the painting for that genre and who (`art/guitarist-painted/genres/`), mirrored when `lefty`. Every older field (`skin`, `hair`, `hairCol`, `beardCol`, `beard`, `glasses`, `extra`, `extraCol`, `top`, `patches`, `face`, `eyes`, `eyeCol`, `brows`, `nose`, `specs`, `freckles`) is dropped when the data loads, and a backup that still holds them is cleaned the same way on import. Absent `data.me` means you haven't picked yet (the Road asks once). The look (tee, vest, leather, stage) and the mood are worked out, never stored. Hats: `merch.has` may still hold `wear-beanie`, `wear-cap` or `wear-bandana` from before; they stay saved, are not refunded and do nothing. |
| `data.builds` | `{ [leg guitar id]: { paint, top, guard, wear, metal, long } }` (Road Ready 9b) | The restyle of a Road guitar you have earned (`open`, `switch`, `scales`, `strum`, `pick`, `finger`, `encore`). `paint`, `top`, `guard`, `wear` and `metal` are part ids from `BUILD_PARTS` in `core/game.js` and the builder art's manifest (`seafoam`, `koa`, `leopard`, `played`, `nickel` ...); `long` is 1 for Leave strings long. A missing entry, or a missing field, means the painting as it is, and the stock value (`original`, `none`, `original`, `new`, `chrome`) is never stored. `cleanBuilds` keeps only known guitars and known values, so an unknown entry is dropped. A guard saved on a guitar with no guard (Hollow Hill, Swing, Koa Arc) and a flame top saved on an acoustic are kept and not drawn. Looks only. |
| `data.boxes` | `{ opened }` (4.76.0) | The merch boxes on the Road you've tapped open, by id (`b:<leg>-<n>`). A box you've reached stays shut, as your next stop, until you tap it; then it pays its fans (counted by `fansOf`). A save without it (from before 4.76.0) counts every box already reached as opened, and the first Road shown on 4.76.0 writes that down (`boxesSeed`). |

A duel link carries the song and `{ id, from, pct, combo, crowd, xp?, wk?, reply? }` (xp and wk, the sender's XP that week, since 4.13.0).

The journal keeps `days` (`{ "YYYY-MM-DD": seconds }`, last 60 days) and `daysFrom` (when that began) for your daily average.

### Kept outside the library, in browser storage

| Key | Holds |
|---|---|
| `tabs.nextseen.v1` | The last 60 songs Play next suggested (2.13.1) |
| `tabs.nx.songbook.v1` | The last Play next list for the Songbook's "Songs you can play next" (5.7.0): `{ at, list: [{ title, artist, chords, new, why, art }] }`, at most 6 (`art`, an https album cover, since 5.8.0). Written only when Play next answers; the Songbook never asks the AI on its own. No lyrics and no keys; not in backups |
| `tabs.spot.v1` | The practice spot `{lat, lon}` rounded to 0.01 degrees (about a kilometre), never in a backup. With a spot set, the Tour Map loads tiles from `tile.openstreetmap.org`; Leaflet (vendor/leaflet-1.9.4) draws it (2.50.0) |

### No longer used

- `playMap` and `playSeen` (2.48.0): the Tour Map is always on (2.50.0) and needs no setting.
- `tabs.heard.v1` (3.24.0, browser storage): cover requests replaced Just heard it in 4.10.0.
- `tolex` (boolean, 2.20.0, Amp covering) and `arcSweep`: `arcSweep` is dropped from saves when they load.
- `diagrams` (Now and Next), retired in 4.50.0: nothing reads it. Old saves and backups still carry it and still load.
- `gigLines` (Lines in a gig), retired in 4.43.0 and dropped from saves when they load. Back a line and Sheet (4.52.0) had no stored setting.
- `stage` (Stage mode), `songMap` (the section rail is always on) and `pauseDiagrams` (diagrams when paused are always on), retired in 4.15.0 and dropped from saves when they load.
- `gigPlay` (4.2.0) and a song's `playAs` (4.3.0).
- `bass`, `bassVol`, `bassStyle` and `bassOnly` (the bass line, 2.45.0 to 4.41.0) and a song's `groove.bass` and `groove.riff`: dropped when they load (4.42.0).

## Backup file

The library as above, plus `covers: { [setId]: "data:image/png|jpeg|webp;base64,..." }` when sets have cover photos, and `sizes: 2` on every backup written from 5.3.2 on (`backupOf` in `core.js`; never kept in the saved library). Importing a backup without `sizes: 2` moves any song, or song in Recently deleted, stored at exactly `size: 1` to `0.5`, since it was made when new songs started at 1; every other size stays. A backup with the marker imports as it is.

Restoring a backup (`Tabs.import` and `cleanImport` in `core.js`) checks every field before it replaces the library:

- Not JSON, or no `songs` array: refused, nothing changes.
- Songs without an id or words, and repeated ids, are skipped and counted.
- Fields of the wrong type are dropped, so the app uses its default. Numbers are kept in range.
- Links and album art must be https. Cover photos must be PNG, JPEG or WebP data for a set in the file, about 3 MB at most.
- Unknown fields are kept, so a backup from a newer version still restores.
- A backup from before 5.17.0 has no `curriculum`: it restores as it is and maps the same way the library did (the map is read from the old fields, and `data.curriculum` is written the next time the Tour is shown). A bad `curriculum` is dropped and the rest restores.
- A backup from before 5.9.0 has no `songTour`: it restores as it is, and the Tour picks a song when a skill tour is finished. A bad `songTour` is dropped and the rest restores.

## Changing the format

1. Bump `settings.v` in `DEFAULT_SETTINGS` and add a step to `migrate()`.
2. Add the field to the tables above, and to `SONG_TYPES` in `core.js` if it has a fixed type.
3. Add a unit test that an older save migrates.

## Daily copies (5.13.0)

In the `tabs-library` database, store `copy`, beside `lib`: keys `day-YYYY-MM-DD` (the phone's date), each `{ json, at, songs }`, where `json` is the library as a backup file would have it (`Tabs.export`, no API key, no cover photos), `at` when it was made and `songs` how many songs. The first save of each day (and a start four seconds after loading) makes the day's copy if there isn't one, and only the newest 7 are kept (`DAY_KEEP` in `store.js`). Restoring one runs it through `Tabs.import` (`cleanImport`), as an imported backup is, and replaces the library. Clear problems (Settings, Help) removes `tabs.errors.v1`.
