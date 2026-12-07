# Louie: Learn Guitar, every screen and how they connect

Run 3 of the UX audit (5.22.0, 2026-12-07). What a person can reach, where each piece opens from, and the words it
shows. The lists come from the code (`tests/audit/walk.mjs` walks them; the tables below were pulled from the source).
The findings are in `findings.md`, numbered UX-n.

## Pages (22 addresses)

| Page | Address | Reached from | In the tab bar |
|---|---|---|---|
| Tour | `#/` | Tour knob; Back from most pages; the end of a gig | Tour |
| Songbook | `#/library` | Songbook knob; Back from a song or a set; an unknown address | Songbook |
| A song | `#/song/<id>` | Songbook row; Tour stop card; Rehearse lesson; set; Play next; a share link | No |
| Gigs (the month's challenge) | `#/tour` | Gigs knob; Map | Gigs |
| Rehearse | `#/practice` | Rehearse knob; Me, Your stats (Drill it); Tour stop | Rehearse |
| A lesson or drill | `#/practice/<id>` | Rehearse; Your changes, Drill; a Tour stop | No |
| Me | `#/you` | Me knob; Back from Me pages, Merch, Support | Me |
| Me: Chords | `#/you/chords` | Me, Chords card | Me |
| Me: Your stats | `#/you/stats` | Me, Your stats card | Me |
| Map | `#/playmap` | The fans count at the top; Me | Tour |
| Charts | `#/charts` | Me, the Charts card; a duel | Me |
| Merch (Guitars, Looks, Gear) | `#/merch`, `#/merch/<tab>` | The tips count at the top; Me; the end of a gig | Me |
| Support Louie | `#/support` | Me; More | Me |
| Settings and its 10 pages | `#/settings` | Me, the gear | No |
| Recently deleted | `#/trash` | Settings, Songbook and backups | No |
| Tips and gestures | `#/gestures` | Me, Help; Settings, Help | No |
| Sing it (sketch) | `#/sketch` | Songbook, the add button | No |
| A set | `#/set/<id>` | Songbook, Sets | No |
| A duel | `#/duel/<code>` | A duel link | No |
| A shared song | `#/import/<code>` | A share link | No |
| Old addresses | `#/band`, `#/add`, `#/edit/<id>` | Old links | Opens Me, the Songbook search, the song's editor |
| Anything else | | A mistyped link | Opens the Songbook, silently |

Plus two full-screen layers over a song: **the Gig** (Play on a song) and **Show complete** (the end of a gig).

## How the main jobs move (the flow map)

```mermaid
flowchart LR
  subgraph First launch
    A0[Have you played guitar before?] -->|New to guitar| A1[Opening night on the Tour]
    A0 -->|I already play| A2[Test up sheet] --> A3[Check round] --> A1
    A1 -->|Start bar or glowing stop| A4[Who's playing tonight? sheet] --> A5[Next step card]
    A5 --> A6[Let me hear you: mic sheet] -->|Allowed| A7[Lesson on the neck]
    A6 -->|Not now or refused| A7
  end
  subgraph Get a song
    B0[Songbook search] -->|type a name| B1[Catalog row: Get the song] --> B2[Get the song sheet] -->|Add to my songs| B3[Song page with words]
    B2 -->|no words found| B3
    B0 -->|plus button| B4[Ways to add: paste, Sing it, Play next]
  end
  subgraph Play
    C0[Song page] -->|Play| C1[The Gig] -->|tap page| C0
    C1 -->|song ends| C2[Show complete] -->|Continue| T0[Tour]
    C2 -->|tips| M0[Merch]
    C0 -->|Tools| C3[Tools: Play, Practice, Song tabs] --> C4[Speed dial, Tuner, Edit, Add to set, Share, Play together, Language, Spark tone, Make it easier]
  end
  subgraph The Tour
    T0 -->|stop| T1[Stop card] -->|Start| T2[Lesson or song round]
    T0 -->|box| T3[Box opens, fans counted]
    T0 -->|Test up| A2
    T0 -->|fans count| P0[Map] --> G0[Gigs]
    T0 -->|tips count| M0
    T0 -->|flame| T4[Your gig streak card]
  end
  subgraph Me
    U0[Me] --> U1[Chords] --> U2[Chord stamp sheet]
    U0 --> U3[Your stats] -->|Drill it| T2
    U0 --> U4[Milestones sheet]
    U0 --> U5[Settings] --> U6[Recently deleted] --> U7[Delete for good? card]
    U0 --> U8[Tuner] --> U9[Allow microphone]
    U0 --> CH[Charts]
  end
```

## Notices outside the app

The app sends no phone notifications, badges or alerts, and never uses the phone's own alert boxes: every question is
a card inside the app (`ask()` in `ui.js`), and every short message is a toast (`toast()` in `ui.js`), six seconds when
it has an Undo or other button, two seconds otherwise, and under a second and a half when it sits beside the button
that raised it. The phone itself asks once for the microphone (after the app's
own Allow microphone card) and once for location (Map, Plant my flag). An update shows "Update ready" or "Louie was
updated. Reload to use this."

## Sheets (51)

| Sheet | Drawn by | Opened from |
|---|---|---|
| Make it easier | `easierSheet` in aitools.js | app.js:1287 |
| Spark tone | `toneSheet` in aitools.js | app.js:1288 |
| Build your guitar | `openBuilder` in builder.js | builder.js:4, merch.js:107 |
| Song duel | `openDuelLink` in duel.js | share.js:145 |
| Choose a chord | `pickChord` in editor.js | editor.js:326, editor.js:337, editor.js:352 |
| Chord chart with AI | `chartSheet` in findai.js | findai.js:164 |
| Get the song | `getSong` in findai.js | findai.js:299, findai.js:375, findai.js:494 |
| Add the words | `wordsSheet` in findai.js | app.js:1318, findai.js:164, findai.js:519 |
| What can I play next? | `nextSongs` in findai.js | library.js:439, library.js:615 |
| … practice | `germanSheet` in german.js | app.js:382, german.js:108 |
| (named in code) | `langPicker` in german.js | german.js:108 |
| Switch to …? | `switchLang` in german.js | settings.js:262 |
| Your gig streak | `streakCard` in hud.js | hud.js:86 |
| More | `openMore` in hud.js | hud.js:7 |
| Recently on Apple Music | `appleSheet` in library.js | library.js:561 |
| Save pasted song | `showPasteCard` in library.js | library.js:250, library.js:435 |
| About this song | `aboutSheet` in listen.js | app.js:1090, listen.js:389 |
| Listen | `listenSheet` in listen.js | app.js:1289, listen.js:387, listen.js:388 |
| Listen | `listenApple` in listen.js | listen.js:411 |
| (named in code) | `makerSheet` in maker.js | profile.js:182, road.js:576, road.js:848 |
| (named in code) | `shopSheet` in merch.js | merch.js:109 |
| (named in code) | `tryOn` in merch.js | merch.js:106, merch.js:202, merch.js:203 |
| (named in code) | `teachSheet` in opening.js | opening.js:53, opening.js:60, opening.js:65 |
| Let me hear you | `micSheet` in opening.js | road.js:580 |
| About the map | `mapInfo` in playmap.js | playmap.js:138 |
| Plant your flag | `plantSheet` in playmap.js | playmap.js:83 |
| … chord | `stampSheet` in profile.js | profile.js:185, profile.js:266 |
| Your name | `nameSheet` in profile.js | profile.js:174 |
| Milestones | `milesSheet` in profile.js | profile.js:175 |
| (named in code) | `csCard` in road.js | road.js:121 |
| (named in code) | `stopCard` in road.js | road.js:738 |
| (named in code) | `pieceCard` in road.js | road.js:122, road.js:251 |
| Choose a song for Tour … | `chooseSong` in road.js | road.js:291 |
| …` : title)} | `openCheckSheet` in road.js | road.js:227, road.js:233, road.js:252 |
| Have you played guitar before? | `levelQuestion` in road.js | first launch |
| Test up | `levelPicker` in road.js | road.js:265 |
| (named in code) | `openingCard` in road.js | road.js:374, road.js:511 |
| Locked | `rrOpening` in road.js | road.js:343 |
| New guitar earned | `guitarEarned` in road.js | road.js:827 |
| New guitar | `guitarEarned` in road.js | road.js:827 |
| Add songs | `pickSongs` in sets.js | sets.js:113, sets.js:482 |
| Add to set | `addToSet` in sets.js | app.js:1284, sets.js:189, sets.js:191 |
| ${existing ? | `setSheet` in sets.js | sets.js:90, sets.js:479 |
| Play together | `duetSheet` in share.js | app.js:1288, duel.js:101, share.js:121 |
| Play together | `duetJoin` in share.js | share.js:144 |
| Shared with you | `renderImport` in share.js | app.js:1965, library.js:246, library.js:432 |
| ls-h | `lineSheet` in sketch.js | sketch.js:427 |
| Tuner | `openTuner` in tuner.js | app.js:250, app.js:1288, coach.js:218 |
| tu-h | `tuneUpCheck` in tuneup.js | app.js:414 |
| ask-t | `ask` in ui.js | aitools.js:91, aitools.js:155, duel.js:17 |
| YouTube video | `youtubeSheet` in youtube.js | listen.js:389 |

## Question cards (12 with a fixed title)

| Title | Where |
|---|---|
| Your name for duels | duel.js:17 |
| Rename section | editor.js:369 |
| Add a section | editor.js:388 |
| ctx.head.replace(/<[^>]+>/g (built in code) | editor.js:697 |
| Paste the song's link | listen.js:519 |
| Skip opening night? | road.js:364 |
| Skip opening night? | road.js:502 |
| Restore …? | settings.js:367 |
| Delete “…” for good? | settings.js:422 |
| Delete all … for good? | settings.js:427 |
| Discard this sketch? | sketch.js:391 |
| (built in code) | ui.js:241 |

## Toasts (137 with fixed words, 49 more built in code)

| Words | Where |
|---|---|
| Easier off | aitools.js:72 |
| Louie was updated. Reload to use this. | app.js:1031 |
| Moved … … half step… to match the recording | app.js:1101 |
| Tempo …, from the recording | app.js:1102 |
| Looking for the words | app.js:1313 |
| Louie couldn't find the words. Paste them here if you have them. | app.js:1317 |
| Update ready | app.js:2008 |
| Key … | app.js:401 |
| Section set. Press play to practice it | app.js:792 |
| Writing drums for this song… | app.js:850 |
| Drums: … | app.js:855 |
| Practice mode off. The section is kept for next time | app.js:857 |
| Groove: …. Change it in Edit | audio.js:108 |
| Couldn't write drums just now. Try again | audio.js:122 |
| Drums written for this song. Busier or simpler in Practice | audio.js:125 |
| The booth server is set. Takes send there now. | booth.js:188 |
| Invite copied. Paste it in a message to your friend. | booth.js:196 |
| Give the guitar a name first | booth.js:269 |
| Sharing files isn't available here. Use Send. | booth.js:477 |
| The builder isn't ready. Try again in a moment. | builder.js:44 |
| No battle today | charts.js:76 |
| Make a set first; then hold "4 of 9" on one of its songs | coach.js:222 |
| Add a chord sheet first | coach.js:229 |
| This one is for a phone held upright | coach.js:242 |
| Open a song from a set, then hold "4 of 9" | coach.js:243 |
| Tips will show again | coach.js:299 |
| Song discarded | editor.js:114 |
| Groove: … | editor.js:211 |
| No groove found for this song. Pick one here | editor.js:212 |
| Paste a song first | editor.js:528 |
| Text changes saved | editor.js:586 |
| Deleted "…" | editor.js:594, library.js:630, sets.js:117 |
| Restored | editor.js:594, library.js:630, sets.js:117 |
| Add a title first | editor.js:92, library.js:758 |
| Saved | editor.js:97 |
| Add the song title | findai.js:168 |
| Louie found the words to … | findai.js:248 |
| Couldn't play the preview | findai.js:404 |
| Added …. Now learn … | findai.js:459 |
| Let go of … | findai.js:562 |
| Couldn't find the words to …. Louie is picking another. | findai.js:599 |
| Press and hold in the box, then tap Paste | findai.js:672 |
| Translating …. Keep playing; it turns … verse by verse. | german.js:161 |
| Translation deleted | german.js:167 |
| Every song now uses … | german.js:201 |
| For a more natural voice, download a … one: iPhone Settings > Accessibility > Spoken Content > Voices > ……. | german.js:226 |
| This phone can't speak … aloud here. | german.js:228 |
| Line checked and translated again | german.js:266 |
| … stopped at … of … lines. … | german.js:85 |
| ${k === 1 ? "A Rain check covered last night" : | hud.js:100 |
| Backed up | library.js:186, library.js:617, settings.js:265 (+1) |
| Long-press the bar and choose Paste | library.js:429 |
| Nothing to paste yet. Copy a chord sheet first. | library.js:430 |
| Sign in to Apple Music to hear the whole song | listen.js:108 |
| Apple Music sign-in stopped: … | listen.js:108 |
| Apple Music stopped at …: … | listen.js:115 |
| Sign in to Apple Music to play the recording with the page | listen.js:127 |
| Length set from the recording: … | listen.js:35 |
| The recording is …. Yours is …. | listen.js:38 |
| Length … | listen.js:38 |
| Saved: … | listen.js:441 |
| The preview couldn't play | listen.js:451 |
| That doesn't look like a link | listen.js:510 |
| Saved the … link | listen.js:515 |
| Link removed | listen.js:524 |
| Apple Music (…): … | listen.js:75 |
| Back to the guitar of the tour you're on | merch.js:110 |
| … is on | merch.js:158 |
| … is yours, and it's on | merch.js:162 |
| No problem. The tuner and lessons ask when they need it. | opening.js:86 |
| Thanks. I can hear you. | opening.js:93 |
| The microphone is off. The tuner and lessons need it (Settings on your phone). | opening.js:95 |
| Spot forgotten. Your turf stays. | playmap.js:163 |
| Map pictures aren't loading. Your turf is still here. | playmap.js:175 |
| Couldn't get a location. Your turf stays on plain ground. | playmap.js:246 |
| The map couldn't load. Try again with a connection. | playmap.js:85 |
| Finish the lesson before it first. | practice.js:134 |
| Add a song that uses only …, then play it through. | practice.js:137 |
| Add a song with chords to sit in with the band. | practice.js:199 |
| The phone won't play sound here. | practice.js:471 |
| I don't have a shape for one of those chords yet. | practice.js:54 |
| That song isn't in your Songbook any more. A new lesson comes tomorrow. | practice.js:57 |
| Readings copied. Paste them into a message. | practice.js:750 |
| Couldn't copy here. | practice.js:750 |
| Saved the picture | profile.js:376 |
| … is this tour's song… | road.js:196 |
| Add your own key in Settings to get this song, or choose one from your Songbook | road.js:288, road.js:289 |
| Add a song with chords first; then it's your stage | road.js:582 |
| Pick this tour's song first | road.js:729 |
| This song has no chords to play along with | rounds.js:126 |
| This song has no chord for this stop. Use another song. | rounds.js:129 |
| Get the song first | rounds.js:48 |
| Added … song… | sets.js:167 |
| Set played through · … | sets.js:206 |
| End of "…" | sets.js:207 |
| Cover updated | sets.js:28 |
| Give the set a name | sets.js:463 |
| The address should look like https://tabs-youtube.yourname.workers.dev | settings.js:286 |
| The address must start with https:// | settings.js:293 |
| Type a city first | settings.js:300 |
| Couldn't reach the weather service. Try again when online | settings.js:306 |
| Weather on for | settings.js:314 |
| Weather off | settings.js:319 |
| Paste a key first | settings.js:325, settings.js:332 |
| Key saved | settings.js:327, settings.js:334 |
| Key removed from this phone | settings.js:338, settings.js:342 |
| Problems cleared | settings.js:359 |
| That copy couldn't be read | settings.js:369 |
| Restored …: … song… | settings.js:372 |
| $1,000 in test tips added | settings.js:377 |
| Test tips removed | settings.js:378 |
| That file isn't a Tabs backup | settings.js:386 |
| Imported … song…${bad ? | settings.js:391 |
| Restored "…" | settings.js:418 |
| That link didn't come through whole. Ask for it again | share.js:143 |
| Link copied | share.js:19, share.js:161 |
| This phone can't record the take, so Louie can't hear the guitar. Your voice still works. | sketch.js:178 |
| Split at your breaths: … lines. Drag a marker to move a split. | sketch.js:196 |
| Nothing clear was heard. Hold the phone nearer the guitar and try the line again. | sketch.js:208 |
| Couldn't hear the guitar in that line. The melody's chords stand in. | sketch.js:215 |
| … it is | sketch.js:414 |
| Split there | sketch.js:483 |
| Tap the mic to sing line … again | sketch.js:508 |
| Line … removed | sketch.js:515 |
| Still hearing your chords. One moment… | sketch.js:574 |
| Saved${name ? | sketch.js:655 |
| This sketch's recording isn't on this phone. | sketch.js:708 |
| Your library was restored from its safety copy. | store.js:118 |
| Something went wrong. Your songs are safe. | store.js:142 |
| Diagnostics copied. Paste them into a message. | store.js:179 |
| Couldn't save: the phone's storage for Louie is full. Back up, then remove songs or cover photos you don't need. | store.js:37 |
| Thank you. Louie says so too. | support.js:26 |
| Friend quest done: +… fans | tour.js:40 |
| All six strings in tune | tuner.js:432 |
| Video picked. Press Play to play along. | youtube.js:143, youtube.js:147 |
| That doesn't look like a YouTube link | youtube.js:146 |
| YouTube didn't load. Check your connection, then press Play again. | youtube.js:99 |
