# My Collection Tracker

A tracker for mystery-box collectibles, built for a six-year-old chasing the
Star Wars Doorables Galaxy Peek sets.

**Live:** https://michaelens.github.io/collect/

Add it to a home screen and it works like an app — including in a shop aisle
with no signal, which is exactly where you need to know whether you already
have Boba Fett.

## What it does

- **Tap a figure to mark it found.** Found and missing differ by colour,
  border, brightness *and* a tick, so the difference survives a colourblind eye
  and a sunlit screen.
- **Counts spares**, because the point of spares is trading them.
- **Photograph your own figures.** The picture on the card becomes the one you
  took (see below for why).
- **Pictures for the ones you have not found yet**, optionally, seeded privately
  into your own family's store — because those are the ones you need to
  recognise in a shop, and the ones you cannot photograph.
- **Type a capsule's code and see what is inside it, before you open it.** The
  headline feature, and the one worth having in a shop.
- **Look up any figure by name** on the home screen to see every series they
  appear in, their rarity, and whether you already have them.
- **Write down the capsule codes you find**, for batches nobody has recorded yet.
- **Work out which capsule to buy next**, ranked by how many figures it would
  add. One card per capsule, listing every code it is sold under.
- **Progress bar and a celebration** when a set is finished.
- Everything is saved on the device, and stays there unless you deliberately
  switch sharing on.
- **Ask Alexa what Joe still needs or what a package code contains.** On an
  Echo Show, the same skill also displays a touchable checklist and optional
  progress widget. It uses the same four-word sharing code as the PWA, with no
  second sharing model. See [`alexa/README.md`](alexa/README.md).

## Telling what is in a capsule before you buy it

There is a short code on every package. Star Wars capsules mould it into the
plastic on the **bottom** — a letter and some numbers, like `A001`. Small Stars
prints the identifying number after the production text on the bottom of the
backing card. Type it in and the app names the figures inside, and says how many
of them you still need.

For codes with a letter at the front, that letter is the **batch**. Each batch
has its own numbering, so `A001` and `L002` are different capsules from
different production runs. That is genuinely why an unknown code shows up
occasionally: it is from a batch nobody has written down yet, not a bug.

**2,130 codes ship with the app**, across seventeen sets. These counts cover
agreed mappings; codes with alternative reported contents are listed separately.

| Set | Codes | Batches | Figures covered |
| --- | --- | --- | --- |
| Galaxy Peek Series 1 | 276 | 19 (#–TL) | 25 of 25 |
| Galaxy Peek Series 2 | 198 | 13 (A–TL) | 25 of 25 |
| Galaxy Peek Series 3 | 49 | 5 (A–TL) | 25 of 25 |
| Galaxy Peek Series 4 | 72 | 2 | 25 of 25 |
| Galaxy Peek Series 5 | 66 | 2 | 25 of 25 |
| Galactic Cruisers Series 1 | 127 | 17 (A–MO) | 10 of 10 |
| Galactic Cruisers Series 2 | 40 | 5 (A–TL) | 10 of 10 |
| Galactic Cruisers Series 3 | — | — | checklist only |
| Squish Squadron Series 1 | 58 | 5 (A–E) | 35 of 35 |
| Squish Squadron Series 2 | 71 | 2 | 35 of 35 |
| Grogu Mini Capsule | 1 | 2 (C, TL) | 2 of 12, including alternatives |
| Grogu Moments | 40 | 6 (A–F) | 8 of 8 |
| Toy Story | 156 | 2 | 15 of 15 |
| Small Stars Series 1 | 8 | — | 8 of 8 |
| Small Stars Series 2 | 8 | — | 8 of 8 |
| Small Stars Series 3 | 8 | — | 8 of 8 |
| Series 16: Ticket to Fun | 952 | 18 | 50 of 50 |

Not every set holds four figures. A Cruisers pack holds one, a Grogu Moments
box holds one scene, a Toy Story bag holds three and a Squish Squadron bag
holds five. A Small Stars backpack holds one figure. The app takes the number
from the data rather than assuming.

Where collectors reported alternatives for a code — 172 of them — the app shows **every**
version reported rather than quietly picking one.

Ticket to Fun's H batch was refreshed from the public community sheet on
November 15, 2026: it now covers 76 codes (65 agreed and 11 with alternatives).
Five are newly recorded here: `H010`, `H038`, `H048`, `H052` and `H066`.
Eight existing H codes gained Multi reports as well. Mini and Multi packs can
reuse a code, so alternatives are not always a disagreement about the same
package; match the two/three-figure Mini or five-to-seven-figure Multi contents
to the package in hand. Existing reports and figure IDs are retained, so this
update does not change found marks or spares.

The same day's full-source refresh adds **185 more package codes**: 172 in
Ticket to Fun's other batches, three in Galaxy Peek Series 5, one in Galactic
Cruisers Series 1, seven in Grogu Moments and two in Grogu Mini Capsule.
Ticket to Fun also retains new contents reports for 26 existing codes.
Grogu Mini's `TL001` names Anzellan Hug; `C017` has conflicting reports for
Anzellan Hug and Macaron Cookie. Grogu Moments `C011` similarly has Classroom
and Droids reports. Those alternatives stay explicit. Only two of the twelve
Grogu Mini figures have recorded codes; the other ten retain their checklist
entries and a visible partial-coverage note. Two Toy Story submissions, `035`
and `42`, omit the batch letter and are not assigned an invented one. No
additional Small Stars mapping was sufficiently verified to add.

Open a figure's card and it also works the other way round: it lists **every**
capsule known to contain that figure, grouped by batch. No truncation. One
figure appears in 48 different capsules across 12 batches, and all 48 are
shown — a capped list quietly answers "no" for the codes it hides, which is the
opposite of useful when it is being checked against a capsule in hand.
Alternative reports are included here too, marked with **?**, and explained
as possibilities rather than a guarantee.

### An earlier version of this README was wrong about this

It used to say the app deliberately would not map codes to figures, because
"the codes change between batches". That was half a true fact acted on badly.
The codes do vary by batch, but the community has mapped the batches, which is
why a collector using those sheets finds they essentially always work. Refusing
to ship them was overcaution, and it cost the app its most useful feature.

The data comes from the code spreadsheet kept by **@FuzzyLuzzi** and the Disney
Doorables collectors, linked from the Doorables wiki. `tools/build_codes.cjs`
rebuilds `sets/codes-*.json` from a fresh download of it; the sheet itself is
not copied into this repo.

## The thing this app still refuses to do

**It does not show official product photos.** There is no legal, free way for a
private individual to put Just Play or Disney product images into a third-party
app — not by bundling them, not by hot-linking a retailer. Amazon, Target and
Walmart all prohibit hot-linking and gate their image APIs behind approved
affiliate accounts. So instead the app links out to the official page, and lets
the child photograph the figures he actually owns. That is legally clean, and
a shelf of his own photos is better than a borrowed catalogue anyway.

**Fan art does not solve this either**, which is worth writing down because it
looks like it should. A Creative Commons licence on a drawing of Darth Vader
covers only the artist's own brushwork; it cannot grant rights in Lucasfilm's
character design, which is the entire reason anyone would want the picture.
Under 17 U.S.C. § 103(b) and the US Copyright Office's Circular 14, copyright
in a derivative work reaches only what the later author added. Creative Commons
says the same thing in its own FAQ: *"the CC license only applies to the rights
you have in the work"*. Uploading such a drawing to a CC0 site does not launder
it. Nothing Star Wars enters the public domain until the 2070s.

Character **names** are fine: names are not copyrightable (37 CFR § 202.1(a)),
and listing them to identify actual toys is textbook nominative trademark fair
use. The app carries an unaffiliated-with-Lucasfilm notice to keep that clear.

### What a family may still do privately

None of the above is about pictures existing. It is about **publishing** them.

So there is one path the app does support: a family can seed its *own* pictures
into its *own* sync store, under its own family code, with
`tools/seed_catalogue.cjs`. Those never enter this repository, are never served
from the site, and are readable only by someone holding the four words. That is
the difference between putting artwork on the public internet and keeping a copy
at home, and it is why the tool is a separate manual step rather than part of
the build.

The reason to want this is narrow and real: he can only photograph figures he
already has, so **the ones he has not found yet are exactly the ones with no
picture** — and those are the ones he needs to recognise in a shop. A seeded
picture fills that gap until his own photo replaces it.

Two limits are deliberate. The seeding tool never fetches anything itself; it
uploads a folder you assembled and are entitled to use. And `.gitignore` blocks
the staging folders, because the failure that matters is not a bad decision but
an absent-minded `git add`.

By default, the folder is the complete catalogue: pictures previously uploaded
but no longer present are removed. Use `--keep-existing` when adding a partial
folder, such as a newly released series, so unrelated catalogue pictures remain:

```powershell
$env:COLLECT_FAMILY_CODE = "four words here"
node tools/seed_catalogue.cjs .\catalogue-pics --keep-existing
```

## How trustworthy is the data?

Series 1 and 2 were built from the Disney Doorables community wiki, HobbyDB and
Coleka. Series 3, 4 and 5 came from the code spreadsheet. The two were then
compared: **for all 50 figures across Series 1 and 2, every name, rarity tier
and bag number agreed exactly** — two independent sources, no conflicts. That
is why the later three are trusted from the sheet alone.

Just Play never published a checklist online and has taken several of its own
product pages down, so there is no official source left to check against. The
app says so, on screen, under the progress bar.

The Toy Story 5 Small Stars rosters were transcribed from Mattel's printed
display checklists and complete-collection videos. Series 1 uses blue
backpacks, Series 2 green, and Series 3 purple. Collector code guides cover all
eight figures in each wave. All three remain marked unverified because Mattel's
product page describes the line but does not publish the wave rosters or codes.

Where something is *not* confirmed, the app says that too, in the same place:

- **Series 4 may have 50 figures in two waves.** Just Play's own description
  says 50 while shops list 25. The app ships the 25 that have recorded codes
  and says the rest may exist.
- **Series 5 rarities are unofficial.** Just Play had not published the rarity
  sheet, and collectors disagree.

Two entries — the two Anakin Skywalkers in Series 2 — are marked with a **?**
because the words distinguishing them come from collectors rather than from the
box.

One specific trap is worth recording: several AI search summaries confidently
list Greedo, BB-8, Hera Syndulla and Chopper as the Series 2 ultra-rares. They
are the **Series 1** ultra-rares. There is a test that fails if they ever
appear in the Series 2 file.

## Keeping up with new codes and new series

The data comes from a fan-maintained spreadsheet and a wiki. Both move.

**The spreadsheet this app was built from was withdrawn and began returning
404, and nothing noticed** — the pipeline could not be re-run, and the app was
still offering that dead URL to people as its source. That is what
`tools/scan_sources.cjs` is for. A GitHub Action
(`.github/workflows/watch-sources.yml`) runs it weekly and opens a single issue
when there is something to know, updating that same issue rather than opening a
new one each week. You can also run it by hand:

```powershell
node tools/scan_sources.cjs              # check the live sources
node tools/scan_sources.cjs --offline    # skip the network
node tools/scan_sources.cjs --csv f.csv  # check a sheet you already have
```

It grades what it finds by what it would cost you:

| Grade | Meaning |
|---|---|
| `SAFE TO ADD` | new codes, figures or a new series — nothing already ticked is affected |
| `NEEDS A DECISION` | applying it would change an id progress is stored against |
| `SOURCE UNREACHABLE` | a link the app ships is dead, so the data cannot be confirmed |
| `FOR INFORMATION` | a source refused an automated request; probably bot protection |

**It never writes to `sets/`.** Rosters are community guesswork, and a job that
quietly rewrote a child's checklist from a page that changed overnight is the
worst thing this repository could contain. It reports; you decide. There is a
test that fails if it ever gains the ability to write.

### Applying an update without losing progress

Progress is stored as `collect.progress.<setId>` → `{ <figureId>: entry }`, in
the browser and in the shared store. **An id is not an implementation detail —
it is the thing remembering that a figure was found.** Adding ids is free: an
unknown id simply reads as not-yet-found, and the sync merge takes the union of
both sides so nothing is dropped. Renaming or removing one orphans a tick.

`tools/build_codes.cjs` carries existing ids across **by name**, so a figure
respelled in the sheet mints a fresh id and abandons the old one silently.
`sets/ids.lock.json` is the seatbelt:

```powershell
curl -L -o codes.csv "<the csv url in tools/build_codes.cjs>"
node tools/build_codes.cjs codes.csv
node tools/build_sets.cjs
node tools/lock_ids.cjs          # refuses if a tick would be orphaned
node --test "tests/*.test.mjs"
```

If `lock_ids` complains, **stop**. Keep the old id on the renamed figure rather
than reslugging it, then run `node tools/lock_ids.cjs --write` to record
genuinely new ids.

A new *series* is always a code change, not just data: raise `SERIES_COUNT` in
`tools/build_codes.cjs` and add a `META` entry — capsule description, item
number, release date — in `tools/build_sets.cjs`.

## Which capsule to buy next

`hunt.html` answers the question that actually gets asked in a shop. You cannot
buy a figure, only a sealed capsule, so it ranks *capsules* by how many figures
he still needs — and it reads the same localStorage and IndexedDB the app
writes, so there is nothing to export or keep in step. It never writes progress;
ticking lives in the app.

**One card per capsule, not per code.** The same contents are sold under many
codes: Series 1 has **276 codes but only 21 distinct capsules**, and one set of
four figures carries 18 different codes. They do not sort together either — `1`
and `A001` hold the same four figures and sat sixteen rows apart — so the same
capsule kept reappearing down the list looking like a new find, and the top-40
cut could fill with repeats of something already rejected.

Every code is listed on the card, never a "+3 more". The list is the
instruction: he is at a shelf checking whether the code in his hand is one of
these, and a hidden one is a capsule put back for no reason.

Merging is by exact contents **within a series**. Across series would be wrong —
a Series 1 capsule and a Series 3 capsule are different products that happen to
share figure ids. A capsule holding two of the same figure stays distinct from
one holding a single copy.

## Adding another collection

Drop a JSON file into `sets/` and name it in `sets/index.json`. No code
changes. `sets/FORMAT.json` documents every field, and `tests/sets.test.mjs`
enforces it — including the honesty rules: a set must say where its roster came
from, a shipped code mapping must carry its provenance and must name four real
figures from its own set, a disputed code must keep every version reported
rather than picking one, and a set must not claim to be verified while
containing unconfirmed entries.

```
index.html              one page: picker, grid, finder, figure card
app.js                  storage, photos, code lookup, rendering
sets/                   one file per collection, plus codes-*.json
tools/build_codes.cjs   rebuilds the code files from the community sheet
tools/build_sets.cjs    rebuilds the set files and the index
tools/make_icons.py     regenerates the home screen icons
```

Progress lives in `localStorage`; photos live in IndexedDB, shrunk to 480px
first — a few full-size phone photos would blow the quota and start throwing,
taking the progress data down with them.

## Sharing a collection between devices

Optional, off until switched on, and the app is fully usable without it.

One **family code** — four words like `comet-ewok-brave-moon` — identifies a
collection. There is no account and no password, because the person using this
is six. He can read four words off a sticky note once; he cannot manage a login.

Turn it on, and the code appears. Type it on a second device and the two keep
each other up to date: found marks, spares, codes he has written down, and his
photos.

### What it costs

Nothing. It runs on a Cloudflare Worker with a KV namespace, and a family's
whole collection is about 12KB of progress plus a few tens of KB per photo —
comfortably inside the free tier.

Workers KV allows 1,000 writes a day but 100,000 reads, so the design spends
reads instead of writes: a push whose merged result matches what is stored
costs a read and nothing else, photos are written only when their hash changes,
and the client waits for a lull before pushing at all. Rate limiting uses the
Workers rate limiting binding rather than a KV counter, which would have spent
the budget it exists to protect.

### Not losing a child's collection

The merge lives only on the server, in `worker/src/merge.js`, so two devices
can never disagree about what merging means. Two rules carry it:

- **The key set is the union of both sides.** Absence is never a delete
  instruction. A reinstalled device pushes `{}` and gets the whole collection
  back rather than erasing it — the disaster this design exists to prevent, and
  the case both test suites check explicitly.
- **Newest wins per figure**, not per document. Whole-document last-write-wins
  would throw away everything the other device did since the last sync.
  Un-ticking still works: it is an edit with a newer timestamp.

A device whose clock is set wrong is clamped to server time, or its timestamps
would beat everything real forever and freeze the collection.

### Putting a mistake right

A six-year-old taps quickly and taps everywhere, so mistakes get made: a figure
marked found that is still missing, a code deleted, a photograph thrown away.

Every change made on a device is logged, and the last 40 can be put back from
**"Did something by mistake?"** at the bottom of the collection screen. The
entry says what happened in plain words — "Marked Clone Captain Rex as found" —
so a parent can tell two similar taps apart.

The undo is deliberately awkward to reach:

- The panel is **closed by default** and sits below everything else, so a fast
  tapping child never lands on it.
- Every undo **asks first**, naming what it is about to reverse.

That is two deliberate actions to change anything, which is the point — an undo
button next to the grid would eventually be pressed by accident, and losing a
real find to a stray tap is the thing this is meant to prevent.

Three details worth knowing:

- **It is per device, and not synced.** It records what happened here, and the
  fix belongs where the mistake was made. Incoming sync data never appears in
  the list, because sync writes storage directly rather than going through the
  app's own edit path — so one device can never offer to undo another's work.
- **An undo is a normal edit**, with a fresh timestamp, so the correction wins
  on every other device rather than losing to the mistake it is reversing.
- **A deleted photo is moved, not destroyed.** It goes to a `bin` store in
  IndexedDB, which sync does not walk, so putting it back restores the real
  picture and leaving it deleted does not re-upload it. Deleting his own
  photograph is the only thing this app does that cannot be reconstructed from
  anywhere else.

### When it syncs

Shortly after the app opens, after an edit once things go quiet, when the app
is brought back to the front, and when the network comes back.

**There is no periodic poll.** A device left untouched with the app open will
show stale data until something wakes it. That is a deliberate trade, and it is
safe because of the merge rather than the timing: being stale costs a stale
*screen*, never data. When that device does sync, the union rule means nothing
it holds is dropped and per-figure newest-wins means nothing it did is
overwritten — it catches up rather than losing.

Coming back to the app is also the only moment staleness could matter, since it
is the moment somebody looks at the screen. Phones fire that event on app
switch, tab change and screen lock, so in practice it fires constantly. The
two-device test pins it.

### How safe is it?

The code is the only protection, which is a deliberate trade. It is generated,
never chosen, so it cannot be a birthday. 256 words to the fourth power is 4.3
billion combinations, and the worker rate limits per IP, so guessing is not
realistic. Requests from any origin other than the app's own are refused, so a
random page cannot read the collection using a cached code.

What is stored is a list of toy names and photos of toys. Anyone holding the
four words can read and change it, so keep them in the family; if they leak,
turn sharing off and on again for a new code.

## Tests

```powershell
node --test "tests/*.test.mjs"                    # data, honesty, install, merge, scan
node --test tests/catalogue.test.cjs              # catalogue namespace, against the real worker
node --test tests/hunt.test.cjs                   # merging capsules by contents, on the real data
node tests/collect.cjs "<path to msedge.exe>"     # drives the real page
node tests/catalogue_ui.cjs "<path to msedge.exe>"# the v1->v2 upgrade, and which picture wins
node tests/hunt_ui.cjs "<path to msedge.exe>"     # one card per capsule, every code on it
node tests/sync.cjs "<path to msedge.exe>"        # two real browsers, one collection
node tests/sync.cjs "<path to msedge.exe>" --live # ...against the PUBLISHED site and worker
node tools/check_live.cjs                         # the deployed worker, over the internet
node tools/scan_sources.cjs                       # the community sources, over the internet
node tools/screenshots.cjs                        # one shot per screen
```

`catalogue_ui.cjs` earns its place by testing what the main suite structurally
cannot: it runs on a **fresh profile**, so it creates database v2 outright and
never exercises the upgrade. This one writes a v1 database containing a photo
the way the old code did, loads the new app over the top, and checks the photo
survived — because the cost of getting that wrong is deleting photographs a
child took himself.

`collect.cjs` picks a set, marks a figure, records a code, reloads to prove the
progress survived, checks the sets keep separate progress, exercises the code
finder, then **kills the server and tells the browser it is offline** and
reopens a set that was never opened while online — proving both the checklist
and the code lookup come from the precache.

`sync.cjs` runs **two real browser profiles** against the real worker code and
checks they converge: both devices edit at once and neither loses its work, an
un-tick propagates, a photo arrives byte for byte, a deleted photo stays
deleted, a mistyped code is refused, and an emptied device gets everything back
instead of wiping the other one.

Regressions these now pin, all found the hard way:

- **Routes could race.** Switching sets before the first finished loading let
  the abandoned one finish last and win, leaving the right title above the
  wrong figures. Offline that window is seconds wide.
- **Offline used to cost 2.5 seconds a tap.** The service worker waited out its
  network timeout before falling back to cache, even when the device already
  knew it had no connection. It now answers immediately in that case — 2322ms
  to 110ms — and the test asserts the timing, not just the outcome.
- **KV `list()` is eventually consistent.** A freshly uploaded photo took about
  twenty seconds to appear in it, so photos synced late and a deleted one could
  be resurrected. The worker now keeps an explicit index key, which is strongly
  consistent. This one only ever failed against the deployed worker, because
  the local test double answered immediately — so the double now lags on
  purpose.
- **The privacy test only read `app.js`.** Sync arrived in new files and sent
  data off the device without the test noticing. A guard now checks the list of
  inspected scripts against what `index.html` actually loads.
