# Cloudflare stage loading and Marine Drive frame pacing

Apple M4, Chromium headless with Metal, 1280 × 720, Balanced, Marine Drive, clear weather at 15:00, seed 77, traffic parameter 48. The original stage source was `a43b815`. The source benchmark uses the regular game loop, adaptive resolution and keyboard steering. The release loading test uses a separate local HTTP fixture. No remote deployment is part of either measurement.

## Driving

Each row covers 25 seconds and about 259 metres. Base uses the original source. Warm includes the boot changes and near-tree warm-up. Final also uses the revised colour and detail pass. The 1% low is 1000 divided by the mean duration of the slowest 1% of frames. First-use calls count WebGL program log reads during the drive. Overlap counts other detected headless Chromium roots. Desktop workloads and thermal state were uncontrolled.

| Build | FPS | 1% low | p95 ms | p99 ms | Worst ms | First-use calls | Tree calls | End scale | Overlap |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Base | 93.52 | 28.99 | 14 | 26.4 | 60.5 | 5 | 4 | 1 | 0 |
| Warm | 97.46 | 54.66 | 13.2 | 16.2 | 22.8 | 1 | 0 | 1 | 0 |
| Warm | 94.73 | 31.97 | 13.6 | 21.1 | 78.4 | 1 | 0 | 0.92 | 0 |
| Base | 87.26 | 24.54 | 20.5 | 34.2 | 59.9 | 5 | 4 | 0.92 | 0 |
| Final | 93.79 | 32.47 | 15 | 23.1 | 64.8 | 1 | 0 | 0.92 | 0 |
| Base | 98.62 | 55.69 | 12.8 | 14.8 | 37.5 | 5 | 4 | 1 | 0 |
| Final | 101.38 | 60.45 | 12.8 | 14.1 | 25.8 | 1 | 0 | 1 | 0 |
| Final | 99.92 | 62.69 | 12.7 | 14.3 | 25.9 | 1 | 0 | 1 | 0 |

Median FPS changed from 93.52 to 99.92. Median 1% low changed from 28.99 to 60.45. The repeatable result was eliminating four late tree program reads. A separate baseline trace caught a 26.9 ms depth program read. The remaining first-use read and occasional slow frames need more investigation. One final run reached 64.8 ms. These data cannot establish a citywide frame rate or isolate the effect of the colour changes on FPS.

## Loading

The original stage copied raw assets. The stage build now uses the existing packer, a versioned asset directory and a separately hashed code directory. Changing just code preserves asset URLs. Changing any asset or library changes the asset namespace. A release with changed assets will need a fresh download. The game uses the existing street and patrol groups. After the controlled patrol trigger the release had all 18 pedestrian templates, including four officers. All 18 cars and 32 sound samples were available. Blocking 59 generated files exercised recovery through the source assets.

The fixture uses an empty Chromium profile for the first visit and the same disk profile for the return visit. It measures body bytes through five seconds of driving. Cache revalidation counts as a request even for a zero-byte response. The fixture uses local Brotli compression and ETags. The browser can evict cached files and real Cloudflare latency varies. Boot time is measured to the game's ready mark.

| Run | Cold ready ms | Cold bytes | Requests | Return ready ms | Return bytes | Return requests |
|---|---:|---:|---:|---:|---:|---:|
| Base 1 | 11444 | 98574666 | 529 | 11601 | 0 | 529 |
| Base 2 | 11723 | 98574666 | 529 | 10939 | 0 | 529 |
| Final 1 | 9377 | 73906297 | 473 | 9288 | 0 | 1 |
| Final 2 | 11182 | 73853248 | 471 | 10207 | 53049 | 3 |
| Final 3 | 9236 | 73906297 | 473 | 11047 | 0 | 1 |

The second final trial failed the initial zero-request assertion. Its return drive went farther and requested 53,049 bytes, exactly the difference in cold response bytes between trials 1 and 2. That run did not save the two URLs, so their identities are unconfirmed. The revised test logs return requests and checks them against the actual cold request set. Trial 3 passed. The local fixture already returns 304 responses on the base build. A separate remote stage observation transferred about 97 MB cold and 86 MB on a subsequent navigation, including headers. A deployed comparison is still needed.

The startup equivalence check compared 287 traffic geometry parts and 381 Boring Road queries to the previous calculations. The release passed motion checks for 24 rigs, New Game through the voiced flashback using scene skips, and Continue to the waterfront. These checks do not cover the whole story or extended drives.

## Reproduce

Install the tools from the [download benchmark guide](README.md). The Cloudflare dry run rebuilds the local dist directory. The source snapshot provides the original JavaScript for the driving comparison.

```sh
out=$(mktemp -d)
git archive a43b815 src | tar -x -C "$out"
PATNA_BASE="$out" STRICT_HOST=1 PROFILE=programs ORDER=ABBABA node tools/living-pacing.mjs drive 25 77 48 clear 15
node tools/checks/boot-equivalence.mjs
SOURCE="$out" OUT="$out/base.json" node tools/download-check.mjs
node deploy/cloudflare/build.mjs stage --dry-run
node tools/check-motion-delivery.mjs dist/play-*
BUILD=dist OUT="$out/release.json" PATROL=1 node tools/download-check.mjs
BUILD=dist BREAK_PACKS=1 node tools/download-check.mjs
BUILD=dist STORY=1 node tools/download-check.mjs
BUILD=dist NORMAL=1 node tools/download-check.mjs
BUILD=dist DRIVE_PNG="$out/drive.png" node tools/download-check.mjs
```
