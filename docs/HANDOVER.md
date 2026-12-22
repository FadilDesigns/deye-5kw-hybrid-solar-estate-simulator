# Handover: Deye 5 kW Hybrid Solar Estate Simulator

Written 22 December 2026 for the next working session. Updated the same day after the interface rebuild. It records where the project stands, where everything lives, and what is known to be wrong or unfinished.

## 1. Where everything lives

| What | Location |
|---|---|
| GitHub repository (the source of truth) | https://github.com/FadilDesigns/deye-5kw-hybrid-solar-estate-simulator (private) |
| Branch with all current work | `claude/option-b-rebuild` (pushed) |
| `main` branch | Only the original file and the first bug-fix commit. Nothing from the rebuild is merged. No pull request is open. |
| Research report (references, gap analysis, options A/B/C) | https://claude.ai/artifact/B8VaXADuCsCKTxxrEzV8Sj |
| Live preview of the current build (private to the owner) | https://claude.ai/artifact/7qh8xVsjmPvSjEiM41WSzV |
| Original uploaded file | First commit on `main` (`032ae2a`), and `docs/legacy/index.html` on the branch (with the early bug fixes) |

The previous session ran in a temporary cloud container, where the clone was at `/home/user/deye-5kw-hybrid-solar-estate-simulator`. That container is deleted when the session ends, so **do not rely on that path**. Everything worth keeping is pushed to GitHub.

### What to add to the new chat

Add the GitHub repository **`FadilDesigns/deye-5kw-hybrid-solar-estate-simulator`** to the new session, then work on branch **`claude/option-b-rebuild`**. If the session asks for a folder on your own computer instead, clone the repository and add the cloned folder `deye-5kw-hybrid-solar-estate-simulator`.

## 2. Project folders

The table in `README.md` gives the overview and `CLAUDE.md` says where each kind of change belongs. In the engine:

| File | Content |
|---|---|
| `circuit/mna.ts` | Modified nodal analysis solver, Newton-Raphson |
| `pv/`, `battery/`, `inverter/` | Single-diode modules with bypass diodes, LiFePO4 pack and BMS, inverter losses |
| `system/catalogue.ts` | Every terminal and every link inside equipment |
| `system/dc.ts`, `system/ac.ts`, `system/acCircuit.ts` | Battery bus and array, AC faults, AC voltages and currents |
| `system/breaker.ts`, `system/surge.ts` | Thermal trip, surge path and clamping |
| `system/simulator.ts` | Brings it together: inverter states, work modes, trips, meter, energy |
| `host/` | Messages between the page and the Web Worker, with a fallback in the page |
| `data/hardware.ts`, `data/faults.ts` | Numbers with sources, and the fault catalogue |

## 3. What was done, in order

1. Read the original 2,316-line single-file Three.js simulator and listed its bugs and electrical errors.
2. Created the GitHub repository (the owner created it by hand after an API refusal), fixed six bugs in the original, and checked it in a headless browser.
3. Researched public simulators and references and wrote the report (link above). The owner chose **option B**: rebuild on a real circuit solver with a learner-centred design.
4. Built the engine (`src/engine`) with 31 scenario tests, the 2D lab, `DECISIONS.md` and the learning blueprint.
5. Connected the original 3D scene to the engine: free wiring, click-to-remove wires, engine-driven readings, breaker trips moving the 3D levers, an alarm and debrief panel, a two-probe multimeter, utility outage, a time-speed control, and an offline bundle.
6. Published the build as a private preview page.
7. Deepened the engine: solved AC circuit with voltage drops, meter readings at the operating point, resistance tests, thermal trips, surge test, CT and time-of-use modes. Moved it into a Web Worker.
8. Replaced the whole interface with the design system in `docs/design-system.md`, and rebuilt the 3D scene as typed modules with separate L, N and PE studs.
9. Added the learning layer (S1 to S3, S7 to S9), linting, browser tests and `npm run check`.

## 4. Known problems and gaps

Ordered roughly by how much a review board would care.

**Credibility of the numbers**
1. Every Deye number in `src/engine/data/hardware.ts` is `verified: false`. The owner still has to supply the datasheet and manual.
2. Inverter fault codes are shown as words only (`inverterCode: null`), pending the manual.
3. Panel, battery, surge protector and breaker parameters are typical values, not one product's datasheet.
4. Four panels in series sit just under the 150 V tracking floor on a hot day. It is used as a lesson, but the reference design arguably needs five or more. The owner decides.
5. The N to PE joint in backup is an assumption about the inverter. See decision 11.

**Engine**
6. There is no RCD and no socket or final-circuit protection.
7. Breaker trips are simplified: a magnetic threshold and a thermal model with one time constant, not fitted to a published curve.
8. The surge model is an estimate from protection level and lead length, not a wave simulation.

**Learning layer**
9. S4 to S6 and Solo mode are not built.
10. The learning record stays in memory. There is no export and no saved progress.
11. There is no insulation tester, no short-circuit current test and no commissioning record.
12. Nobody has tested the scenarios, hints or scoring with learners, and no certified installer has reviewed the fault behaviour.

**Interface**
13. Accessibility was checked with automated rules and keyboard tests, not with screen reader users.
14. The 3D view was checked in Chromium with software rendering only: not on a real phone, and not in Safari or Firefox.
15. On a phone the 3D studs are small. A tap snaps to the nearest one within 24 px, so neighbours are easy to confuse until the learner moves closer. The lists in the Wiring tab avoid this.

**Project**
16. The learner profile, credential mapping and use of the Deye name are not confirmed (`DECISIONS.md`).
17. `docs/legacy/index.html` still loads its libraries from the internet. It is not shipped.
18. The checks run by hand. No GitHub Actions workflow exists.
19. The branch is not merged, and no pull request exists.

## 5. Working rules the owner has set

- Never use em dashes in anything written for the owner or committed to the repo.
- Push work to the development branch; do not open a pull request unless asked.
- Do not invent hardware data. Mark anything unverified, and keep the source next to the number.
- Physical outcomes must come from the engine, never from a list of allowed connections.
- Quality bar: the product may face a critical review board, so aim for "nearest perfection". Prefer honest, checked results over impressive claims.

## 6. Best next steps

1. Get the Deye datasheet and manual, and the panel and battery datasheets. Check every number and set `verified`.
2. Have a certified installer work through S1 to S3 and S7 to S9 and write down every disagreement.
3. Watch five trainees use it, thinking aloud, before building more scenarios.
4. Then S4 to S6, the commissioning instruments, and Solo mode with the rubric.
