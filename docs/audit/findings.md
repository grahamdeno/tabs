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
