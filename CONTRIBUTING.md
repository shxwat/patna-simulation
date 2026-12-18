# Contributing to Patna Simulation

The most useful report gives another person a route they can follow. “The road disappears” is hard to check. “Leave the Patna Junction forecourt on foot, turn back toward the station and look below the kerb” gives someone a place to start.

[Report a bug](https://github.com/shxwat/patna-simulation/issues/new?template=bug.yml) · [Correct the map](https://github.com/shxwat/patna-simulation/issues/new?template=map.yml) · [Suggest a change](https://github.com/shxwat/patna-simulation/issues/new?template=proposal.yml) · [Report a vulnerability privately](SECURITY.md)

## Start with an issue

Search [existing reports](https://github.com/shxwat/patna-simulation/issues) first. If someone has reported the same problem, add your route, device or second camera angle there. You can help by reproducing a [first issue](https://github.com/shxwat/patna-simulation/labels/good%20first%20issue) or checking a [request for help](https://github.com/shxwat/patna-simulation/labels/help%20wanted) on the [stage build](https://ganga-path-stage.vercel.app).

**Before working on source or assets**, read the [proprietary license](LICENSE). Ask [@shxwat](https://github.com/shxwat) for written permission in the relevant issue. Describe the files, proposed change and access you need. Wait for explicit permission before copying, forking, running locally or modifying the project. An issue label or assignment alone does not grant permission. Keep personal details out of public threads.

## Prepare a change

For authorized contributors, use the checkout agreed with the maintainer. From a clean checkout, replace `upstream` with the remote pointing to this repository.

```sh
git fetch upstream stage
git switch -c fix/junction-kerb upstream/stage
python3 -m http.server 5330 --bind 127.0.0.1
```

Open [localhost:5330](http://localhost:5330/) in a WebGL 2 browser. The game runs directly from the checkout. Reproduce the issue before editing. Record the starting commit with `git rev-parse HEAD`.

| If you are changing | Start with | Check in the game |
| --- | --- | --- |
| Vehicle handling or contact | [Player](src/gameplay/player.js), [vehicles](src/vehicles), [physics](src/physics) | Try both vehicles as the moving one. Check steering and braking after contact. |
| Characters or interactions | [People](src/people), [motion notes](tools/MOTION.md) | Check hands, feet and props throughout the action from two angles. |
| Roads or landmarks | [Mapped city](src/realmap), [coverage](docs/patna-coverage.md) | Approach from both directions and check the surface above and below flyovers. |
| Rendering or streaming | [Renderer](src/render), [streaming](src/stream) | Leave the district and return. Check shadows, seams and shared resources. |
| Controls or menus | [Interface](src/ui), [entry point](src/main.js) | Use keyboard and touch. Check focus and closing the menu. |

Read the [project walkthrough](PROJECT.md) for module boundaries and the [engine reference](REFERENCE.md) for data preparation and benchmarks.

### Map and asset evidence

- For map edits, give a public landmark or coordinates, direction of travel, date and a reference link. Distinguish an observed road closure from a permanent change. Keep bridges and surface roads separate unless a mapped connection exists.
- Change the source data or generator and list the rebuild command. Keep unrelated generated tiles out of the diff.
- For models, textures and audio, record creator, source URL, license, required attribution and edits in [credits](CREDITS.md). Update [third-party notices](THIRD_PARTY_NOTICES.md) when applicable. Confirm permission to modify and distribute every component, including embedded textures. Leave out ripped assets and material with uncertain rights.
- For a new model, include download size, triangle count and texture sizes. Test scale, pivot points, collision boundaries and distant views.

## Verify the result

For code changes, use Node.js 22.13+ on the 22.x line or Node.js 24 LTS and npm. Run these from the repository root in another terminal.

```sh
npm ci
npm --prefix tools ci
npm run verify
```

This runs lint, module linking and simulation tests. Pick the relevant [playtest checks](CHECKLIST.md) as well. For driving, city or interaction changes, run `npm run test:browser` with Chromium available. If the browser is missing, run `npx playwright-core install chromium` from `tools/`. For documentation alone, check links and preview the rendered Markdown.

**Visual changes require before and after screenshots.** Match the camera, location, time, weather, traffic, resolution and graphics preset. For a motion bug, add a short clip or consecutive frames around the failure. Credit Patna Simulation on gameplay captures and remove identifying information.

For performance claims, repeat the same route on the same device and browser. Report the warm-up, sample length, median FPS across runs, 1% lows and worst frame times. Separate loading from gameplay. Keep graphics and population settings fixed and disclose any trade-offs.

## Submit for review

1. Keep each pull request focused on one problem. Include a regression check where practical.
2. Open a [pull request](https://github.com/shxwat/patna-simulation/compare). Select your approved head branch and confirm the base is **stage**. Reserve **main** for maintainer releases.
3. Link the issue, explain what caused the problem and list the checks you actually ran. Call out any untested device or route. Leave credentials, local saves, deployment settings and maintenance changes out of the patch.
4. Respond to review in the same pull request. If the fix changes visually, replace the comparison captures.

The [code of conduct](CODE_OF_CONDUCT.md) applies to issues, reviews and project discussions.
