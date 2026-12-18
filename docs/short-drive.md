# Marine Drive travel-time preview

Use `?loc=marine-drive&scale=short` for the shorter Free Roam map. The default game still uses the surveyed corridor. The two maps have separate asset directories. Only the selected map is requested. Story Mode reloads the original map before starting or resuming a chapter because its actors and camera tracks use surveyed coordinates.

The shorter map compresses outer districts with a gradual transition around the core. Its eastbound and westbound carriageways measure approximately 11.78 and 11.76 km instead of 21.59 and 21.56 km. Vehicle speed, physics time and the speedometer use the same units on both maps. Travel times here describe the simulation and cannot predict real Patna traffic. Outer landmarks, building clearances and geography need further review. Unstreamed and legacy modes use the original map.

## Reproducing the checks

Run from the repository root with the developer dependencies and Chromium installed.

```sh
node tools/osm/check-scale.mjs assets/osm-short
node tools/osm/scale-clipper-check.mjs
node tools/road-index-check.mjs
node tools/osm/drive-scale.mjs /tmp/patna-east eastbound 0
node tools/osm/drive-scale.mjs /tmp/patna-west westbound 0
node tools/osm/drive-scale.mjs /tmp/patna-traffic westbound 76 1 --pass
node tools/story-memory-check.mjs /tmp/patna-return --short
```

The browser driver uses a fixed 60 Hz simulation step and seed 77. It starts 12 m into a directed lane, aims for up to 21 m/s, saves frames every 250 m and stops within 12 m of the end. Use the final tick count divided by 60 for simulation seconds. A queue timeout or obstruction is an incomplete run. These runs do not measure display FPS.

To rebuild a candidate outside the repository, pass a new directory to `node tools/osm/scale-city.mjs`. Keep the source map in `assets/osm` unchanged. Check the candidate before replacing the contents of `assets/osm-short`.
