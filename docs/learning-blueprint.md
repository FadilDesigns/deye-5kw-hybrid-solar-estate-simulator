# Learning blueprint (phase 1)

> **Status, 22 December 2026.** Built: Explore (free building), Guided S1 to S3, Diagnose S7 to S9, four hint tiers, predict-observe-explain, a score and a debrief. Not built: S4 to S6, Solo mode with the rubric below, the commissioning instruments, and export of the learning record. No learner has tested any of it yet.

This is the learning design the simulator is being built to. It is written before the 3D interface so the interface serves the outcomes, not the other way round.

## Design principles

1. **Consequences come from physics, not from a checklist.** A wrong wire is allowed. What happens next (no power, a tripped breaker, a hazard) is computed by the circuit engine, and the debrief explains why.
2. **Predict, observe, explain.** Before switching on, the learner predicts a reading (for example the PV voltage at the inverter). The simulator then shows the real value and asks them to explain any gap.
3. **Fading support** (cognitive apprenticeship): *Explore* (free), *Guided* (tiered hints), *Solo* (no hints, assessed), *Diagnose* (find a planted fault).
4. **Productive failure is safe.** Hazards stop the simulation and open a debrief; nothing is hidden behind a "wrong" buzzer.
5. **Measure like a real installer.** Learners verify with the multimeter and I-V curve tracer before energising, following IEC 62446-1 commissioning order.
6. **Accessible by default.** Every action is possible by keyboard (WCAG 2.2, 2.1.1) and without dragging (2.5.7). Colour is never the only signal.

## Learning outcomes

| ID | The learner can... | Evidence in the simulator | Standard or task domain (to verify) |
|---|---|---|---|
| LO1 | Size a PV string so its voltage stays inside the inverter MPPT window at the hottest and coldest cell temperatures | Chooses a topology; predicts Voc and Vmp; the engine shows the real values across a temperature sweep | IEC 62548-1 string sizing; NABCEP PVIP design domain |
| LO2 | Install battery DC wiring with correct polarity and overcurrent protection in the positive conductor | Battery circuit wired through the 125 A breaker; polarity verified with the meter before closing | IEC 60364-4-43; NABCEP ESIP installation domain |
| LO3 | Wire PV DC isolation, surge protection and earthing correctly | PV breaker, DC SPD with earth, no PV conductor to earth | IEC 60364-7-712, IEC 61643-32 |
| LO4 | Connect the grid input, backup output and changeover so the inverter can never back-feed the supply | Grid to GRID port only; LOAD port to changeover; back-feed attempts flagged | Grid connection rules; anti-islanding |
| LO5 | Commission the system in a safe order and record test results | Polarity, Voc, Isc checks before energising; sequence logged | IEC 62446-1 category 1 tests |
| LO6 | Explain how the inverter shares power between PV, battery, grid and loads in each work mode | Predicts grid import/export for a given load and SoC; compares with the display | Inverter manual; NABCEP ESIP operation domain |
| LO7 | Diagnose a fault from symptoms and measurements | Diagnose mode: planted fault, learner measures and repairs | NABCEP maintenance and troubleshooting domain |

## Scenario ladder

| # | Scenario | Mode | Main outcome | Planted condition |
|---|---|---|---|---|
| S1 | Wire the battery safely | Guided | LO2 | None |
| S2 | Why won't the PV start? | Guided | LO1 | 2S2P layout below start-up voltage |
| S3 | Hot afternoon, low output | Guided | LO1 | 4S string at 57 °C cells sits below the 150 V MPPT floor |
| S4 | Partial shade on a short string | Explore | LO1, LO6 | Shade on panel 1 with global scan on and off |
| S5 | Grid failure at night | Guided | LO4, LO6 | Grid drops with battery at 25 % SoC |
| S6 | Commissioning checklist | Solo | LO5 | None; assessed on order and readings |
| S7 | Customer says "lights stay on when switched off" | Diagnose | LO7 | L and N swapped at the board |
| S8 | Breaker keeps tripping | Diagnose | LO7 | Short on the grid side |
| S9 | No solar after rain | Diagnose | LO7 | PV conductor touching earth |

S3 came from the engine, not from the design team: with the generic 450 W module, a 4S string in Nigerian heat has its maximum power point just under the inverter's 150 V tracking floor. That is a real design lesson (use 5S or more), and it is the kind of finding a scripted simulator cannot produce.

## Hint tiers (Guided mode)

1. **Orientation:** "Look at the voltage at the inverter PV terminals."
2. **Concept:** "Modules in series add voltage; in parallel they add current."
3. **Specific:** "Your string gives about 99 V. The inverter needs at least 125 V to start."
4. **Worked step:** shows the reference wiring for that part only.

Each hint used lowers the scenario score and is recorded. The hint texts in the product are in `src/learn/scenarios.ts`; the ones above are examples.

## Assessment rubric (Solo mode)

| Criterion | 0 | 1 | 2 |
|---|---|---|---|
| Safety | Hazard triggered | Fault triggered and recovered | No faults |
| Verification | Energised without measuring | Some checks | Polarity, Voc and continuity checked before energising |
| Design | System does not work | Works with warnings | Works, no warnings, string in window at all temperatures |
| Explanation | None | Partly correct | Correct, uses the readings |

## Data captured

xAPI statements (export planned, phase 4): connected/disconnected wire, switched device, predicted value, measured value, hint used, fault raised, scenario completed. Today the runner records predictions, readings, answers, hints, faults and completed steps in memory, and the record is lost when the page closes. This allows learning analytics without storing personal data in the simulator.

## Evaluation plan

- Think-aloud sessions with 5 to 8 trainees per iteration.
- Pre/post test on LO1, LO2 and LO6 against a classroom-only group. Claim parity, not superiority, unless the data says otherwise.
- Expert review of the fault behaviour by a certified installer.
