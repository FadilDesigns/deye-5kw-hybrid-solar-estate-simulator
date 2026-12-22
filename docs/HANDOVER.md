# Handover: Deye 5 kW Hybrid Solar Estate Simulator

Written 22 December 2026 for the next working session. It records where the project stands, where everything lives, what is known to be wrong or unfinished, and the prompt to start the next session with.

## 1. Where everything lives

| What | Location |
|---|---|
| GitHub repository (the source of truth) | https://github.com/FadilDesigns/deye-5kw-hybrid-solar-estate-simulator (private) |
| Branch with all current work | `claude/option-b-rebuild` (pushed, latest commit `f376f78` plus this handover) |
| `main` branch | Only the original file and the first bug-fix commit. Nothing from the rebuild is merged. No pull request is open. |
| Research report (references, gap analysis, options A/B/C) | https://claude.ai/artifact/B8VaXADuCsCKTxxrEzV8Sj |
| Live preview of the current build (private to the owner) | https://claude.ai/artifact/7qh8xVsjmPvSjEiM41WSzV |
| Original uploaded file | First commit on `main` (`032ae2a`), and `public/legacy/index.html` on the branch (with the early bug fixes) |

The previous session ran in a temporary cloud container, where the clone was at `/home/user/deye-5kw-hybrid-solar-estate-simulator`. That container is deleted when the session ends, so **do not rely on that path**. Everything worth keeping is pushed to GitHub.

### What to add to the new chat

Add the GitHub repository **`FadilDesigns/deye-5kw-hybrid-solar-estate-simulator`** to the new session, then work on branch **`claude/option-b-rebuild`**. If the session asks for a folder on your own computer instead, clone the repository and add the cloned folder `deye-5kw-hybrid-solar-estate-simulator`.

## 2. Project folders (on branch `claude/option-b-rebuild`)

```
deye-5kw-hybrid-solar-estate-simulator/
  index.html                 3D simulator page (main product)
  lab.html                   2D engine lab page
  src/
    engine/                  The simulation engine (TypeScript, no UI)
      circuit/mna.ts         Modified nodal analysis solver, Newton-Raphson
      pv/singleDiode.ts      Single-diode PV model, datasheet fit, temperature
      pv/module.ts           Module = 3 substrings + bypass diodes
      battery/lifepo4.ts     LiFePO4 Thevenin model + simple BMS
      inverter/losses.ts     Inverter loss model
      system/catalogue.ts    Every wireable terminal and internal link
      system/netlist.ts      Wires, union-find nets, wire resistance
      system/dc.ts           Battery bus solve, PV array, MPPT
      system/ac.ts           AC connectivity: shorts, back-feed, L/N, earth, changeover
      system/simulator.ts    Orchestrator: inverter states, work modes, trips, energy
      system/reference.ts    Reference wiring (4S, 2S2P, 4P)
      data/hardware.ts       Hardware numbers, each with source + verified flag
      data/faults.ts         Fault catalogue: consequence, explanation, standard
      data/sourced.ts        Sourced<T> helper and listUnverified()
    scene3d/
      main.js                The 3D scene (Three.js), about 2,200 lines of plain JS ported from the original
      bridge.ts              Maps 3D studs to engine conductors
      style.css              Tailwind + fonts + original glass styles
    lab/                     2D lab page (main.ts, lab.css)
  tests/                     Vitest: pv.test.ts, system.test.ts (31 tests, all pass)
  public/legacy/index.html   Original single-file simulator with early fixes
  docs/
    learning-blueprint.md    Outcomes, scenario ladder, hint tiers, rubric, evaluation plan
    HANDOVER.md              This file
    screenshots/             Screenshots used in the README
  DECISIONS.md               Defaults taken for the eight open decisions
  README.md
```

Commands: `npm install`, `npm run dev` (3D page; lab at `/lab.html`), `npm test`, `npm run typecheck`, `npm run build`.

## 3. What was done, in order

1. Read the original 2,316-line single-file Three.js simulator and listed its bugs and electrical errors.
2. Created the GitHub repository (the owner created it by hand after an API refusal), fixed six bugs in the original, and checked it in a headless browser.
3. Researched public simulators and references and wrote the report (link above). The owner chose **option B**: rebuild on a real circuit solver with a learner-centred design.
4. Built the engine (`src/engine`) with 31 scenario tests, the 2D lab, `DECISIONS.md` and the learning blueprint.
5. Connected the original 3D scene to the engine: free wiring, click-to-remove wires, engine-driven readings, breaker trips moving the 3D levers, an alarm and debrief panel, a two-probe multimeter, utility outage, a time-speed control, and an offline bundle.
6. Published the build as a private preview page.

## 4. Known problems and gaps (fix or decide)

Ordered roughly by how much a review board would care.

**Credibility of the numbers**
1. Every Deye inverter number in `src/engine/data/hardware.ts` is marked `verified: false`. The datasheet and manual PDFs could not be downloaded from the build environment. The owner still has to supply them.
2. Inverter fault codes are shown as text only (`inverterCode: null`), pending the manual.
3. The PV module and battery parameters are typical values, not a named product's datasheet.
4. With these modules, a 4S string at about 57 °C cell temperature has its maximum power point (about 148 V) just under the 150 V MPPT floor. This is physically right and is used as a lesson, but the reference design arguably needs 5 or more modules in series. This is the owner's decision.

**Engine accuracy and structure**
5. The AC side is connectivity only: no cable impedance, no voltage drop, no RCD, no cable or socket overload.
6. The multimeter on PV terminals scales the open-circuit potentials by one ratio when the inverter is loading the string. That's an approximation; it should solve the circuit at the operating point instead.
7. Battery-side meter readings ignore voltage drops (`batteryPotentials`): each net reads either battery EMF or 0.
8. Short-circuit detection uses a 300 A threshold, and the breaker's thermal trip uses a simplified accumulator. Neither is fitted to a real breaker curve.
9. The surge and SPD test in the Fault Lab is still the original scripted logic, not engine physics.
10. The "Zero export to CT" and "Time of use" work modes are not implemented; only Zero export to load and Selling first exist.
11. The engine runs on the main thread. Global MPPT scans under heavy shade can take tens of milliseconds and may make the animation stutter. It should move to a Web Worker.

**3D scene**
12. The 3D model has one stud per AC port. A wire on such a stud stands for an L+N cable, so line/neutral swaps can't be practised in 3D. The fix is separate L, N and PE studs on the inverter, changeover and board.
13. The utility tails into the grid breaker and the board's earth are treated as pre-installed and hidden.
14. Real mouse clicks were not re-tested after the rewrite. The checks used a scripted hook (`window.scene3d.clickTerminal`).
15. `src/scene3d/main.js` is one 2,200-line untyped file inherited from the original. It needs splitting into typed modules (scene building, components, wiring, UI, engine coupling).
16. The 3D scene can't be operated by keyboard and has no WCAG audit. The blueprint promises WCAG 2.2 (2.1.1 keyboard, 2.5.7 dragging alternatives).
17. One em dash remains in `src/scene3d/main.js` (the owner does not want em dashes anywhere).

**The UI looks generic (the owner's main complaint)**
18. The owner describes the current UI as "slop". Specific reasons:
    - default Tailwind glass panels and palette;
    - many 10 to 11 px labels and tiny buttons, under accessible target sizes;
    - emoji and symbols used as icons (⚠, ⏚);
    - shouty uppercase labels everywhere;
    - four floating panels competing for attention, with no hierarchy;
    - a "Fault Lab" drawer that covers the telemetry;
    - a generic dark-mode dashboard look with no identity drawn from the subject (electrical schematics, inverter LCDs, installer test gear).

    The 2D lab looks equally plain.

**Learning layer (from the blueprint, not built yet)**
19. The Explore, Guided, Solo and Diagnose modes, predict-observe-explain prompts, tiered hints, the scoring rubric and xAPI statements are not built.
20. There are no commissioning instruments (insulation resistance tester, Isc check, commissioning checklist record).

**Engineering hygiene**
21. There are no end-to-end UI tests in the repository. The Playwright checks were scratch scripts and are gone with the container.
22. The 3D bundle is about 570 KB (mostly Three.js), and there's no code splitting.
23. `public/legacy/index.html` still loads Tailwind, Three.js and fonts from CDNs.
24. The defaults in `DECISIONS.md` (learners, credential, IEC rules, brand use) are unconfirmed by the owner.
25. The branch is not merged, and no pull request exists.

## 5. Working rules the owner has set

- Never use em dashes in anything written for the owner or committed to the repo.
- Push work to the development branch; do not open a pull request unless asked.
- Do not invent hardware data. Mark anything unverified, and keep the source next to the number.
- Physical outcomes must come from the engine, never from a list of allowed connections.
- Quality bar: the product may face a critical review board, so aim for "nearest perfection". Prefer honest, checked results over impressive claims.

## 6. Prompt for the next session

Copy everything inside the block below into the new chat, after adding the repository.

```text
You are taking over the "Deye 5 kW Hybrid Solar Estate Simulator" project, a learner-centred 3D training simulator for installing a hybrid solar system (Deye SUN-5K class inverter, 5.12 kWh LiFePO4 battery, 4 x 450 W panels, grid, changeover, household loads). It may be reviewed by a critical board, so the bar is very high.

Repository: FadilDesigns/deye-5kw-hybrid-solar-estate-simulator
Branch: claude/option-b-rebuild (do all work here; do not open a pull request unless I ask).

Start by reading docs/HANDOVER.md, README.md, DECISIONS.md and docs/learning-blueprint.md, then run npm install, npm test, npm run typecheck and npm run build, and open the 3D page and the lab in a headless browser so you see the current state yourself. Tell me in a few lines what you found before large changes.

Your goals, in priority order:

1. Redesign the whole UI. The current interface looks like generic AI output ("slop"): default Tailwind glass panels, tiny 10 px uppercase labels, emoji used as icons, four floating panels with no hierarchy, a drawer that covers the telemetry, and no visual identity. I want a distinctive, professional, calm interface with a clear identity drawn from the subject itself: electrical schematics, inverter displays, installer test instruments, cable colour codes. Specifically:
   - Define a small design system first (colour tokens with IEC conductor colours used meaningfully, a type scale with nothing under 13 px, spacing, icon set as inline SVG, components for panels, buttons, toggles, readouts, alarms). Document it in docs/design-system.md.
   - Rework the layout of the 3D page into a clear hierarchy: the 3D scene as the hero, one coherent task panel (current scenario, steps, hints, alarms and debrief), one instrument area (inverter display, multimeter, telemetry) and one compact bottom toolbar. Nothing should cover the readings the learner needs.
   - Make it work on a laptop, a tablet and a phone, in light and dark, and meet WCAG 2.2 AA (contrast, 44 px targets, visible focus, full keyboard operation including a keyboard way to wire two terminals, no information by colour alone).
   - Restyle the 2D lab to the same design system.
   - Show me before and after screenshots at desktop and phone sizes.

2. Fix every problem you can find, starting with the list in docs/HANDOVER.md section 4, plus anything else you discover. Each fix should be tested. In particular:
   - split src/scene3d/main.js into typed TypeScript modules;
   - move the engine into a Web Worker;
   - add separate L, N and PE studs in the 3D model so line/neutral mistakes can be practised;
   - solve the PV circuit at the operating point for meter readings, and include voltage drops on the battery side;
   - bring the surge/SPD test into the engine;
   - remove the remaining em dash;
   - add Playwright end-to-end tests to the repository, using real mouse clicks on 3D terminals as well as keyboard wiring.

3. Improve the workflow and system so the output quality stays high:
   - set up CI-style scripts (lint, typecheck, unit tests, e2e tests, build) that all run with one command;
   - add a CLAUDE.md for the repository with the project rules;
   - keep README, DECISIONS and the handover current.

4. Start the learning layer from docs/learning-blueprint.md: Guided mode with tiered hints and predict-observe-explain prompts for scenarios S1 to S3, then Diagnose mode for S7 to S9.

Rules:
- Never use em dashes anywhere.
- Never invent hardware data. Keep every number's source and verified flag in src/engine/data/hardware.ts. If you need the Deye datasheet or manual, ask me to upload the PDFs.
- Electrical outcomes must come from the engine, never from a list of allowed connections.
- Commit in small, clear steps and push to the branch.
- Report honestly: say what you verified, what you could not, and what is still wrong.
- When the work is ready to view, publish an updated private preview of the build and give me the link.
```
