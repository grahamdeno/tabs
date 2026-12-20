# Louie: Learn Guitar UX audit findings

Severity: 4 blocks a job, loses data or locks people out; 3 people will stumble; 2 slows or confuses; 1 cosmetic;
0 not a problem on reflection. 4 and 3 are fixed before release unless Graham accepts a 3 in writing below.

## Run 1: 3a98773, 5.21.0 (2026-11-29), 390-dark (all), 390-light, 375-dark, 430-light (core set), J1 to J17

| # | Sev | Where (config, journey, step) | What a person sees | Fix | Status |
|---|---|---|---|---|---|
| UX-1 | 3 | All, J4 steps 3 to 5 | Typing a song's name lists it with a Get the chords button. The button opens a sheet whose main button, Open the chart, sends the player to Ultimate Guitar to copy the chords, then asks them to paste when they come back. Target 3 taps; walked 8 in the app plus the copy in another app | The button gets the whole song (chords, words, tempo) in the app. Remove the chart-link sheet, the site buttons and the Welcome back paste sheet | Fixed in 5.22.0, confirmed run 2 |
| UX-2 | 3 | All, J4 step 2 | Two rows carry the same Get the chords button and do different things: the first goes to a chord site, the last ("Not listed? Louie looks it up") gets the song | One action, on every row | Fixed in 5.22.0, confirmed run 2 |
| UX-3 | 3 | 390-dark, J4 step 9 | When the lyric library has no match: "No lyrics found" and a Paste the words link | Search wider (title only; without "(Remastered)", "feat."), try a second free lyric library, then keep the song with its chords, say the words are missing and try again later. Paste stays as the last resort | Fixed in 5.22.0, confirmed run 2 |
| UX-4 | 2 | All, J4 steps 3 and 6 | The level choice is Beginner, Intermediate, Advanced on one sheet and Easy, My level, As recorded on the other | One set of names (goes with UX-1) | Fixed in 5.22.0, confirmed run 2 |
| UX-5 | 2 | 390-dark, J12 step 1 | Offline, search still offers Get the chords and says nothing about needing a connection | Say "Getting a song needs a connection" and turn the button off | Fixed in 5.22.0, confirmed run 2 |
| UX-6 | 2 | 390-dark, J3 step 1 | A song's Tools has no Delete. Deleting is a swipe left in the list, or inside Edit | Add Delete to Tools, Song, with the same Undo | Open |
| UX-7 | 2 | All, J10 step 1, J13 step 1 | The bar at the bottom of the Tour reads "Merch box" with a Start button | "Open" for a box | Open |
| UX-8 | 2 | 390 and 375, J7 step 2, J14 step 1 | On Gigs, "November challenge" runs under Louie's picture and reads "November challen" (clear at 430) | Keep the title clear of the picture: wrap or shrink it | Open |
| UX-9 | 2 | 390-dark, J1 step 5 | The first stop's card says "Pick a starter, a skin tone and a hair colour", but the sheet asks for a genre and man or woman | Reword the card to what the sheet asks | Open |
| UX-10 | 2 | 390-dark, J7 steps 2 and 3 | With no songs, Rehearse says "Add a song to start" and Gigs says "Add a chord song", with no button to add one | A button that opens Search or add a song | Open |
| UX-11 | 2 | 390-dark, all journeys | 83 different controls are under 44 by 44. Smallest: Cancel in search (62 by 20), the lesson part bars (99 by 22), the Ultimate Guitar and Chordify links (25 tall), Learning status (32 tall), the minus and plus steppers and Keep it for later (36), Get the chords (40 tall), Back and Favorite (40) | Grow the tap area to 44 without changing the look, the worst first | Open |
| UX-12 | 2 | 390-dark, J6 | Two fields on Settings, Keys have no name a screen reader can say | Name them | Open |
| UX-13 | 2 | 390-dark, J6 | Settings pages are long reads: Playing 272 words on one screen, Keys 162, Apple Music 112, Library 103 (the rule of thumb is 60) | Fold the explanations behind "What it's used for", as Keys already does in part | Open |
| UX-14 | 1 | 390-dark, J8 | A long title is cut mid-word with no ellipsis in the list and on the song page; a song with no title shows an empty line | Ellipsis; "Untitled" for none | Open |
| UX-15 | 1 | 390-dark, J4 steps 6 and 7 | "Sources agree" isn't explained; the toast says "I'll line the chords up" where the app says Louie elsewhere | Plain words; Louie's name | Fixed in 5.22.0 ("Chord sites agree"; "Louie lines the chords up"), confirmed run 2 |
| UX-16 | 0 to decide | 390-dark, J14, J17, J11 | Parts built for other people that a one-person app may not need: Friend quest, the Friends tab and the league of made-up players in Charts, Support on Ko-fi, Tell a friend, and "Add $1,000 in test tips" under Help | Graham decides each: keep or remove | Open |

**What held:** no page errors, no sideways scroll, no text under 12 px and no field that zooms, in all four configs.
Play, pause and resume work. Delete by swipe and Undo work. Search finds a song by title and by a word in it. 300 songs
and odd titles don't break the list. A saved song plays offline. Every Settings page opens and comes back.

**Test-side, not the app:** J13 steps 2 and 3 (the stop's card) were not walked: the walk's tap landed on a merch box.
The Tour's own tests (`roadneck`, `curriculumb`, `curriculumc`) cover the card. J1 was walked only as far as the first
card. Four other steps failed on the walk's own selectors in the first pass and passed on the re-walk.

**Known false alarms:** none yet.

## Run 2: 5.22.0 (2026-11-29), all four configs, J4 and J12

J4 now passes in every config: type the name, tap Get the song, tap Add, and the song is in the Songbook with its words, in
3 moves, with no other page opened. With no words found, the song is kept with its chords and says Louie keeps looking.
Offline, search says getting a song needs a connection. UX-1 to UX-5 and UX-15 are closed. No page errors.

**People:** not run; Louie is a personal app for now (Graham, 2026-11-29).

## Run 3: 5.22.0 at 3785201 (2026-12-07), seven configs, J1 to J22

Configs: 375, 390 and 430 wide, each in Light and Dark, plus 390 Dark with the iPhone text size at accessibility size 1
(28 px), all in Chromium. 557 steps. Every page, sheet and question card was opened (`screens.md` lists them, with the
flow map); time was moved forward 1, 3, 8, 15 and 32 days; a fresh phone was walked through its first week with the
microphone allowed and refused. WebKit was not run: it isn't installed where the walk ran and there is no network to
install it. The phone checks below stand in for it.

**What held:** no page errors in any config, no sideways scroll, no text under 12 px, no field that zooms. Every page
opens, including broken share and duel links and unknown addresses. Time replay: nothing scolds after 15 or 32 days;
the month's challenge rolls over on day 32 with its days left; the streak card says "No streak yet" and asks for one
song. The tuner explains a refused microphone and how to turn it on. Getting a song by name still takes 3 moves.

| # | Sev | Where | Now | Should | Status |
|---|---|---|---|---|---|
| UX-6 | 2 | All, J3 step 1 | Still no Delete in a song's Tools | As before | Open |
| UX-7 | 2 | All, J13 step 1 | The bar still says "Merch box" with Start; tapping the box opens it at once, and the only sign of what it gave is the fans count going up | "Open" for a box, and a short line saying what came out | Open |
| UX-8 | 2 | 375 and 390, J7, J14, J18 | "December challenge" still runs under Louie's picture ("December challen"); worse with big text | As before | Open |
| UX-9 | 2 | All, J1 step 5, J19 step 3 | The first card still promises "a skin tone and a hair colour" | As before | Open |
| UX-10 | 2 | All, J7 | Empty Rehearse and Gigs still have no add button | As before | Open |
| UX-11 | 2 | All | 103 controls under 44 by 44 in 390 Dark (31 at 375), among them the close button on Build your guitar and the Tools tabs | As before | Open |
| UX-12 | 2 | 390 Dark, J22 | Now also the link field on the YouTube video sheet (`yt-link`) has no name | Name it | Open |
| UX-13 | 2 | 390 Dark | 37 screens over 60 words (Settings pages, Merch, Support, stop cards) | As before | Open |
| UX-14 | 1 | J8 | Unchanged | As before | Open |
| UX-16 | Decide | J20, J22 | Charts still has League and Friends; Support has Tell a friend; More has a test tips switch; toasts still exist for the Friend quest and invites | Graham's call | Open |
| UX-17 | 3 | All, J19 steps 6 and 25 | With the microphone refused, a lesson counts in and runs as if it can hear; the only way out is "I can't hear it, I got it" at the bottom. A new player strums and nothing happens, with no reason given | Show the tuner's notice (the microphone is off, how to turn it on) before the count-in, with "Play without listening" | New |
| UX-18 | 2 | 390 Dark big text, J4, J19, J21 | The iPhone text size grows the pages (Me, Gigs, the Tour header) but not the sheets: Get the song, Who's playing tonight?, the tuner, Tools, and the tab bar stay at their fixed sizes. styles.css has 280 fixed font sizes in px and 23 that follow the text size | Move the sheets' text to the `--type-*` sizes, starting with Get the song and the first-launch sheets | New |
| UX-19 | 2 | 390 Dark big text, J2 | On a song page with big text, the bar's "Loop" and "Tools" labels run together ("Loop Tools") | Let the labels wrap or shrink to fit the knob | New |
| UX-20 | 2 | All, toasts and Settings | "Key" means two things: the song's key ("Change the key") and the AI key ("Key saved", "Paste a key first", "Add your own key in Settings to get this song") | Say "AI key" wherever it means the Anthropic key | New |
| UX-21 | 2 | All, Tools and the Tour | One place, two names: Tools has a Practice tab and "Practice mode", where the tab bar says Rehearse; the top of the Tour says Test up, where a stop card says Test out | One word each: Rehearse, and Test up (or Test out) in both places | New |
| UX-22 | 2 | 390 Dark, J20 | A broken duel link opens Charts with no message (a broken share link says "That link didn't come through whole") | The same kind of line for a duel link | New |
| UX-23 | 2 | 390 Dark, J22 | On Show complete, the New chord badge covers the line under the song's name ("Start to finish. The crowd wants more.") | Put the badge below the line | New |
| UX-24 | 1 | All, Songbook | "Songs you can play next" and "Find songs you can play next" sit one above the other and read as the same thing | One row | New |
| UX-25 | 1 | Toasts and sheets | Old words: "That file isn't a Tabs backup"; Build your guitar ends on "Saved to case" (the case is a stand now); "Colour chords" and "hair colour" in British spelling | "a Louie backup", "Saved", "Color" | New |
| UX-26 | 1 | Map, toasts, Settings | Words a new player won't know: the Map's two-letter hexagons (SS, GD, RT, VC, CS), "turf", "Rain check", Settings "Today: Off", and Tips and gestures' "Hold 4 of 9" | A word under each hexagon; say what Today and Rain check are where they first show | New |
| UX-27 | 1 | Recently deleted | "Delete all 1 for good?"; the page says "30 days" twice | "Delete it for good?" for one; say 30 days once | New |
| UX-28 | 1 | 6a, styles.css | Reduce Transparency: 20 blurred surfaces and no fallback for the setting | A solid color under `prefers-reduced-transparency: reduce` | New |
| UX-29 | 1 | First launch, J1 and J19 | The first screen offers four ways on: the glowing stop, the Start bar, Test up and Skip, with the "Have you played before?" sheet over them | Hold Test up and Skip back until the first question is answered | New |
| UX-30 | 0 | findai.js | The Chord chart with AI sheet (`chartSheet`) is no longer opened from anywhere since 5.22.0; opened directly, its Find the chords button fills half the screen | Remove it, with Graham's yes | New |

**Test-side, not the app:** J3 step 1 fails on purpose (it records UX-6). J13 steps 2 and 3: the stop that glows was the
merch box, which opens at once with no card (UX-7), so the card step had nothing to tap. The first pass of the sheet
sweep called some sheets with the wrong inputs (an "[object Object]" in Add the words came from the walk, not the app).

### Run 3, part 2: Opening night start to finish as an Android phone (2026-12-07)

Run 3 had walked only Opening night's first step and the first lesson, as an iPhone-sized page in Chromium. This part
walked all nine steps as an Android phone in Chrome (Pixel 7 size and browser name), once in the browser and once as an
installed Home Screen app.

| # | Sev | Where | Now | Should | Status |
|---|---|---|---|---|---|
| UX-31 | 3 | Android, installed, the Tour | The tab bar sits below the bottom of the screen (2 px showing), so there is no way to the Songbook, Rehearse, Gigs or Me from the Tour. `screenHeight()` in road.js measures the whole screen for any installed app, a fix meant for iPhone; Android's screen height includes the system bars, so the Tour is drawn 76 px taller than the window. In Chrome's browser tab the bar shows | Measure the screen only on iPhone (`navigator.standalone`), and the window everywhere else | New |
| UX-32 | 2 | All, first launch | Opening night is a nine-step lesson in a row that takes over the Tour: Tour 1 stays locked under it, the bar at the bottom always names the next step, and on the song page a strip counts "Step 6 of 9" to "Step 9 of 9". Steps like Let me hear you and Pause and pick up come before the player needs them | Teach each step where it's first needed (hold the guitar and the strings in the first lesson, the microphone at the first listening lesson, tapping a chord and pausing the first time a song is opened and played), and open Tour 1 straight away | New, needs Graham's decision |
| UX-33 | 1 | All, step 5 | After Not now on the microphone, the toast "No problem. The tuner and lessons ask when they need it." covers the next step's card | Show it on the Tour, above the bar | New |

**Test-side:** the walk didn't reach Show complete after the pause in step 9 (it tapped Play while the strip was up); the
Opening night tests cover the end of the leg.

**Phone checks still needed** (WebKit was not run): Get the song with big text on the phone; a lesson with the
microphone turned off in Settings; VoiceOver on the Tour and in Tools; Reduce Transparency on the sheets; on your
brother's Android phone, the Tour from the Home Screen icon (UX-31).
