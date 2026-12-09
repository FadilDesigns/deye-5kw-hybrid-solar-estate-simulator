# 3D Deye SUN-5K Hybrid Solar & Estate Simulator

A single-page, browser-based 3D trainer for wiring a Deye SUN-5K-SG03LP1-EU 5 kW hybrid inverter system:
a 5.12 kWh LiFePO4 battery, a 4 × 450 W solar carport, utility grid with DC/AC surge protection,
a 63A automatic changeover switch, and household loads (lamp, fan, chest freezer).

Built with Three.js (r164) and Tailwind CSS, both loaded from CDNs.

## Run it

Open `index.html` in a modern browser with internet access, or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Features

- 22-step guided wiring in 4 phases (battery DC, PV + DC SPD, grid + AC SPD, ATS + loads)
- Manual under-canopy array wiring (4S, 2S2P, 4P) with polarity checks
- Live telemetry, inverter LCD (3 pages), multimeter, power-flow animation
- Fault Lab: partial shading, lightning surge and SPD replacement, grid voltage window, mystery faults

## Screenshots

![Estate view](docs/screenshots/02-estate-autowired.png)
![Deye close-up](docs/screenshots/03-deye.png)
![Under canopy](docs/screenshots/03-canopy.png)
![Living and kitchen](docs/screenshots/03-living.png)
