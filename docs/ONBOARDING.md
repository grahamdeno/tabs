# Onboarding: hidden features and how people find them

Started 2026-10-22 (4.39.1) as an audit for Graham; a fresh-install walkthrough was added the same
evening. Keep it current: a release that adds, moves or removes something with no visible button (a tap
on a plain-looking thing, a hold, a swipe, a drag, a setting that changes a screen) updates its row here,
and a release that adds a tip or Show me marks it.

## How to read it

- **Hidden** means a person can use the app for weeks and never learn it is there: no button says it, or
  the button doesn't look tappable.
- **Coverage** is what teaches it today:
  - **Tip**: shown once, by itself, when it's useful (`coachTip` in `coach.js`, or the swipe hint in `library.js`).
  - **Show me**: replays from Settings > Help > Tips & gestures.
  - **Listed**: on Tips & gestures as text only, no Show me.
  - **Dot**: the "new" dot on a Tools row until it's used.
  - **On screen**: a line of text on the page itself says it (Louie's bubble, a hint under a sheet).
  - **None**.
- **Order** under each page is the order to teach them. Across pages, the time-based list below decides
  which comes first: a feature is taught on its page at the moment it pays off, not in a tour up front.

## Built so far

- 4.39.2: the four stale Tips & gestures lines, "1 SONGS".
- 4.85.0: Opening night's first step, Who's playing tonight? (the maker sheet: a genre, man or woman, THAT'S ME; Louie introduces it for a player past Opening night, once, on the Road); Edit your guitarist on the profile card; the look comes from the Road. Painted only (2026-11-23): the maker is genre, man or woman, left-handed and a dice; the selfie, the portrait and the hats are gone. Opening night is six steps now.
- Opening night is nine steps: Who's playing tonight?, Hold the guitar, The open strings, Let me hear you, Your first notes, Tap a chord, Play a verse, Pause and pick up, Your first show. A save from the old six-step list stays on the same step.
- 4.40.0: Opening night (the first five steps of the first session below: mic, chord, verse, pause, first show), Skip (asks first), Replay in Tips & gestures, and the stat bar's VENUE, STREAK and FANS labels until each is tapped once. Not now on the microphone plays Opening night unscored and says so; it never asks again by itself.

## The fresh-install walkthrough (2026-10-22, 4.39.1)

Empty storage, an iPhone-sized screen, Dark, the microphone allowed. Screens in order, what a new person
sees, and what teaches them anything.

| Screen | What a new person sees | What teaches them | Problem |
|---|---|---|---|
| The Road, first launch | Tour 1 "Open chords", the G chord finger dot glowing, Louie's bubble "Let's play your first song" with a Gig: Harbor Lights button | The halo | **Two first steps compete**: Louie says play a song, the glowing dot says learn the G chord |
| | "You can play 0 of your 1 song" | | Starts the player on a zero |
| | Stat bar: a shield with 1, a guitar with 0, a ticket with 0 | Nothing | No labels; nothing says what they are or that they open pages |
| | A pink dot on the tab bar on every screen (on More until Road Ready 04, on Me now) | Nothing | It means "not tuned in the last few hours", but it looks like "something new". It never clears unless you tune |
| Tap the pick | A tag over it already names it ("G chord", 4.75.0); the card: The G chord, a +5 fans chip, Start | The tag and the card | Fine |
| Which lesson opens songs | A small gold badge on a lesson dot, "♪ 2": learning that chord opens 2 of your songs (4.84.0) | Listed (the badge is the teacher) | Fine |
| A chord stop by playing songs | The stop's card: "Or play E in 3 more songs, start to finish (2 of 5)" and a Play button for a song with it (4.83.0); Show complete says "The Road: E chord, 3 of 5 songs" | Listed | Was none before 4.83.0: four songs without the chord moved nothing and nothing said why |
| Reach a merch box | A fret inlay with a dashed gold ring and a "Tap to open" tag (4.82.0); a tap opens it with a POW for 25 fans | The tag | Fine |
| Songbook | The sample song, "Back up your library" with Later and Back up | | **A backup nag on day one** with one sample song |
| Harbor Lights | Chord tip, then "Tap any chord", then "Press play when you're ready" | Tip, Tip, Tip | Works as intended. About this song under the title is never pointed out |
| Play (the Gig) | Count-in, then the song with the crowd and the run on top (4.91.0: no microphone in a show) | The crowd fills as the song goes | Nothing to explain about the mic any more |
| Controls in the Gig | Pause (and in the Road Ready looks the song's title) fade after 3 s of play without a touch; a touch or any key shows them again and that first touch only wakes them, it never pauses (4.60.0) | Road Ready 05: a tip, "Tap anywhere for controls", the first time they hide | Taught once now; Settings > Playing has Keep playing controls on screen for anyone who wants them to stay |
| Song title and chord row | A title too long to fit scrolls as a banner for three loops; tap it to replay. More chords than fit scroll with a faded edge (4.62.0) | Seen, not taught | Replaying the banner by a tap is never taught |
| Tap the Gig | Pauses: the song page comes back as it always is, Play reads Resume, a quiet band on the line you stopped on (4.52.0) | Found by accident | Tap to pause and drag the lines are never taught |
| Tools | Play, Practice and Song tabs at the foot, dots on Practice and Song | Dots | Fine |
| Chord timeline (5.11.0; the only view since 5.17.2, no switcher) | A tap on a part of a line's bar shows the chord's shape | None | Nothing teaches the tap on a bar part yet |
| Unlock all tours (5.17.0) | Settings, Playing: every tour and stop on the Tour opens and plays what it has; nothing is paid, saved or marked known while it is on | Listed | Nothing teaches it; it is for trying the map |
| Coming soon stops (5.17.0) | A tap on a stop with nothing to play yet opens a card that says Coming soon and whether Louie listens for it | The card says so | Taught by the card itself |
| Daily copies and Restore (5.13.0) | Settings, Songbook and backups | Listed | Nothing teaches it; the Library page foot says it |
| Drag across the loop strip (5.13.0) | Practice a section | The strip says "Drag across the part to loop, or tap a section" | Fine |
| Tour | October Tour, a request line asking for Harbor Lights, tonight's setlist | On screen | Good. A lot at once on day one |
| Charts | Nine computer players already scoring, a Battle on day one | On screen | **Day one shows a full league and a rival battle before one song is played** |
| Band | 0 of 27, silhouettes | On screen | The first silhouette read "1 SONGS" (fixed in 4.39.2) |
| Rehearse | Today's lesson and Your changes from a song never played | On screen | Fine, if a little early |
| Me | Rows: Charts and duets, Merch table, Tuner, Support Louie; a Settings gear at the top right (Road Ready 04; the More sheet is gone) | | The Songbook is a tab now, so nothing hides in a sheet |
| Your profile | Garage, level 1, 0 of 25 badges | On screen | Fine |
| Merch table | Louie: "Play a few shows and come back. The fans pay for all of this." | On screen | **Good model**: Louie explains the page in one line. Every new page should have this |
| Map | Rivals' corners, "Plant your flag on a real map", "Pull up for your scene" | On screen | Fine |
| Settings | Keys: AI off, Apple Music off, Language practice not picked | | Nothing anywhere tells a new person what the AI key or Apple Music would add |
| Search | The search list tip | Tip | Works |

## Setup steps nobody is walked through

These come before any feature, and they matter more than any gesture.

| # | Step | Why it matters | Today | Suggest |
|---|---|---|---|---|
| 1 | Add to Home Screen | On an iPhone, Safari can clear a website's saved data after about a week without a visit. Installed to the Home Screen, it keeps it. Songs, streak and fans are at stake | Nothing (`road.js` knows when it's installed) | In the browser only: one card from Louie on the Road on the second visit, with the three taps for Safari. Never shown once installed |
| 2 | The microphone | The Gig, the tuner, lessons, Play together and Sing it all need it | The system prompt arrives cold | Louie asks first, once, before the first Gig or lesson: "I listen for your strums to score the show. Nothing is recorded or sent." Then the system prompt |
| 3 | Backups | Everything is on the phone only | A Songbook card from day one | Wait until there are a few songs of your own or a week of play, then ask once with the reason |
| 4 | The AI key | About a third of the app is hidden without it (Get the song, Play next, Make it easier, Scan a page, language practice, Spark tone) | Nothing outside Settings > Keys | One line where the gap shows: "Nothing found" in search, and an empty Play next: "With an AI key, The Road can find songs and chords for you. Settings > Keys" |
| 5 | Apple Music | Play with the recording, follow along line by line, cover requests | Settings row | Mention once on About this song when a recording is linked |
| 5b | YouTube play-along (4.96.0) | Play with the song's video without Apple Music | Listed: About this song's YouTube video row ("Play along without Apple Music"); Settings > YouTube | Fine as is: the row says what it does where you'd look |

## Across the app: first session, first week, first month

One order for the whole app. Each line names where it is taught and what triggers it. Nothing more than
one new tip in a session after the first; the app already records what's been used (`settings.used`), so
anything a person found on their own is skipped.

### First session (the tutorial leg, minutes 0 to 10)

1. Tap the glowing dot (the halo already invites it).
2. Tap a chord to see its shape (Harbor Lights, existing tip).
3. The microphone, asked by Louie first.
4. Press Play; strum on the changes (Louie, before the count-in).
5. Tap to pause; tap a line to start from it.
6. Finish the song: the first streak night, first fans.
7. The stat bar: tap the streak (it rocks) to see Your profile.

### First week

1. Add to Home Screen (second visit, browser only).
2. Add your own song: Paste a song, search, Get the song (with a key).
3. About this song from the title (first song with a cover).
4. The Tools tabs (first open).
5. Swipe left to delete, right to favorite (Songbook, existing swipe hint plus the right side).
6. Fans open the Merch table (first time fans reach 100, the price of Second take).
7. Tune up (first lesson that listens, or the Tuner row on Me).
8. Today's lesson in Rehearse (after the first leg).
9. Backups (a few songs of your own, or day 7).

### First month

1. The venue opens the Map (after about 5 songs played through).
2. Tour's request line and tonight's setlist (first visit to Tour after the tutorial leg).
3. Charts and the rival battle (after the first Gig).
4. Song duels (the Challenge button after a good show; Charts' Friends list).
5. Practice mode, Practice a section, Build up (when a song is first marked Learning).
6. Sets and Play set (when there are 8 songs).
7. Play together (the Song tab; when a friend's link first opens).
8. The pedal and Space (the first key or pedal press).
9. The pull down to go back, the set dial, the letter index (Show me only).
10. Language practice, Spark tone, Make it easier (their dots in Tools).
11. (Wait for me went with the listening in 4.91.0.)

## What stands out

1. **The first screen has two first steps.** Louie says play Harbor Lights; the glowing dot says learn G.
   The tutorial leg fixes this: the first pick *is* playing the sample song.
2. **The Gig has no tips at all.** Play opens the Gig for almost every song (4.1.0), but the pause,
   line and section tips only fire in the plain sheet (practice, tabs, Play together). (4.50.0 to 4.53.0 retired Now and
   Next, Back a line and Sheet; the show and the plain sheet are now one page.)
   The mic pill says it is listening, but not why.
3. **Everything opens on day one.** Tour, a full chart of rivals with a battle, 27 band silhouettes, the
   Merch table. Each page is good; all six at once before a single song is a lot.
4. **The stat bar is three hidden doors.** Venue opens the Map, fans open the Merch table, the streak
   opens Your profile. No labels and nothing says they're buttons; two of those pages have no other door
   from the Road.
5. **The setup steps** (Home Screen, microphone, backups, AI key) aren't explained anywhere.
6. **Two dots that mean different things.** The pink dot on Me means "tune up", the Tools dots mean
   "new". The Me dot is lit most of the time, so people learn to ignore dots.
7. **Tips & gestures was out of date in four places** (fixed in 4.39.2):
   - "Key: − and + in the bar": the key moved to About this song's Key tile and its dial (4.31.0).
   - "Now and Next ... turn it on with the fretboard below": it's a switch in Tools > Play now (4.32.0).
   - "Drag the song map (Settings > Chord diagrams > Song map)": there's no such setting.
   - "Tools, then Speed: sweep around the corner": Speed is a − / + stepper now; only tapping the value opens the dial.
8. **Covered well**: tap a chord, press Play, the Songbook swipe, the search invite, tap tempo, the tuner
   meter, the Tools dots, and Louie's one-line explanation on the Merch table.

## Better than tips

- **The tutorial leg.** The first leg of the Road teaches by doing; each pick is one thing, Louie says
  one line, and finishing it is the reward. Mockup: Design canvas, row "Onboarding: the tutorial leg" (seven boards, 2026-10-22).
- **Look tappable before teaching.** A small arrow on the stat bar's three items, a play badge on the
  song cover. A permanent cue beats a tip people dismiss.
- **Louie explains every page once.** The Merch table already does it: one bubble on a first visit
  says what the page is for. Tour, Charts, Band and Rehearse should do the same (Charts and Band are rows on Me now).
- **Pages light up as they're earned (an option for Graham).** Tour after the tutorial leg, Charts after
  the first scored Gig, Band when Lola joins. The tab (now the row on Me) shows locked with one line ("Plays after your first
  show") instead of a full page of zeros.
- **One meaning per dot.** "New" stays a dot; "tune up" is the tuner's own mark on its row on Me, and on the Me tab (Road Ready 04; it was on the More tab).

## By page, in the order to teach them

### The Road (home) and the stat bar

Road Ready (step 02, 2026-11-17): in the Light and Dark looks the stat bar is a header strip. Its controls say what
they are in words (the venue plate with "Show 4 of 6" and the next venue, "Fans" or "5-day streak", "Tips",
"TONIGHT"), so rows 2 to 4 are only hidden in Green Room and Headliner, which keep the stat bar. The book button
(Rehearse) is gone from the Road Ready header: Rehearse is a tab. The tuner is not on the Road: you find it on the Tuner row on Me
and on the song screen, where you play.

| # | Hidden feature | How you do it | Coverage | Why here in the order |
|---|---|---|---|---|
| 1 | Tap a stop for its card (Start, Play again) | Tap a stop; tap again or elsewhere to close | None (the halo invites it; Road Ready: the glowing trapezoid and its callout) | The first thing a new player must do. If the halo isn't enough on a phone, a one-time "Tap the glowing dot" from Louie |
| 2 | The streak opens Your profile | Tap the guitar in the stat bar (Road Ready: the Fans pill, which shows the streak) | None (Road Ready: labelled) | Right after the first song played through, when the streak first lights |
| 3 | Tips open the Merch table | Tap the tips (Road Ready: the Tips pill) | None (Road Ready: labelled) | When tips first reach the price of the cheapest thing (Rain check) |
| 4 | The venue opens the Map | Tap the venue (Road Ready: the venue plate) | None | After the first few songs, when there are hexagons to see |
| 5 | Other songs that fit (headline) | Tap a headline pick, then Other songs that fit | None (it's on the card) | Visible once the card is open; no tip needed |

### Song page (paused)

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | Tap a chord to see how it's played | Tap any chord or a chord chip | A line under the song's header (5.22.1: "Tap a chord to see how to play it."), Show me | First song, first minute. The shape shows in a card above Play (4.50.0) |
| 2 | Press Play | The Play button | A line under the song's header (5.22.1: "Press Play when you are ready.") | Right after the chord. Keep |
| 3 | The title opens About this song (cover, preview, key, recording) | Tap the cover or "about this song" | None | Big value (key dial, recording, With the band) and it doesn't look like a button. First time a song has a cover |
| 4 | Tap a line to start from it | Tap a line while paused | Tip, Show me (plain sheet only) | After the first pause |
| 5 | Tap the title bar to go back to the top | Tap the title bar | Listed | Low value; leave it listed |
| 6 | Pull down at the top to go back to the Songbook | Pull past "Release for Songbook" | Show me (one hand) | A habit people form only after the back button; teach after a few songs |
| 6b | Back from anywhere in a song (4.42.2) | Scroll up a little: the slim bar with Back and the title shows | None (it appears by itself) | Visible as soon as you scroll up; no tip needed |
| 6c | The beat while a song plays (4.43.0; 4.69.0 Off, Bass drum or Metronome), volume up to 150% | The beat button above Play in the corner, or Tools > Play > Beat | None (it shows by itself while playing) | Visible while playing; a tip the first time the band plays would help |
| 7 | Set dial: hold "4 of 9" | Hold and sweep | Show me | Only in a set; teach on the first song opened from a set |
| 8 | Bluetooth pedals and Space | Left plays/pauses, right goes to the next section | Listed | Only for pedal owners; leave listed, maybe a toast the first time a key or pedal press is seen |

### The Gig (Play)

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | The show counts the changes you play through (4.91.0: no listening) and the crowd gets up as the song goes | Play the song | Visible: the crowd and the run | Before the first show Louie says "The crowd gets on its feet as you play through the song" |
| 2 | Tap to pause (twice on stage) | Tap the screen | None in the Gig (the tip is plain-sheet only) | First show, a few seconds in, as the pause tip already does elsewhere |
| 3 | Drag the song to move it (4.51.0: the song page itself scrolls under the show) | Drag | None | First pause in a Gig |
| 4 | Song stars (4.91.0): the whole song at full speed without pausing makes it Gig-ready | Play it through, no pausing | Show complete says what the next star needs; the song page shows the stars | No tip needed |
| 5 | Tap a section on the page's rail to go there (4.53.0; the thin bar over the stage went in 4.54.0) | Tap the rail | None | The changes it jumps over don't count; a tip after the first show would do |
| 6 | Encore doubles the bonus fans | The Encore button at the end | Visible | No tip needed |
| 7 | Song duels (retired from the Gig in 4.91.0; coming back as switch duels) | Charts | Charts says so | None |
| 8 | Get the controls back once they hide (Road Ready 05) | Tap anywhere, or press any key (Space plays and pauses) | Tip: a cream frame with Louie beside it, "Tap anywhere for controls" (`used.playHint`) | The first time the controls hide in a show; it goes on the first tap or key and never shows again. Keep playing controls on screen (Settings > Playing) stops them hiding at all |
| 9 | Louie's count-in (4.56.0): a big number with Louie on each beat, the first chord and the strum | Nothing to do | Visible | Teaches itself; no tip |

Achievement callouts (4.44.0) teach themselves: they appear when something is earned and point to nothing hidden, so they need no tip.

### Plain sheet (practice, tabs, Play together)

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | Tap anywhere to pause; scroll by hand and it carries on | Tap | Tip, Show me | Keep |
| 2 | Tap a line to start from it | Tap while paused | Tip, Show me | Keep |
| 3 | Drag the song map to jump sections | Drag the rail on the right | Tip, Show me | Keep (fix the stale Settings path in its text) |
| 3b | (Gone in 4.55.0) the coloured section chips under the title, and the thin bar over the stage | – | – | Removed: they added little. The rail on the right still jumps to a section |
| 4 | Practice a section: tap the first and last line | Two taps | Listed | The first time Practice a section is chosen, say it there |
| 5 | (Now and Next, retired in 4.50.0) | | | The tip, Show me and Tools switch are gone |
| 6 | Count-in only from the top | Automatic | Listed | Leave listed |

### Tools sheet

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | Three tabs at the foot, last one remembered | Tap Play / Practice / Song | None | First open; the tabs are visible but people may not look down. A one-time point at the tabs |
| 2 | Speed: tap the value for the dial | Tap the number between − and + | Show me (stale text) | After the first few songs |
| 3 | Make it easier, Spark tone, Share, Tuner, Practice, Metronome | Rows | Dot | Keep the dots |
| 4 | Practice mode switch (a learning song opens in it) | Tools > Practice | None | When a song is first marked Learning |

### Songbook and search

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | Search does more: a lyric, paste a sheet, paste a link | Tap the search bar | Tip (invite and list), Show me | Keep |
| 2 | Swipe left to delete, long swipe deletes, Undo | Swipe | Tip (a row slides once) | Keep |
| 3 | Swipe right to favorite | Swipe | None | Add to the swipe hint: slide one way, then the other |
| 4 | The Today strip pages sideways | Swipe it or tap a dot | None (the dots hint) | When it first has two or more cards |
| 5 | Paste a song reads the clipboard | The big button when search opens | Visible | No tip |
| 6 | The letter index | Drag down the right edge | None | Only with a long list (30+ songs); a one-time tip then |
| 7 | Return opens the top match | Keyboard Return | Listed | Leave listed |
| 8 | Tabs only lives in the sort menu | Sort menu | None | Only for tab users; leave it |
| 9 | Recently deleted keeps 30 days | Settings | Listed (Undo toast says Undo) | Leave listed |

### Adding and editing a song

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 0 | One search finds and adds (4.48.0): Songbook and "Search or add a song" are labelled buttons on the Road; the search screen lists Played lately and the ways to add before you type | The Road's two buttons, the Songbook bar | On screen | Visible; no tip needed |
| 0b | From Apple Music (4.49.0): what you listened to lately, in a sheet, with a button to add each one | The row under Paste, Scan, Sing it, Ideas | On screen (Apple Music on) | Visible; no tip needed |
| 1 | Paste or type, chords turn copper | The pad | Tip | Keep |
| 2 | Tap a chord to change it, a word adds one on it (after any already there), + before and after the words (4.64.0, 4.65.3); Chords adds a row of chords alone | Tap a chip, a +, a word, Chords | Listed (Tips & gestures) | First edit of an existing song; this is the main way to fix a chart |
| 2c | Drag a chord left or right over the words to put it on a different letter | Drag a chord chip in Edit; during a song, Tools, Play, Adjust chords (off until you turn it on), then drag the chord or its glass bar | Listed | Hidden drag; listed so it can be found |
| 2d | Move a chord to the next or previous word without dragging (5.22.3) | Tap a chord chip in Edit: Move left, Move right in its sheet | Visible in the sheet | No tip |
| 2b | Line up from the chord sites (4.65.0, AI key): any song, even one you edited, with Undo | Edit's button above the sheet | On screen | Visible; no tip needed |
| 3 | Tap tempo | Tap along | Tip, Show me | Keep |
| 4 | Sing it (4.74.0): tap and sing a whole take, split into lines at your breaths; hold to sing one line | Tap or hold the pad | Listed (and Louie's steps on the screen say it) | The screen's own steps cover it |
| 4b | Sing it: drag a split, tap the melody to split, a line's options (other ways to play it, Hear it, Sing again, Words, Join with next, Remove) | Drag, tap, the dots on a line | Listed (and the hint under the melody) | The hint under the melody covers it |
| 4c | Your song: hear your voice with the chords strummed, Simple, Folk or Ballad; your first song gives +50 fans and the Songwriter badge | Hear the song | On screen | Visible; no tip needed |

### Rehearse and lessons

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | Today's lesson takes about four minutes, 40 XP for all three | The card | Visible | No tip |
| 2 | Drill a change; Drill all | Buttons in Your changes | Visible | No tip |
| 3 | A lesson listens to each string | Start listening | The lesson says it | Keep |
| 4 | What I hear | Tile | None | The tile name doesn't say what it does; a line under it would do |

### Tuner

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | The meter: green and centred | Watch | Tip, Show me | Keep |
| 2 | Tap a key to hear that string | Tap a tuning key | Listed | First open, after the meter tip |
| 3 | Instrument, tuning, Guided and Chromatic in the top menu | Tap the pill | None | Visible enough; leave it |

### Tour, Map, Charts, Band, Merch, Profile

| # | Page | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|---|
| 1 | Map | Pull the sheet up for your scene this week | Drag the sheet up | On screen ("Pull up for your scene") | Fine as is |
| 2 | Profile | Tap a passport stamp for its diagram | Tap | None | First visit to the passport |
| 3 | Band | Tap a friend to hear them say something | Tap a card | None | When the second friend joins |
| 4 | Merch | Try it on before buying a finish | The Try it on button | Visible; Louie explains the page | No tip |
| 5 | Charts | Who moves up and down on Monday | Read the chart | Visible | No tip |
| 6 | Map | Rivals are simulated; Forget my spot | Info button | Visible | No tip |
| 7 | Profile | Edit your guitarist: genre, man or woman, left-handed, dice | The Edit your guitarist button on the player card | Visible; the first step of Opening night (or a one-time Road sheet) shows the same picker | No tip. The maker's first screen says the rest is on Your profile |
| 8 | Profile | Your look follows the venue; patches are earned (a leg headlined, badges), up to five worn | Nothing to do: it changes by itself; pick the patches in the maker | None | No tip; it's a surprise when the first jacket arrives at the Coffeehouse |
| 9 | Merch | Gear, backdrops and looks (hats were removed 2026-11-23) | The Merch table tabs | Visible | No tip |

### Language practice

| # | Hidden feature | How you do it | Coverage | Why here |
|---|---|---|---|---|
| 1 | Tap a word for its card (meaning, gender, voice) | Tap a translated word | None | The first time a translation shows; this is the main way to learn from it |
| 2 | Levels from a few nouns to fluent | The level control | Visible | No tip |

### Pages the first audit skipped

| # | Page | Hidden feature | How you do it | Coverage | When to teach |
|---|---|---|---|---|---|
| 1 | About this song | With the band or With the recording, saved per song | The When you press Play rows | None | First song with a linked recording |
| 2 | About this song | Match it, Timing, Change recording | Rows in the sheet | Shown only when the recording doesn't match | Fine as is |
| 3 | Get the song | Swiping it away keeps it; the "is ready" bar brings it back | Swipe down, tap the bar | None | The first time it's put aside: a toast "Kept. Tap the bar to bring it back" |
| 4 | Play next | The cover plays a 30-second preview; Learn opens the new chord's lesson | Tap the cover, Learn | None | First open |
| 4b | Song tour (5.9.0, rounds 5.10.0) | The Tour gets a Song tour neck after a finished skill tour: Louie picks a song, Swap picks another, Get it saves it, then short play-along rounds on a highway (strum on each beat for your chord, rest for the others; Louie listens for the chord), a chord lesson before the first round that needs it, and a headline that plays the whole song | Tour tab, tap the stop | The stop card says it | The first time a skill tour is finished |
| 4c | A piece of the tour's song (5.18.0, Release B) | Every stop in Tours 1 to 4 that has no chord lesson (Tour 1's second shape, Down-ups, the folk pattern, Keep the hand moving) and each headline is a round of the tour's song: you pick the song (the Songbook, Louie's pick, or one you choose, simplified when needed with "See the real chart"), play it on the neck, and the headline passes at 0.8x or faster (1.0x makes the song Solid) and earns the tour's guitar. Tour 1 asks once whether you have a capo | The stop's card on the Tour | Listed; the card says what to do | Replaces the song tour rows (4b), which are no longer drawn; the old song tours map onto Tours 3 and 4 |
| 5 | Sets | Play set; Next up waits for a tuning change | Sets button, Play set | Listed | When there are 8 songs |
| 6 | Play together | Both phones listen for one clap | Song tab > Play together | The sheet says it | Fine as is |
| 7 | Merch | Rain check works on its own when you miss a night | Buy it | The buy toast says it | Fine as is |
| 8 | Profile | Share your card makes a picture | The button | Visible | No tip |
| 9 | Me | Charts, the Merch table, the Tuner and Support Louie are rows on Me; Settings is the gear (Road Ready 04) | Me > the row, or the gear | Visible | No tip |

## Suggested releases (for Graham to choose)

1. **Patch (4.39.2, done):** the four stale Tips & gestures lines, "1 SONGS" on the Band page.
2. **The tutorial leg (4.40.0, done as Opening night)**: the first leg of the Road as onboarding, with
   Louie asking for the microphone and explaining the Gig; the stat bar's labels came with it.
3. **Setup steps:** Add to Home Screen card, backup timing, the AI key line where its gap shows.
4. **Louie's one line on each page** and the stat bar arrows.
5. **Pages light up as earned**, if Graham wants it.
6. The rest stays on Tips & gestures.

## Road Ready 04: where things moved

The tab bar has five tabs: Road, Songbook, Rehearse, Tour and Me. The More sheet is gone from the bar. No tip taught More, so no tip text changed; these pointers did.

| Was | Now |
|---|---|
| Tab: Charts | Me > Charts and duets (`#/charts` still works; its back button returns to Me) |
| More > Settings | The gear at the top right of Me (`#/settings`; back returns to Me) |
| More > Tuner and its pink dot | Me > Tuner, and the dot on the Me tab. The tuner is still on the song screen. No Tune button on the Road |
| More > Songbook | The Songbook tab (`#/library`) |
| More > Support Louie | Me > Support Louie |
| Merch table (from your tips in the stat bar) | Also Me > Merch table |
| Settings copy "Map (in More)" | "Map (open it from your venue on Me)" |
