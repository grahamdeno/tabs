# Louie: Learn Guitar, the UX audit

Follows the playbook's `standards/ux-audit.md` (1.5.0). The walk is `tests/audit/walk.mjs`; findings are in
[findings.md](findings.md). Louie is a personal app for now (Graham, 2026-11-29): the person in every journey is
Graham, plus a first-time player for J1.

## Journeys

| # | Journey | Person | Steps | Pass condition | Target cost |
|---|---|---|---|---|---|
| J1 | First run | New player, empty phone | Launch, answer what's asked, reach the first stop | The first stop of Tour 1 is open | 3 |
| J2 | The core loop | Graham | Songbook, open a song, Play, pause, resume, back | The song plays as a show and comes back paused | 4 |
| J3 | Remove a song, and Undo | Graham | Delete a song, Undo, Recently deleted | The song is gone, then back | 2 |
| J4 | Get a new song by its name | Graham, AI key set | Search, type, tap the song, add | The whole song (chords and words) is in the Songbook, ready to play, with nothing copied from another app | 3 |
| J5 | Find a song again | Graham | Search by title, by a word, no match, sort | The song is found; a miss says what to do | 2 |
| J6 | Settings | Graham | Every page opens and comes back | No dead ends | 2 a page |
| J7 | Empty states | New player | Songbook, Gigs, Rehearse, Me, Charts with nothing | Each says what to do next, with a way to do it | 1 |
| J8 | Heavy and odd data | Graham | 300 songs; a paragraph title, a 57-letter word, Spanish, Japanese, Arabic, Russian, emoji, a link, no title | Nothing breaks or runs off the screen | 1 |
| J9 | Free versus paid | | Not applicable: nothing is sold in the app | | |
| J10 | Back after two weeks | Graham | Tour, Songbook, Rehearse after 15 days | A normal day; nothing scolds | 1 |
| J11 | Learning how it works | Graham | Me, Help, Tips and gestures | The page opens and lists the hidden moves | 3 |
| J12 | Offline | Graham | Get a song offline; play a saved song offline | Told what needs a connection; saved songs play | 2 |
| J13 | The Tour | Graham | Tap the stop that glows, its card, start the piece; Test up | The piece opens on the neck | 3 |
| J14 | Gigs | Graham | Open Gigs, read it | The month's challenge, Request line and quests read clearly | 1 |
| J15 | Rehearse | Graham | Open Rehearse, read it | Today's lesson and Your changes read clearly | 1 |
| J16 | Tuner | Graham | Me, Tuner, close | The tuner opens and closes | 2 |
| J17 | Me, Map, Merch, Charts, Support | Graham | Open each | Each opens and reads clearly | 1 each |

## Configs

| Config | Device | Look | Text | Journeys |
|---|---|---|---|---|
| 390-dark | 390 by 844, Chromium | Dark | Default | All |
| 390-light | 390 by 844, Chromium | Light | Default | Core set (J1, J2, J4, J5, J7, J13) |
| 375-dark | 375 by 667, Chromium | Dark | Default | Core set |
| 430-light | 430 by 932, Chromium | Light | Default | Core set |

Not run yet: WebKit (not installed where the walk ran), large text, and iPad.

## Demo mode

Sample songs with invented words, a fixed library per journey, no real accounts. Every network call is answered by the
walk: the AI, the lyric library (LRCLIB), GetSongBPM, Apple's catalog and the chord sites. Nothing is saved outside the
test browser.

## Not walked by the browser

The microphone hearing real strums, Apple Music playback, the share sheet, the Home Screen app's update, haptics, and
the copy on a chord site in Safari. These go to the phone checks.

## Machine rule checks in the walk

Tap targets (44 by 44), text under 12 px, sideways scroll, controls with no name, the copy rules, fields that zoom
(under 16 px), page errors, and words on screen over 60. Contrast is checked by `tests/e2e/a11yall.e2e.mjs`, not here.

## Phone checks (Graham, ten minutes)

1. Get a song by name on the phone: count the taps, and whether another app opens.
2. A drill hears a real guitar.
3. VoiceOver on the Tour: stops read in order.
4. Largest text: the Tour, a song page and Settings read without broken words.
5. Reduce Motion: no bounce on the stop cards.

## People

Not planned: Louie is a personal app for now (Graham, 2026-11-29). If it opens to others, run section 10 of the standard.

## Runs

| Date | Commit | Result |
|---|---|---|
| 2026-11-29 | 3a98773 (5.21.0) | Run 1, layers 1 and 2. 197 steps in 4 configs. No page errors, no sideways scroll, no text under 12 px. Getting a song by name fails its pass condition: the main button sends the player to a chord site to copy and paste. 16 findings (3 at severity 3). J13's card step was not walked (the walk's own tap hit a merch box); the existing Tour tests cover it. |
| 2026-11-29 | 5.22.0 | Run 2, J4 and J12 in all four configs. Getting a song by name passes: 3 moves, the words in, nothing pasted, no other page opened. UX-1 to UX-5 and UX-15 closed. |
