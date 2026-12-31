# Patna Simulation

**An open-world driving game set in Patna, Bihar, that runs in a web browser.** Drive the full length of the Ganga riverfront, turn into the city, leave the car at Patna Junction and walk in. Nothing to install.

[Play](https://patnasimulation.site) · [Stage build](https://stage.patnasimulation.site) · [Developer guide](PROJECT.md) · [Engine reference](REFERENCE.md) · [Engineering notes](docs/engineering-notes.md) · [Report a bug](https://github.com/shxwat/patna-simulation/issues/new?template=bug.yml)

<a href="https://github.com/shxwat/patna-simulation/raw/main/docs/media/trailer.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="og-image.jpg">
    <img src="docs/media/trailer.gif" width="100%" alt="Watch the trailer: a boat on the Ganga at dawn, city traffic, a convoy on Marine Drive, a night chase and a parachute jump over Patna">
  </picture>
</a>

> **A work of fiction.** Vehicles, police, number plates and characters are made up. The game is not affiliated with or endorsed by any vehicle maker, police force, government body or business. See the [legal notice and credits](https://patnasimulation.site/legal.html).

## What is in the game

| | |
| --- | --- |
| ![Golghar and its garden in the evening](docs/media/golghar.jpg) | ![Sabhyata Dwar](docs/media/dwar.jpg) |
| ![Marine Drive beside the Ganga](docs/media/marine.jpg) | ![J.P. Setu](docs/media/setu.jpg) |

- **A mapped city.** 21 km of J.P. Ganga Path, the bridges, Atal Path, Bailey Road, Boring Road, Kurji and Digha, built from OpenStreetMap and joined without a loading screen. Golghar, Sabhyata Dwar, Biscomaun Bhawan and Patna Junction are modelled by hand.
- **Living streets.** Cars, bikes, autos, e-rickshaws, buses and trucks keep to their lanes and signals. People walk, shop, shelter from rain and run from trouble.
- **Vehicles that behave like vehicles.** Each has its own weight, grip and engine. They dent, roll over and burn. Drive into a garage to have one repaired.
- **Police that chase.** Wanted levels, patrols and arrest. You are released at the nearest police station.
- **On foot too.** Walk, run, visit Golghar, take any vehicle, or jump from the tower with a parachute.
- **Day, night and weather.** Sunset, monsoon and winter fog, or the live weather in Patna.

Playing as a guest saves in the browser. Signing in with Google keeps the save with the account. The game needs a computer: phones and tablets get a message for now.

## Controls

| Action | Keyboard and mouse |
| --- | --- |
| Drive | **W** / **S** throttle and brake, **A** / **D** steer, **Space** handbrake, **H** horn |
| Walk | **W A S D**, **Shift** sprint, **Space** jump |
| Get in or out of a vehicle | **F** |
| Camera | Mouse, **C** next view, **V** first person |
| Map, pause and settings | **M**, **Esc** |
| All keys | **Tab** |

A gamepad works as well. The [full list](REFERENCE.md#playing) has every button.

## Run it locally

Working on the code needs [written permission](CONTRIBUTING.md). With it, start any static server in the repository root:

```sh
python3 -m http.server 5330 --bind 127.0.0.1
```

Open [localhost:5330](http://localhost:5330/) in a WebGL 2 browser. There is no build step and nothing to install for the game itself. Opening `index.html` straight from disk does not work, because browsers block modules and workers there.

The checks need Node.js 22.13+ or 24+:

```sh
npm ci && npm --prefix tools ci
(cd tools && npx playwright-core install chromium)
npm run verify          # lint, module links, physics and AI tests
npm run test:browser    # driving, police and interactions in Chromium
```

## How it works

The game is plain JavaScript modules on [Three.js](https://threejs.org) r170. Everything runs in the player's browser. The only server code is a small function for sign-in, saves and feedback.

```mermaid
flowchart LR
  OSM[OpenStreetMap and<br>building footprints] -->|baked offline| Tiles[Map tiles]
  Blender[Models and textures] -->|packed offline| Packs[Asset packs]
  Tiles --> Workers[Web workers]
  Packs --> Workers
  Workers --> World[City around the player]
  World --> Sim[60 Hz simulation:<br>physics, traffic, people, police]
  Sim --> Draw[Interpolated drawing]
```

| Folder | Holds |
| --- | --- |
| [`src/main.js`](src/main.js) | Start, input, the 60 Hz tick and the frame loop |
| [`src/locations`](src/locations), [`src/realmap`](src/realmap) | The city: roads, bridges, houses, river, landmarks |
| [`src/stream`](src/stream) | What is loaded round the player, and what is let go |
| [`src/vehicles`](src/vehicles), [`src/physics`](src/physics) | Vehicle dynamics, collisions, damage, traffic |
| [`src/people`](src/people), [`src/sim`](src/sim) | Pedestrians and how they and the drivers decide |
| [`src/gameplay`](src/gameplay), [`src/ui`](src/ui) | Player, police, garages, menus and map |
| [`src/render`](src/render), [`src/env`](src/env), [`src/audio`](src/audio) | Picture, weather and sound |
| [`tools`](tools/README.md) | Map baking, asset packing and the automated checks |
| [`deploy`](deploy/cloudflare), [`functions`](functions) | The Cloudflare build and the sign-in function |

## Problems we ran into

The hard parts of putting a city in a browser tab, in short. The [engineering notes](docs/engineering-notes.md) have the causes, the fixes and the measurements.

- **The city does not fit in memory.** Streets and houses are cut into tiles, built in web workers and released behind the player. Freeing the JavaScript copy of geometry that the graphics card already holds cut the memory after loading from about 330 MB to 120 MB.
- **Too much to download.** Models are packed together, textures and motion are compressed again and unused parts are left out. The first drive came down from 100.5 MB to 72.9 MB. A return visit downloads next to nothing.
- **Driving under a flyover is not driving on it.** A map is flat, a city is not. Every question about the ground now carries a height, so roads, people, police and traffic know which level they are on.
- **Convoys twitched on a straight road.** Lane points were stored to the nearest 10 cm, which turned cars by up to 0.8° back and forth. Fitting a smooth curve through the points took it down to 0.02°.
- **The first look at a thing froze the picture.** The browser compiled its shader at that moment: up to 29 ms for a single flag. The loading screen now draws such things once, out of sight.
- **A dent cost 46 ms.** Reshaping a crashed car in one frame made the crash stutter. The work is now spread over frames, within 1.2 ms each.
- **A worker file that never arrives.** On a bad line a download can hang without an error. After five seconds the page does that job itself, and the game starts anyway.
- **Every reload ended in an error, but only once hosted.** The host announced our modules before the browser knew how to resolve them. The packed build no longer depends on that order.
- **Real brands and real police are a legal risk.** Car names, badges, plates and the police force are fictional. Only the mapped places keep their names.

## Quality

Before a release the game is played by about sixty scripted checks in Chromium. They start it, drive, crash, get arrested, walk into walls, cut the network and reload. [Development tools](tools/README.md) lists them.

A push to `stage` publishes the [stage build](https://stage.patnasimulation.site). `main` is production. Both go out through [GitHub Actions](.github/workflows/deploy-cloudflare.yml) to Cloudflare Pages.

What is not finished is written down too: see the [known issues](REFERENCE.md#known-issues) and [how the map differs from the real city](docs/patna-coverage.md).

## Contribute

Know a turn we missed? Tell us the nearest landmark, the direction you were going and what you expected to see.

[Report a bug](https://github.com/shxwat/patna-simulation/issues/new?template=bug.yml) · [Correct the map](https://github.com/shxwat/patna-simulation/issues/new?template=map.yml) · [Suggest an improvement](https://github.com/shxwat/patna-simulation/issues/new?template=proposal.yml) · [Contribution guide](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md)

Code and assets need written permission under the [license](LICENSE). Approved changes go to `stage`.

## Credits and license

© 2026 shxwat. All rights reserved. The source is public to read, not to reuse: see the [license](LICENSE).

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Models, textures, sound and libraries by others keep their own licenses, listed in the [asset credits](CREDITS.md) and [third-party notices](THIRD_PARTY_NOTICES.md).
