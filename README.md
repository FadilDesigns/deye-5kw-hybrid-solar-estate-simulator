# Hybrid Solar Trainer

A learner-centred 3D simulator for installing a 5 kW hybrid solar system: Deye SUN-5K class inverter, 5.12 kWh LiFePO4 battery, four 450 W panels, grid, changeover and distribution board.

The learner can join **any** terminal to any other. A circuit solver works out what happens: no power, a tripped breaker, a live neutral, or a danger that stops the job.

![The 3D site with the instruments under it](docs/screenshots/3d-desktop.png)

> **Not verified yet.** The inverter, battery and panel numbers are marked `verified: false` in `src/engine/data/hardware.ts` until they are checked against the manufacturers' documents. Use this for training on principles, not as design data.

## Run it

```bash
npm install
```

```bash
npm run dev
```

The 3D site opens first. The lab, the same engine without 3D, is at `/lab.html`. The built site needs no internet connection.

## Check it

```bash
npm run check
```

Runs lint, text rules, types, unit tests, build and browser tests.

## What a learner can do

| Part | What it offers |
|---|---|
| Build the system | Free wiring with separate L, N and PE terminals. An optional guide points at the next cable and says why it is there |
| Guided jobs S1 to S3 | Predict a reading, measure it, explain the gap. Four tiers of hints |
| Find the fault S7 to S9 | A planted fault. Alarms show symptoms only, and the meter has to find the cause |
| Instruments | Inverter display, single-line diagram, multimeter (V DC, V AC, ohms) and I-V tracer |
| Site | Switches, sun, temperature, shade, grid voltage, power cut, loads, work modes, changeover, surge tests |

It works with a mouse, by touch and from the keyboard, on a laptop, tablet or phone, in light and dark.

<img src="docs/screenshots/3d-phone.png" alt="Job S1 on a phone" width="260"> <img src="docs/screenshots/lab-phone.png" alt="The lab on a phone" width="260">

## How it is built

| Folder | Content |
|---|---|
| `src/engine` | Circuit solver, PV, battery, inverter, AC side, surges, faults. Runs in a Web Worker |
| `src/app` | The installation as the learner built it, and the panels |
| `src/learn` | Scenarios and the runner that follows a learner through one |
| `src/scene3d` | The 3D site (Three.js). It shows state and reports clicks |
| `src/ui` | Design system, described in `docs/design-system.md` |
| `src/lab` | The lab page |
| `tests`, `e2e` | Unit tests of the engine and scenarios, and browser tests |

More: [decisions](DECISIONS.md), [learning blueprint](docs/learning-blueprint.md), [design system](docs/design-system.md), [handover and known gaps](docs/HANDOVER.md).

The original single-file simulator is kept for reference in `docs/legacy/index.html`. It is not part of the build.

## Font licences

Barlow, B612 Mono and DSEG are bundled under the SIL Open Font License 1.1.
