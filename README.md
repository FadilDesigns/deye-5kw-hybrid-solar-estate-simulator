# Hybrid Solar Installation Lab

A learner-centred simulator for installing a 5 kW hybrid solar system (Deye SUN-5K class inverter, 5.12 kWh LiFePO4 battery, 4 × 450 W panels, grid, changeover and distribution board).

## Rebuild in progress (option B)

The simulation is being rebuilt on a real circuit engine so that **any** wiring the learner makes has physically correct consequences:

- `src/engine/circuit` modified nodal analysis solver with Newton-Raphson
- `src/engine/pv` single-diode PV model fitted to datasheet values, bypass diodes, cell temperature
- `src/engine/battery` LiFePO4 Thevenin model with BMS limits
- `src/engine/system` free-form wiring, MPPT, AC connectivity, inverter states and work modes
- `src/engine/data` hardware numbers with sources and verification flags, and the fault catalogue
- `src/lab` a 2D lab page that drives the engine (the 3D interface comes later)
- `tests` 28 scenarios: the reference build, string sizing, partial shade, grid failure, and common wiring mistakes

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

The original single-file 3D simulator (with the earlier bug fixes) is kept at `public/legacy/index.html` and is linked from the lab page.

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
