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
| 9 | One stud is one conductor | L, N and PE have their own studs in 3D, and the scene uses the engine's terminal names directly | Swapped line and neutral can be practised, and there is no second mapping to keep in step | Medium |
| 10 | Appliances | Plugged in already. The learner switches them, and wires only as far as the board | Plugs teach nothing about the installation | Low |
| 11 | Backup neutral | In backup, the simulated inverter joins N to PE at its LOAD output. To be confirmed in the Deye manual | Without that joint, a single earth fault on the backup side goes unnoticed | Low: `acCircuit.ts` |
| 12 | Alarms while diagnosing | Alarms give symptoms and leave out the cause until the learner has named it | Naming the fault in the alarm list would answer the question | Low: `src/app/alarms.ts` |
| 13 | Scoring | 100 points, less 3 for each hint, 8 for each wrong answer, 25 for each danger caused | A starting point. The weights are a judgement and have not been tested with learners | Low: `COST` in `runner.ts` |
| 14 | No CSS framework | Plain CSS on the project's own tokens; Tailwind removed | Its defaults produced the generic look the owner rejected | Low |

## Still needed from the project owner

- The official Deye SUN-5K-SG03LP1-EU datasheet and user manual (PDF). The build environment could not download them, so every inverter number is marked unverified.
- The datasheet of the PV module and battery actually used in training.
- A choice between four and five panels in series. Four sit under the 150 V tracking floor on a hot day. That is kept as the lesson in S3, but it is not a good reference design.
- Confirmation of the learner profile and the credential to align with.
