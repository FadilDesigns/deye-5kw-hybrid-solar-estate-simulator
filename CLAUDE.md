# Project rules

A 3D training simulator for installing a 5 kW hybrid solar system. It may be judged by a critical review board: prefer honest, checked results over impressive claims.

## Never break these

1. **No em dashes**, in code, text, docs or commit messages. `npm run lint` checks files.
2. **No invented hardware data.** Every number lives in `src/engine/data/hardware.ts` as `sourced(value, unit, source, verified, note)`. If it was not read from the manufacturer's own document, `verified` is `false`. Ask the owner for the PDF.
3. **Electrical outcomes come from the engine.** Never compare a learner's wires with a list of allowed ones to decide what happens. `src/app/plan.ts` is a guide and must stay one.
4. **The engine knows nothing of the page.** `src/engine` imports no interface, 3D or browser code. ESLint enforces it.
5. **Never reveal a planted fault early.** Text about alarms goes through `src/app/alarms.ts`, which shows symptoms only while `site.diagnosing` is true.
6. **Every action works from the keyboard**, has a target of 44 px, and never relies on colour alone.

## One command

```bash
npm run check
```

Runs lint, text rules, types, unit tests, build and end-to-end tests in that order. All must pass before a push. The browser tests use the installed Chromium at `/opt/pw-browsers/chromium` when there is one, with software WebGL.

## Where things go

| Change | Place |
|---|---|
| Physics, trips, meter readings | `src/engine`, with a test in `tests/` |
| A new terminal | `src/engine/system/catalogue.ts`, then a `reg.stud()` in `src/scene3d/equipment`. The scene refuses to start if one is missing |
| A scenario | `src/learn/scenarios.ts`. Its `done` checks read engine results and measurements |
| Colours, type, spacing | `src/ui/tokens.css` only. Read `docs/design-system.md` first |
| Interface parts | `src/ui`, used by both the 3D page and the lab |

## Style

- Plain words a trainee knows. Say what happened, then why.
- Commit in small steps to the development branch. Open a pull request only when the owner asks.
- Keep `README.md`, `DECISIONS.md` and `docs/HANDOVER.md` true. When a gap is closed, remove it from the list.
