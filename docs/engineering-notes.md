# Engineering notes

The problems that took the longest, what caused them and what fixed them. Every number here was measured on this project, on an Apple M4 in Chromium unless it says otherwise. The commits named in brackets hold the details.

## Fitting a city into a browser tab

**Memory.** The geometry builders kept each vertex in JavaScript arrays after the graphics card had its own copy. Releasing those arrays cut the heap after loading from about 330 MB to 115–120 MB. Streets and houses are cut into tiles that a worker prepares; what is far behind the player is compacted or let go. [`src/stream/api.js`](../src/stream/api.js) describes the rules.

**Download size.** The first drive on Balanced needed 100.45 MB. These steps brought it to 72.94 MB with the same models, traffic and picture settings:

| Step | MB after five seconds of driving |
| --- | ---: |
| Before | 100.45 |
| People packed together, code in a versioned folder | 90.09 |
| Vehicles, fonts and sound packed | 86.80 |
| Building boxes stored relative to their tile, motion split into byte planes | 82.76 |
| Lossless picture cards, rarely used surface maps only on demand | 79.54 |
| Golghar's surface stored once | 78.81 |
| Patrol officers separate from the first pack | 75.09 |
| Motion grouped by action, unused figures left out | 72.94 |

A second visit made three small requests and downloaded no assets. The aim of 40 MB is still open.

**A download that hangs.** On a poor line a worker's file can stop arriving without an error, and the start waited for it forever. [`src/core/beside.js`](../src/core/beside.js) gives a worker five seconds and then does its job on the page. (`dfe3902`)

**The film took the last place in the queue.** On a 30 Mbit/s line the film behind the title stood still for 17 seconds, because a video only gets what the game's own download leaves over. It now comes from the media host over a connection of its own. (`72ae6c1`)

**The film still stuck at its seam and on slow lines.** Measured in a browser trace: at 12 Mbit/s the film stopped four times in its first three seconds and jumped back to its start, and where it looped it stood still for up to 1.6 seconds, because a browser's loop is a seek that waits for the page, and the page was building the city. Now the film is downloaded whole before it moves, and its file names the same pictures twelve times over (`tools/film/repeat.mjs`), so there is no seek. At 12 Mbit/s the longest gap between two pictures went from 1,613 ms to 99 ms. Until the film is here its first picture stands. It is asked for at the media host's own address: over the two redirects the browser sends `Origin: null` and the host refuses. On a slow line (the code alone took two seconds) the city's files wait for it, six seconds at most: at 12 Mbit/s it came after 10 seconds instead of 23, and the game's download ended at the same time.

## Heights

**Under a flyover is not on it.** The first world answered "how high is the ground here?" with one number. At a flyover there are two right answers, so cars jumped up to the deck and walkers fell through it. Height and collision questions now carry the height of the one who asks. The same rule holds for police sight, traffic, parking and garages. When you add a check for distance, compare heights as well.

**Feet in the pavement.** People stood on the surface used for collisions, which was not always the one that is drawn. `people-ground-check`, `parked-ground-check` and `kerb-traffic-check` compare soles and wheels with the drawn surface.

## Smooth motion

**Convoys that twitched.** On straight parts of Ganga Path the cars turned left and right by up to 0.8°. The map bake had rounded lane points to 10 cm. Over 48 % of the lane that was enough to turn a car by more than 0.35°. [`src/realmap/lanes.js`](../src/realmap/lanes.js) now fits a curve through the points, moves none by more than 15 cm and leaves about 0.02°. (`bc63190`)

**Freezes at the first sight of something.** A shader is compiled when it is first drawn. A single flag held a frame for 28.9 ms and a passer-by's trousers for 22.3 ms. The loading screen now draws such materials once into a small hidden picture. `node tools/drive-warm-check.mjs` guards the known cases.

**A crash that stuttered.** Denting a car body took 4 to 46 ms in one frame. Dents now wait in a queue that may use 1.2 ms of a frame, uploads included. [`src/vehicles/damage.js`](../src/vehicles/damage.js)

**A fast screen.** The simulation always runs at 60 Hz and every picture interpolates between two ticks, so game speed and physics are the same at 40, 80 or 120 pictures a second.

**Eighty pictures that shook.** A picture that takes 10 ms on a 120 Hz screen stays for one refresh, the next for two. On average that is 80 a second, and it shakes. `keepBeat` in [`src/main.js`](../src/main.js) holds every picture for the same number of refreshes, at most a 60th of a second. It tries a faster beat only when the page's own thread has room for it. The switch is *Even frames*; the 120 FPS preset does without.

**The first look at the map.** Drawing the whole city took 440 ms at the first press of M. It is now drawn about a millisecond per frame once play has settled, and in larger pieces behind "Loading map…" when M comes earlier. [`src/ui/fullmap.js`](../src/ui/fullmap.js)

**The jeep that closed the crossing.** A patrol sent out again kept the turn it had planned on its last street. That turn never came, so it stood at the end of the new one with everybody behind it. Each round now starts without a plan, and a patrol past its last corner rolls back to it. [`src/sim/dispatch.js`](../src/sim/dispatch.js)

**Cars that twitched in the queue.** A car that backed up took its place along the lane from the nearest sample, so it snapped forward by up to 25 cm. One far from its line was pulled onto it in a single frame. The place now comes from an exact projection, and a sideways step is limited to what the car can drive. [`src/vehicles/traffic.js`](../src/vehicles/traffic.js)

**A drive that was not saved.** Only a player on foot had a place in the save, so closing the page at the wheel lost the drive. The save now holds the vehicle as well, and the game goes on with the player in it. A chase, a fire or a jump keeps the last safe place. `savedRide` in [`src/main.js`](../src/main.js), checked by [`tools/resume-check.mjs`](../tools/resume-check.mjs)

## Frames per second on a Mac

**More programs than the browser remembers.** Chrome and Safari draw through a Metal layer that keeps about 96 pipelines. A street used 160 to 240 in every picture, so all of them were built anew in every picture. [`src/render/shared-programs.js`](../src/render/shared-programs.js) puts shaders that read the same vertices into one program each while the game loads. A picture now uses 78 to 94.

**Triangles nobody can see.** Of 3.5 million triangles in a picture 64 % were smaller than half a pixel, and they cost more than all the pixels together. A worker makes lists with fewer triangles over the same points ([`src/render/slim.js`](../src/render/slim.js)); each draw takes the lightest whose surface moves by less than 0.35 of a pixel, or 0.05 on paint and glass. `node tools/slim-check.mjs` compares the pictures with and without them.

**The distant people who went missing.** While loading, one picture is walked through without drawing it, only to learn which shaders it needs. The cards of distant people are drawn once, and it was in that picture. Whatever is drawn once and kept now draws for real. Two pictures that looked the same at first glance had hidden this; counting changed pixels did not.

**What did not help.** Sorting by program, a shorter path through three.js, own vertex layouts and joining neighbouring pieces into one multi-draw all measured the same as before and were taken out again.

**What limits it now.** The page's own thread: about 1,100 orders to draw plus the simulation. Low is held back by the same thing, so fewer pixels alone do not make the game faster. The optional preset *120 FPS* therefore also simplifies people and vehicles sooner. It is Balanced otherwise, with the same traffic and the same number of people.

## Vehicles and people

**The officer who came and went.** A police officer vanished when the suspect got on or off a scooter, climbed out of the patrol car again, and so on in a loop. An officer who has got out now stays a person in the street until the chase is over, then walks back and gets in. (`daaec48`)

**The leg that turned full circle.** Getting on a scooter blended two leg poses the long way round, about 455–493° in all. The way round is now chosen before blending, which leaves about 280° for the whole movement and no jump above 17° between frames. (`daaec48`)

**One blast ended the chase.** When one patrol car exploded the others were cleared away with it. Each unit now has its own end.

## Hosting

**Every reload ended in an error, but only online.** Cloudflare Pages repeats module preloads in a response header. Chrome acts on that header before it has read the page's import map, so it could not resolve `three`. Packed modules now name their files directly and need no import map. (`4903abd`)

**Files over 25 MiB.** Pages refuses them. The build uploads such files to R2 under a name made from their content and redirects the original address there, so the game keeps its relative addresses. (`513eef4`)

**Old and new files mixed.** Long caching let a new release run with last week's assets. Now the packed code and assets live under names made from their content, and everything else is checked again on each visit.

## Law and respect

The game has no real vehicle names, badges, number plates or police force. [`src/vehicles/debadge.js`](../src/vehicles/debadge.js) takes the badges off the source models. Mapped places keep their names. The notice in the game is generated by `node tools/legal-page.mjs` from [`CREDITS.md`](../CREDITS.md), so every asset's licence stays with it.

## What we learned

- Measure on the packed build as well as on the checkout. Several faults existed only once hosted.
- A scripted check has to look at what is drawn. Many faults were invisible to the collision data.
- Remove code only after the checks have run without it. Some modules are loaded by a name put together at run time, and no search for the file name finds them.
