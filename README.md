# Hybrid Solar Installation Lab

A learner-centred simulator for installing a 5 kW hybrid solar system (Deye SUN-5K class inverter, 5.12 kWh LiFePO4 battery, 4 × 450 W panels, grid, changeover and distribution board).

## Rebuild in progress (option B)

The simulation is being rebuilt on a real circuit engine so that **any** wiring the learner makes has physically correct consequences:

- `src/engine/circuit` modified nodal analysis solver with Newton-Raphson
- `src/engine/pv` single-diode PV model fitted to datasheet values, bypass diodes, cell temperature
- `src/engine/battery` LiFePO4 Thevenin model with BMS limits
- `src/engine/system` free-form wiring, MPPT, AC connectivity, inverter states and work modes
- `src/engine/data` hardware numbers with sources and verification flags, and the fault catalogue
- `src/scene3d` the 3D estate scene, now driven by the engine (`index.html`)
- `src/lab` a 2D lab page that drives the same engine (`lab.html`)
- `tests` 31 scenarios: the reference build, string sizing, partial shade, grid failure, and common wiring mistakes

### The 3D simulator on the engine

- Any wire is allowed. Click a wire to remove it. The guided plan (23 steps) only shows rings; it does not block anything.
- Readings, LEDs, breaker levers, the inverter LCD, the battery display and the appliances all come from the engine.
- Mistakes have their real consequence, with a debrief in **Alarms & Debrief**: a battery short trips the 125 A breaker, a PV conductor on earth stops the inverter, 2S2P and 4P stay below start-up voltage, and so on.
- Multimeter: hover a terminal for an automatic reading, or set a black probe on any terminal and hover another.
- Fault Lab adds a utility outage. The dock has a time-speed button (1×, 60×, 600×).
- Simplification: the 3D model has one stud per AC port (inverter GRID and LOAD, changeover sides, board feed). A wire on such a stud stands for a two-core L+N cable, so line/neutral swaps can only be practised in the 2D lab for now. The utility tails into the grid breaker and the board's earth are treated as pre-installed.

See `DECISIONS.md` for the defaults taken and `docs/learning-blueprint.md` for the learning design.

### Run it

```bash
npm install
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

`npm run dev` opens the 3D simulator. The 2D engine lab is at `/lab.html`. Everything (Three.js, fonts, styles) is bundled, so the built site works offline.

The original single-file 3D simulator (with the earlier bug fixes) is kept at `public/legacy/index.html`.

![3D simulator running on the engine](docs/screenshots/3d-deye-running.png)
![Battery short tripping the DC breaker, with the debrief](docs/screenshots/3d-control-fault.png)

---

## Legacy: 3D Deye SUN-5K Hybrid Solar & Estate Simulator

A single-page, browser-based 3D trainer for wiring a Deye SUN-5K-SG03LP1-EU 5 kW hybrid inverter system:
a 5.12 kWh LiFePO4 battery, a 4 × 450 W solar carport, utility grid with DC/AC surge protection,
a 63A automatic changeover switch, and household loads (lamp, fan, chest freezer).

Built with Three.js (r164) and Tailwind CSS, both loaded from CDNs.

### Run the legacy simulator

Open `public/legacy/index.html` in a modern browser with internet access.

### Legacy features

- 22-step guided wiring in 4 phases (battery DC, PV + DC SPD, grid + AC SPD, ATS + loads)
- Manual under-canopy array wiring (4S, 2S2P, 4P) with polarity checks
- Live telemetry, inverter LCD (3 pages), multimeter, power-flow animation
- Fault Lab: partial shading, lightning surge and SPD replacement, grid voltage window, mystery faults

## Screenshots

![Estate view](docs/screenshots/02-estate-autowired.png)
![Deye close-up](docs/screenshots/03-deye.png)
![Under canopy](docs/screenshots/03-canopy.png)
![Living and kitchen](docs/screenshots/03-living.png)
