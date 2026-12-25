# Patna Simulation

**An open-world driving game set in Patna, Bihar, India.** Explore the Ganga riverfront, leave the car at Patna Junction and walk through the station forecourt to Mahavir Mandir. The city streams around you as you travel.

[Play](https://patnasimulation.site) · [Stage build](https://stage.patnasimulation.site) · [Controls](#playing) · [Local setup](#run-it-locally) · [Developer guide](PROJECT.md) · [Engine reference](REFERENCE.md) · [Map coverage](docs/patna-coverage.md)

<a href="https://github.com/shxwat/patna-simulation/raw/main/assets/intro/riverlight.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="og-image.jpg">
    <img src="docs/riverlight.gif" width="100%" alt="Watch the trailer — dawn on the Ganga, a convoy on Marine Drive, a night chase and a jump from the tower in Patna Simulation">
  </picture>
</a>

> **A work of fiction** · Vehicles, police, plates and characters are made up. Not affiliated with or endorsed by any vehicle maker, police force, government body or business. See the [legal notice and credits](https://patnasimulation.site/legal.html).

## Explore Patna

- **Marine Drive** follows 21 km of J.P. Ganga Path. Drive past the riverside stalls and ghats, then turn into the city. Open the map with **M** to plan your route.
- **Patna Junction** shares the same world. Park near the forecourt, explore the platforms on foot or watch trains arrive as the light changes.
- **Naya Shehar**, the story mode, is hidden for now. Play opens straight into free roam. Continue returns you to your last safe spot on foot.

## Playing

You start on foot. Walk up to a vehicle and press **F** or tap **Get in**. Each vehicle has a fictional PS registration that stays with it when you take the wheel.

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Drive and brake | **W** / **S** for throttle and brake, **A** / **D** to steer | Hold and turn the wheel, tap Brake |
| Walk | **W A S D**, **Shift** to sprint, **Space** to jump | Left stick and Jump |
| Enter or leave a vehicle | **F** beside a vehicle or while seated | Get in / Get out |
| Look around and change view | Mouse, **C** to cycle, **V** for first person | Drag to look, tap Cam |
| Map and progress | **M** and **Esc** → Garage | Map and Pause → Garage |
| Repair (paint stays the same) | Drive into any garage on the map (**M** → Auto repair) | Same |
| Horn and handbrake | **H** and **Space** | Horn and Handbrake |
| Pause and graphics settings | **Esc** | Pause |

See [gamepad controls and save details](REFERENCE.md#playing) for the full control layout, save behaviour and scoring.

## Run it locally

With [permission to work locally](CONTRIBUTING.md), start a static server from the repository root with Python 3.

```sh
python3 -m http.server 5330 --bind 127.0.0.1
```

Open [localhost:5330](http://localhost:5330/) and select **Play**. **Continue** resumes your last safe on-foot position. The browser loads ES modules and workers over HTTP. Opening the HTML file directly skips that server and can prevent the game from starting.

Running the game requires no npm install or build step. The [development tools](REFERENCE.md#testing-and-benchmarks) use Node.js and Chromium for automated checks.

## How the city works

Three.js renders the city with WebGL 2. The browser runs traffic, pedestrians and vehicle physics locally. OpenStreetMap supplies street and building geometry, while authored landmarks and procedural details fill out the scene. [Coverage measurements](docs/patna-coverage.md) document where the model differs from the mapped city.

| Area | Start here |
| --- | --- |
| Startup, input and the frame loop | [Game entry point](src/main.js) · [Architecture](REFERENCE.md#architecture) |
| Terrain, roads and streamed districts | [World builder](src/locations/marine-drive/world.js) · [Station district](src/locations/junction-district.js) |
| Map preparation and new districts | [Data pipeline](REFERENCE.md#data-pipeline) · [Adding a place](REFERENCE.md#adding-a-new-place) |
| Quality and reliability | [Test checklist](CHECKLIST.md) · [Performance measurements](REFERENCE.md#performance) · [Known issues](REFERENCE.md#known-issues) |

## Contribute to Patna Simulation

Know a turn we missed in Patna? Found a glitch on your commute through the game? Share the nearest landmark, your direction of travel and what you expected to see.

[Report a bug](https://github.com/shxwat/patna-simulation/issues/new?template=bug.yml) · [Correct the map](https://github.com/shxwat/patna-simulation/issues/new?template=map.yml) · [Propose an improvement](https://github.com/shxwat/patna-simulation/issues/new?template=proposal.yml)

| Get involved | Where to start |
| --- | --- |
| Test a reported issue | [Good first issues](https://github.com/shxwat/patna-simulation/labels/good%20first%20issue) · [Help wanted](https://github.com/shxwat/patna-simulation/labels/help%20wanted) |
| Contribute code or assets | Read the [contribution guide](CONTRIBUTING.md) and request written permission under the [license](LICENSE). Approved changes target `stage`. |
| Participate safely | [Code of conduct](CODE_OF_CONDUCT.md) · [Private security reports](SECURITY.md) |

## Credits and license

© 2026 shxwat. Patna Simulation is proprietary. See the [license](LICENSE) for permitted use.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. Third-party code, models, textures and audio retain their respective licenses. See [asset credits](CREDITS.md) and [third-party notices](THIRD_PARTY_NOTICES.md).
