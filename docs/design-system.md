# Design system

The interface is a working drawing with instruments laid on it. One rule produces most of the look: **the page is ink on paper, and colour is kept for conductors and status.** If something is brown, it is a line conductor. If it is blue, it is neutral. A button is never blue for decoration.

Tokens live in `src/ui/tokens.css`, parts in `src/ui/components.css`, icons in `src/ui/icons.ts`, and builders in `src/ui/dom.ts`.

## Where it comes from

| In the interface | Taken from |
|---|---|
| Single-line diagram beside the display | The mimic diagram on a control panel |
| Title block, ruled sections, sharp corners | Engineering drawing sheets |
| On/off switch | The IEC 60617 make contact: the blade closes the gap |
| Meter window | A reflective multimeter LCD with seven-segment digits |
| Inverter display | The dark display on the inverter |
| Letters on every terminal | Conductor marking: L, N, PE, +, - |

## Colour

### Paper and ink

| Token | Light | Dark | Use |
|---|---|---|---|
| `--sheet` | `#eef0ea` | `#101514` | Behind everything |
| `--panel` | `#fbfbf8` | `#18201e` | Panels |
| `--ink` | `#16201e` | `#eaefea` | Text, main rules, primary button |
| `--ink-2` | `#4a5753` | `#a9b5af` | Secondary text |
| `--rule` | `#c9cfc6` | `#2e3936` | Light rules between rows |
| `--rule-strong` | `#7e8a84` | `#71807a` | Edges of controls, at least 3:1 |

### Conductors (IEC 60445)

| Conductor | Light | Dark | Always shown with |
|---|---|---|---|
| Line | `#7a4a21` | `#b9793f` | L |
| Neutral | `#0b62c4` | `#5aa5f5` | N |
| Protective earth | green and yellow | green and yellow | PE, and stripes |
| DC positive | `#c0241a` | `#f0645a` | + |
| DC negative | `#16201e` | black with a light ring | - |
| Data | `#6a42a8` | `#b494ec` | Data |

Red and black for DC are common practice, not an IEC 60445 requirement.

### Status

Each level has its own **shape and word**, so it reads without colour.

| Level | Shape | Word |
|---|---|---|
| Hazard | Triangle, thick border | Danger |
| Fault | Octagon | Fault |
| Warning | Diamond | Warning |
| Information | Circle | Notice |
| Good | Ticked square | Done, Correct |

## Type

| Token | Size | Use |
|---|---|---|
| `--t-s` | 13 px | Labels, units. The smallest size allowed |
| `--t-m` | 15 px | Body |
| `--t-l` | 17 px | Section headings |
| `--t-xl` | 22 px | Task title, compared readings |

- **Barlow** for words. Its shapes come from road signs and number plates, and it stays clear in small labels.
- **B612 Mono** for numbers. It was drawn for aircraft cockpit displays, so 0, 8 and B stay apart.
- **DSEG7** for the meter window only.

Sizes are in `rem`, so they follow the reader's browser setting. No uppercase labels.

## Space and shape

Steps of 4 px (`--s1` to `--s6`: 4, 8, 12, 16, 24, 32). Controls are at least 44 px high and wide. Corners are 3 px. Main divisions are 1.5 px ink rules. There are no shadows except inside the meter window, which is recessed.

## Parts

| Part | Notes |
|---|---|
| `button()` | Primary is filled ink. One primary action per view. Unavailable buttons have a dashed edge |
| `segments()` | One choice out of a few. A radio group underneath, so arrow keys work |
| `toggle()` | `role="switch"`, with the state also written as On or Off |
| `slider()` | Shows its value and unit |
| `chip()` | Conductor colour and letter. Always beside the terminal's name |
| `terminalSelect()` | Every terminal, grouped by equipment |
| `tabs()` | ARIA tabs with arrow keys, Home and End |
| Alarm | Danger and faults are written out. Warnings take one line until opened |

## Layout

Nothing floats over a reading. The instruments have their own place on the sheet.

| Screen | Arrangement |
|---|---|
| 1000 px and wider | Task panel on the left. 3D site on the right, instruments under it, tools at the bottom |
| 720 to 999 px | Site, instruments, task panel, tools, top to bottom |
| Under 720 px | Site, a strip with four readings, task panel, tools. The instruments become the Meter tab |
| Phone on its side | Site and strip on the left, task panel on the right |

## Accessibility

Target: WCAG 2.2 AA. `e2e/interface.spec.ts` checks it at eight screen sizes and in both themes: axe rules (contrast included), 44 px targets, 13 px type, sideways scrolling, and readings that are covered or cut off.

- **Wiring without a mouse:** two lists in the Wiring tab, or arrow keys and Enter inside the 3D view.
- **Without WebGL:** the page says so, and the lists do everything the 3D view does.
- **Focus:** a 3 px ring. When a step changes, focus moves to its heading.
- **Motion:** with reduced motion set, the fan, energy pulses and camera flights stop.

Automated checks find only part of all accessibility problems. No test with a screen reader user has been done.
