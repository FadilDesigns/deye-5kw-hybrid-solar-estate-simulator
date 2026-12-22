import { FAULTS, type FaultId, type Severity } from '../engine/data/faults';
import type { Event } from '../engine/system/simulator';
import type { Installation } from './installation';

export interface AlarmView {
  id: FaultId;
  severity: Severity;
  word: string;
  title: string;
  consequence: string;
  detail?: string;
  /** Missing while the learner is still looking for the fault. */
  why?: { explanation: string; reference: string };
}

const WORD: Record<Severity, string> = { hazard: 'Danger', fault: 'Fault', warning: 'Warning', info: 'Notice' };

/** Conditions no real device reports. While diagnosing, only a measurement can reveal them. */
const SILENT = new Set<FaultId>(['lnSwapped', 'noEarth', 'spdNotEarthed', 'cableOverload']);
/** What the equipment itself would show, without naming the cause. */
const SYMPTOM: Partial<Record<FaultId, [string, string]>> = {
  acShortTripped: ['The grid breaker tripped', 'It opened as soon as current flowed.'],
  pvEarthFault: ['Insulation alarm', 'The inverter will not start the solar input.'],
};

export function describe(id: FaultId, diagnosing: boolean, detail?: string): AlarmView | null {
  const f = FAULTS[id];
  const base = { id, severity: f.severity, word: WORD[f.severity] };
  if (!diagnosing) return { ...base, title: f.title, consequence: f.consequence, detail, why: { explanation: f.explanation, reference: f.reference } };
  if (SILENT.has(id)) return null;
  const s = SYMPTOM[id];
  return { ...base, title: s?.[0] ?? f.title, consequence: s?.[1] ?? f.consequence };
}

const RANK: Record<Severity, number> = { hazard: 0, fault: 1, warning: 2, info: 3 };

/** Active alarms the learner may see, most serious first. */
export function visibleAlarms(site: Installation, log: Event[] = []): AlarmView[] {
  return (site.snapshot?.active ?? [])
    .map((id) => describe(id, site.diagnosing, [...log].reverse().find((e) => e.fault === id)?.detail))
    .filter((a): a is AlarmView => a !== null)
    .sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
