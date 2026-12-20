# Naya Shehar · Act 1

New Game starts on the train. Continue resumes at the beginning of the saved scene. Each playable delivery includes pickup, riding, stopping and handing the order to a customer. Enter advances dialogue. Escape skips a cinematic when the skip control is shown. The scripted drive and delivery objectives still require player input.

| Chapter | Saved scenes | Player actions |
| --- | --- | --- |
| Naya Shehar | train through convoy | Walk to the auto, ride with Mamaji, walk to chai |
| Apni Kamai | twoWeeks through eveningShift | Pick up and deliver two orders on the riverfront |
| Raat Ka Haadsa | lastOrder through thana | Ride from Digha onto Marine Drive after the last order |

The final call closes the act. After the station scene, control returns on foot near Mamaji’s house. The police station interior exists only during this scene. The attackers currently use the available Swift model as a stand-in for the Honda in the dialogue. Mamaji lends Raghu his Bullet. The MLA’s constituency and the girl’s identity remain unspecified.

## Saves and replay

The storage key remains `patna.career.v1`. Scene IDs in `src/story/progress.js` are the stable checkpoint keys. The old numeric chapter field cannot distinguish finishing chai from finishing Act 1. A prior introduction win resumes at the convoy. Only completing the extended script sets `act1Complete`. A legacy job stays archived in its original slot, with story progress in `arrivalCheckpoint`. Legacy routes remain available to old test tools but the game only imports their save schema.

The three days of delivery earnings are applied when advancing to the next scene. Reloading the same checkpoint and replaying the act do not pay them again. Starting a new game replaces the save after confirmation.

## Local checks

Run from the repository root with the browser dependencies installed.

- `node tools/story-save-check.mjs` checks legacy migration, reloads and replay.
- `node tools/story-stage-check.mjs` steps a local browser with skipped cinematics and positions the player at objective pins. It checks control transfers, payouts and garage access. Append a directory such as `/tmp/act1-review` to render the continuation and sample screenshots while stepping through it.
- `node tools/story-playthrough.mjs /tmp/patna-live --seeded` uses keyboard input and saves screenshots throughout. Use `--after-chai` to load a previous completed intro or `--night` to load the last delivery. Add `--advance-lines` to press Enter during dialogue.
- `node tools/start-flow-check.mjs`, `node tools/story-retry-check.mjs` and `node tools/story-failure-check.mjs` cover the title menu, loading failures and director cleanup.
