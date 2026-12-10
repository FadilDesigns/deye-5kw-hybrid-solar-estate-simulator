# Decisions

The research report ended with eight open decisions. They were not answered before building started, so these defaults were taken. Each one is cheap to change while the project is young; say so and it will be changed.

| # | Decision | Default taken | Why | Cost of changing later |
|---|---|---|---|---|
| 1 | Learners | Vocational trainees and junior installers with basic electrical knowledge (Ohm's law, AC/DC, safe isolation) | Matches the original simulator's level and the NABCEP entry task lists | Low: changes scenario wording and hint depth |
| 2 | Credential alignment | Map outcomes to IEC procedures and to NABCEP PV Installation Professional and Energy Storage Installation Professional task domains, with every mapping flagged until checked against the published JTAs | IEC is the technical basis in Nigeria; NABCEP gives a recognised competency structure | Low: mapping table only |
| 3 | Wiring rules | IEC (60364-7-712, 62548-1, 62446-1, 61643-32), 230 V / 50 Hz single phase, TN-C-S earthing | Nigeria follows IEC and NEMSA uses 230/400 V 50 Hz | Medium: AC checks and terminology |
| 4 | Brand | Keep the Deye SUN-5K as the modelled product, with all naming in one place (`src/engine/data/hardware.ts`, `BRANDING`) | The course uses that inverter; permission is still needed before public release | Low: one constant |
| 5 | Licence of reused code | Only permissive (MIT/BSD/Apache) code. The circuit solver is written from scratch; CircuitJS (GPL) is not used | Keeps the option of a closed or commercial release | n/a |
| 6 | Delivery | Browser first, works offline once built (no CDN at run time), WebXR later | Low-end laptops and phones, unreliable internet | Medium |
| 7 | Data honesty | Every hardware number carries its source and a `verified` flag. Unverified numbers are listed by `listUnverified()` | A review board will ask where each number came from | n/a |
| 8 | Fault codes | Faults are described in words. The inverter's own codes are added only when read from the Deye manual | Codes found online disagree with each other | Low: one field per fault |

## Still needed from the project owner

- The official Deye SUN-5K-SG03LP1-EU datasheet and user manual (PDF). The build environment could not download them, so every inverter number is marked unverified.
- The datasheet of the PV module and battery actually used in training.
- Confirmation of the learner profile and the credential to align with.
