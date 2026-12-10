import { Lifepo4Pack } from '../battery/lifepo4';
import { FAULTS, type FaultId } from '../data/faults';
import { INVERTER, PROTECTION } from '../data/hardware';
import { acOutputFrom, dcInputFor } from '../inverter/losses';
import type { Environment } from '../pv/module';
import { analyseAc, crossDomainFaults, type AcResult } from './ac';
import { TERMINAL } from './catalogue';
import { Mppt, PvArray, batteryShortCheck, solveBatteryBus, type MpptResult } from './dc';
import { Nets, closedLinks, type SwitchState, type Wire } from './netlist';

export type WorkMode = 'sellingFirst' | 'zeroExportToLoad';

export interface Settings {
  workMode: WorkMode;
  /** Allow charging the battery from the grid. */
  gridCharge: boolean;
  gridChargeCurrentA: number;
  /** Stop discharging at this SoC, resume above restartSoc. */
  shutdownSoc: number;
  restartSoc: number;
  maxChargeCurrentA: number;
  maxDischargeCurrentA: number;
  /** MPPT global scan (finds the true peak under partial shade). */
  mpptGlobalScan: boolean;
  changeoverMode: 'auto' | 'inverter' | 'grid';
}

export const DEFAULT_SETTINGS: Settings = {
  workMode: 'zeroExportToLoad',
  gridCharge: false,
  gridChargeCurrentA: 40,
  shutdownSoc: 0.2,
  restartSoc: 0.3,
  maxChargeCurrentA: INVERTER.battery.maxChargeCurrent.value,
  maxDischargeCurrentA: INVERTER.battery.maxDischargeCurrent.value,
  mpptGlobalScan: true,
  changeoverMode: 'auto',
};

export interface Load {
  id: string;
  label: string;
  watts: number;
  on: boolean;
}

export const DEFAULT_LOADS: Load[] = [
  { id: 'lights', label: 'Lighting', watts: 120, on: true },
  { id: 'fan', label: 'Ceiling fans', watts: 150, on: false },
  { id: 'fridge', label: 'Fridge-freezer', watts: 180, on: true },
  { id: 'tv', label: 'TV and decoder', watts: 110, on: false },
  { id: 'pump', label: 'Water pump', watts: 750, on: false },
  { id: 'ac', label: '1.5 HP air conditioner', watts: 1300, on: false },
  { id: 'iron', label: 'Pressing iron', watts: 1200, on: false },
  { id: 'kettle', label: 'Electric kettle', watts: 2000, on: false },
];

export interface Conditions extends Environment {
  gridVoltage: number;
}

export type InverterState = 'off' | 'starting' | 'running' | 'fault';

export interface Event {
  t: number;
  fault: FaultId;
}

export interface Snapshot {
  t: number;
  halted: boolean;
  inverter: {
    state: InverterState;
    outputOn: boolean;
    acOutputVoltage: number;
    loadW: number;
    gridW: number; // + import, - export
    lossesW: number;
    gridConnected: boolean;
  };
  pv: MpptResult & { powerW: number };
  battery: {
    soc: number;
    voltage: number;
    current: number; // + discharge
    powerW: number;
    bmsOpen: boolean;
    bmsComms: boolean;
    lowSocLatched: boolean;
  };
  ac: Pick<AcResult, 'dbFeed' | 'dbVoltage' | 'changeoverPosition' | 'gridAtInverter'>;
  switches: SwitchState;
  active: FaultId[];
  energyKWh: { pv: number; load: number; gridImport: number; gridExport: number; batteryIn: number; batteryOut: number };
}

const HAZARD_HALTS = true;

/**
 * Whole-installation simulator. The learner's wiring is free-form; every
 * consequence (power, trips, damage) comes from the circuit models, not from a
 * list of allowed connections.
 */
export class Simulator {
  wires: Wire[] = [];
  switches: SwitchState = {
    dcBreaker: false,
    pvBreaker: false,
    gridBreaker: false,
    pvIsolator: false,
    inverterPower: false,
    gridSupply: true,
  };
  settings: Settings = { ...DEFAULT_SETTINGS };
  loads: Load[] = DEFAULT_LOADS.map((l) => ({ ...l }));
  conditions: Conditions = { irradiance: 850, ambientC: 30, gridVoltage: 230 };

  readonly pack = new Lifepo4Pack(0.6);
  readonly array = new PvArray();
  private mppt = new Mppt();

  t = 0;
  halted = false;
  events: Event[] = [];
  private latched = new Set<FaultId>();
  private lowSoc = false;
  private dcThermal = 0;
  private inverterState: InverterState = 'off';
  private startTimer = 0;
  energy = { pv: 0, load: 0, gridImport: 0, gridExport: 0, batteryIn: 0, batteryOut: 0 };
  last: Snapshot | null = null;
  private lastAc: AcResult | null = null;
  private lastPvV = 0;
  /** Deye-style periodic global scan; between scans the MPPT hill-climbs. */
  private lastScan = -Infinity;
  private scanKey = '';
  mpptScanIntervalS = 60;

  // ------------------------------------------------------------ learner actions

  connect(a: string, b: string, cable?: { mm2?: number; lengthM?: number }): Wire {
    if (!TERMINAL.has(a) || !TERMINAL.has(b)) throw new Error(`Unknown terminal ${a} or ${b}`);
    const w: Wire = { id: `w${this.wires.length + 1}_${a}_${b}`, a, b, ...cable };
    this.wires.push(w);
    return w;
  }

  disconnect(id: string): void {
    this.wires = this.wires.filter((w) => w.id !== id);
  }

  set(key: keyof SwitchState, on: boolean): void {
    this.switches[key] = on;
    if (on && key === 'dcBreaker') this.dcThermal = 0;
  }

  /** Clear latched faults after the learner fixes the cause. Hazards need a full reset. */
  acknowledge(): void {
    for (const f of [...this.latched]) if (FAULTS[f].severity !== 'hazard') this.latched.delete(f);
    this.pack.reset();
    if (this.inverterState === 'fault') this.inverterState = 'off';
  }

  resetScenario(): void {
    this.halted = false;
    this.latched.clear();
    this.events = [];
    this.inverterState = 'off';
    this.pack.reset();
  }

  private raise(f: FaultId) {
    if (!this.latched.has(f)) {
      this.latched.add(f);
      this.events.push({ t: this.t, fault: f });
      if (FAULTS[f].severity === 'hazard' && HAZARD_HALTS) this.halted = true;
    }
  }

  // ------------------------------------------------------------ simulation

  private isLive = (id: string): boolean => {
    if (id === 'bat_p' || id === 'bat_n') return !this.pack.state.bmsOpen;
    if (/^m\d_/.test(id)) return this.conditions.irradiance > 20;
    if (id === 'sup_l' || id === 'sup_n') return this.switches.gridSupply;
    if (id === 'inv_load_l' || id === 'inv_load_n') return this.last?.inverter.outputOn ?? false;
    return false;
  };

  step(dt = 1): Snapshot {
    if (this.halted) return this.snapshot(this.last?.pv, 0, 0, 0, 0, false, false, this.lastAc);
    this.t += dt;
    const sw = this.switches;
    const nets = new Nets(this.wires, closedLinks(sw));
    const transient = new Set<FaultId>();

    for (const f of crossDomainFaults(nets, this.isLive)) {
      if (FAULTS[f].severity === 'hazard') this.raise(f);
      else transient.add(f);
    }

    // ---- battery circuit
    const short = batteryShortCheck(this.wires, sw, this.pack);
    if (short.isShort) {
      if (short.breakerTrips && sw.dcBreaker) {
        this.switches.dcBreaker = false;
        this.raise('batteryShortTripped');
      } else {
        this.raise('batteryShortNoProtection');
        this.pack.state.bmsOpen = true;
        this.pack.state.bmsReason = 'BMS short-circuit protection';
      }
    }
    const idle = solveBatteryBus(this.wires, this.switches, this.pack, 0);
    if (idle.portVoltage < -1) this.raise('batteryReversePolarity');
    const vb = idle.portVoltage;
    const batteryOk = vb >= INVERTER.battery.minVoltage.value && vb <= INVERTER.battery.maxVoltage.value;
    if (vb > 1 && !batteryOk) transient.add('batteryOutOfRange');
    if (this.pack.state.bmsOpen) transient.add('bmsTrip');
    const bmsComms = nets.same('bat_bms', 'inv_bms');
    if (batteryOk && !bmsComms) transient.add('noBmsComms');

    // ---- grid
    const g = this.conditions.gridVoltage;
    const gridInWindow = g >= INVERTER.ac.gridVoltageLow.value && g <= INVERTER.ac.gridVoltageHigh.value;
    const pass1 = analyseAc({
      wires: this.wires, sw, gridVoltage: g, gridInWindow, inverterOutputOn: false, inverterOutputVoltage: 0, changeoverMode: this.settings.changeoverMode,
    });
    const gridOk = pass1.gridAtInverter && gridInWindow;
    if (pass1.gridAtInverter && !gridInWindow) transient.add('gridOutOfRange');

    // ---- inverter state machine
    const pvOpen = this.array.openCircuit(this.wires, sw, this.conditions);
    const canPower = batteryOk || pass1.gridAtInverter || pvOpen.vocMppt >= INVERTER.pv.startupVoltage.value;
    const hasFault = [...this.latched].some((f) => FAULTS[f].severity !== 'info' && f !== 'lowBattery');
    // A failed PV insulation check stops the inverter for as long as the earth fault is there.
    const isoFault = transient.has('pvEarthFault');
    if (!sw.inverterPower || !canPower) {
      this.inverterState = 'off';
      this.startTimer = 0;
    } else if (hasFault || isoFault) {
      this.inverterState = 'fault';
    } else if (this.inverterState === 'off' || this.inverterState === 'fault') {
      this.inverterState = 'starting';
      this.startTimer = 0;
    } else if (this.inverterState === 'starting') {
      this.startTimer += dt;
      if (this.startTimer >= 5) this.inverterState = 'running';
    }
    const running = this.inverterState === 'running';

    // ---- low-SoC latch
    const soc = this.pack.state.soc;
    if (soc <= this.settings.shutdownSoc) this.lowSoc = true;
    else if (soc >= this.settings.restartSoc) this.lowSoc = false;
    const canDischarge = batteryOk && !this.lowSoc && !this.pack.state.bmsOpen;
    if (this.lowSoc && batteryOk) transient.add('lowBattery');

    // Output is on when running and there is something to supply it from.
    let outputOn = running && (gridOk || canDischarge || pvOpen.vocMppt >= INVERTER.pv.startupVoltage.value);
    const vOut = gridOk ? g : INVERTER.ac.nominalVoltage.value;
    let ac = analyseAc({
      wires: this.wires, sw, gridVoltage: g, gridInWindow, inverterOutputOn: outputOn, inverterOutputVoltage: vOut, changeoverMode: this.settings.changeoverMode,
    });
    for (const f of ac.faults) {
      if (FAULTS[f].severity === 'warning' || FAULTS[f].severity === 'info') transient.add(f);
      else this.raise(f);
    }
    if (ac.trips.includes('gridBreaker')) this.switches.gridBreaker = false;
    if (ac.faults.includes('inverterOutputShort')) {
      outputOn = false;
      ac = analyseAc({ wires: this.wires, sw: this.switches, gridVoltage: g, gridInWindow, inverterOutputOn: false, inverterOutputVoltage: 0, changeoverMode: this.settings.changeoverMode });
    }

    // ---- power balance
    const demand = this.loads.filter((l) => l.on).reduce((s, l) => s + l.watts, 0);
    const invLoad = outputOn && ac.dbFeed === 'inverter' ? demand : 0;
    const gridDirectLoad = ac.dbFeed === 'grid' ? demand : 0;
    const idleW = sw.inverterPower && canPower ? INVERTER.losses.idleConsumption.value : 0;
    const eta = INVERTER.losses.batteryConverterEfficiency.value;
    const lim = this.pack.limits();
    const chargeRoomA = batteryOk && !this.pack.state.bmsOpen ? Math.min(lim.maxCharge, this.settings.maxChargeCurrentA) : 0;
    const chargeRoomW = chargeRoomA * Math.max(vb, 0);
    const dischargeA = canDischarge ? Math.min(lim.maxDischarge, this.settings.maxDischargeCurrentA) : 0;

    const rated = INVERTER.ac.ratedPower.value;
    const exportAllowed = gridOk && this.settings.workMode === 'sellingFirst';
    const acCapacity = exportAllowed ? rated : Math.min(rated, invLoad);
    const pvLimit = running
      ? Math.min(INVERTER.pv.maxInputPower.value, dcInputFor(acCapacity) + idleW + chargeRoomW / eta)
      : 0;
    const pv: MpptResult = running
      ? this.mppt.track(this.array, this.wires, sw, this.conditions, {
          global: this.needsScan(),
          powerLimit: pvLimit,
          voc: pvOpen.vocMppt,
        })
      : {
          state: pvOpen.vocMppt < -1 ? 'reverse' : pvOpen.vocMppt > INVERTER.pv.maxInputVoltage.value ? 'over-voltage' : 'no-pv',
          point: { v: pvOpen.vocMppt, i: 0, p: 0 },
          voc: pvOpen.vocMppt,
          available: 0,
        };
    // Operating voltage when the MPPT is drawing current, else 0 (string is open-circuit).
    this.lastPvV = running && pv.point.p > 0 ? pv.point.v : 0;
    if (pv.state === 'reverse') transient.add('pvReversePolarity');
    if (pv.state === 'over-voltage') this.raise('pvOverVoltage');
    if (pv.state === 'below-start') transient.add('pvBelowStart');
    if (pv.state === 'current-limited') transient.add('pvOverCurrent');
    if (pvOpen.circulating > 1 && this.conditions.irradiance > 50) transient.add('pvShortCircuit');

    const pvW = Math.max(0, pv.point.p);
    let batteryDcW = 0; // + discharge
    let gridW = 0; // + import
    let lossW = 0;
    let servedLoad = invLoad;

    if (outputOn) {
      const dcNeedLoad = dcInputFor(invLoad) + idleW;
      let surplus = pvW - dcNeedLoad;
      if (surplus >= 0) {
        const charge = Math.min(surplus * eta, chargeRoomW);
        batteryDcW = -charge;
        surplus -= charge / eta;
        if (exportAllowed && surplus > 0) {
          const exp = acOutputFrom(surplus);
          gridW = -exp;
          lossW += surplus - exp;
        }
      } else {
        let deficit = -surplus;
        const fromBattery = Math.min(deficit, dischargeA * vb * eta);
        batteryDcW = fromBattery / eta;
        deficit -= fromBattery;
        if (deficit > 0.5) {
          if (gridOk) {
            // Grid covers the rest by passthrough, without inverter conversion loss.
            const fromInverter = acOutputFrom(Math.max(0, pvW + fromBattery - idleW));
            gridW = Math.max(0, invLoad - fromInverter);
          } else {
            // Not enough power with no grid: output collapses.
            if (invLoad > rated) this.raise('overload');
            outputOn = false;
            servedLoad = 0;
            batteryDcW = 0;
          }
        }
      }
      if (gridOk && invLoad > rated && invLoad / g > INVERTER.ac.maxPassthroughCurrent.value) this.raise('overload');
      if (!gridOk && invLoad > rated) {
        this.raise('overload');
        outputOn = false;
        servedLoad = 0;
      }
      lossW += dcInputFor(servedLoad) - servedLoad + idleW;
    } else if (running && pvW > 0) {
      // No AC output but PV can still charge the battery.
      batteryDcW = -Math.min(pvW * eta, chargeRoomW);
    }

    // Grid charging.
    if (running && gridOk && this.settings.gridCharge && batteryDcW > -chargeRoomW && this.pack.state.soc < 0.98) {
      const extra = Math.min(chargeRoomW + batteryDcW, this.settings.gridChargeCurrentA * vb);
      if (extra > 0) {
        batteryDcW -= extra;
        gridW += extra / eta;
      }
    }

    // ---- battery current through the real circuit
    const invCurrent = vb > 1 ? batteryDcW / vb : 0;
    const bus = solveBatteryBus(this.wires, this.switches, this.pack, invCurrent);
    const rating = PROTECTION.dcBatteryBreakerRating.value;
    if (this.switches.dcBreaker && bus.breakerCurrent > 1.13 * rating) {
      this.dcThermal += ((bus.breakerCurrent / rating) ** 2 - 1) * dt;
      if (this.dcThermal > 60) {
        this.switches.dcBreaker = false;
        this.raise('batteryShortTripped');
      }
    } else this.dcThermal = Math.max(0, this.dcThermal - dt);
    this.pack.step(bus.packCurrent, dt);

    // ---- energy counters (kWh)
    const h = dt / 3600 / 1000;
    this.energy.pv += pvW * h;
    this.energy.load += (servedLoad + gridDirectLoad) * h;
    if (gridW > 0) this.energy.gridImport += (gridW + gridDirectLoad) * h;
    else {
      this.energy.gridExport += -gridW * h;
      this.energy.gridImport += gridDirectLoad * h;
    }
    if (batteryDcW > 0) this.energy.batteryOut += batteryDcW * h;
    else this.energy.batteryIn += -batteryDcW * h;

    for (const f of transient) {
      if (!this.events.some((e) => e.fault === f && this.t - e.t < 60)) this.events.push({ t: this.t, fault: f });
    }
    const active = [...new Set([...this.latched, ...transient])];
    this.lastAc = ac;
    return this.snapshot(
      { ...pv, powerW: pvW },
      servedLoad,
      gridW + gridDirectLoad,
      lossW,
      bus.packCurrent,
      outputOn,
      bmsComms,
      ac,
      active,
      vOut,
      gridOk,
    );
  }

  /** Global scan on start, every interval, or when wiring or shading changes. */
  private needsScan(): boolean {
    const key = JSON.stringify([this.wires.length, this.array.modules.map((m) => m.shade), Math.round(this.conditions.irradiance / 50)]);
    const changed = key !== this.scanKey;
    const due = this.settings.mpptGlobalScan && this.t - this.lastScan >= this.mpptScanIntervalS;
    if (changed || due || this.lastScan === -Infinity) {
      this.scanKey = key;
      this.lastScan = this.t;
      // Without global scan enabled, a change still restarts hill-climbing from Voc side.
      return this.settings.mpptGlobalScan || this.lastScan === this.t && changed && this.mppt.lastV === 0;
    }
    return false;
  }

  private snapshot(
    pv: (MpptResult & { powerW: number }) | undefined,
    loadW: number,
    gridW: number,
    lossW: number,
    current: number,
    outputOn: boolean,
    bmsComms: boolean,
    ac: AcResult | null,
    active: FaultId[] = [...this.latched],
    vOut = 0,
    gridConnected = false,
  ): Snapshot {
    const v = this.pack.terminalVoltage(current);
    const snap: Snapshot = {
      t: this.t,
      halted: this.halted,
      inverter: {
        state: this.halted ? 'fault' : this.inverterState,
        outputOn,
        acOutputVoltage: outputOn ? vOut : 0,
        loadW,
        gridW,
        lossesW: lossW,
        gridConnected,
      },
      pv: pv ?? { state: 'no-pv', point: { v: 0, i: 0, p: 0 }, voc: 0, available: 0, powerW: 0 },
      battery: {
        soc: this.pack.state.soc,
        voltage: this.pack.state.bmsOpen ? 0 : v,
        current,
        powerW: current * v,
        bmsOpen: this.pack.state.bmsOpen,
        bmsComms,
        lowSocLatched: this.lowSoc,
      },
      ac: {
        dbFeed: ac?.dbFeed ?? 'none',
        dbVoltage: outputOn || ac?.dbFeed === 'grid' ? (ac?.dbVoltage ?? 0) : 0,
        changeoverPosition: ac?.changeoverPosition ?? 'none',
        gridAtInverter: ac?.gridAtInverter ?? false,
      },
      switches: { ...this.switches },
      active,
      energyKWh: { ...this.energy },
    };
    this.last = snap;
    return snap;
  }

  // ------------------------------------------------------------ instruments

  /**
   * Multimeter between two terminals. DC mode reads circuit potentials; AC
   * mode reads RMS voltage between conductors. Probes on circuits with no
   * common reference read about 0 V, as a real meter would.
   */
  measure(a: string, b: string, mode: 'dc' | 'ac'): { value: number; note?: string } {
    const ta = TERMINAL.get(a);
    const tb = TERMINAL.get(b);
    if (!ta || !tb) throw new Error('Unknown terminal');
    if (mode === 'ac') {
      const ac = this.lastAc;
      if (!ac) return { value: 0 };
      const va = ac.lineVoltage.get(a) ?? 0;
      const vb = ac.lineVoltage.get(b) ?? 0;
      return { value: Math.abs(va - vb) };
    }
    if (ta.domain === 'battery' && tb.domain === 'battery') {
      const pots = this.batteryPotentials();
      return { value: (pots.get(a) ?? 0) - (pots.get(b) ?? 0) };
    }
    if (ta.domain === 'pv' && tb.domain === 'pv') {
      const oc = this.array.openCircuit(this.wires, this.switches, this.conditions);
      const scale = this.lastPvV > 0 && oc.voc > 0 ? this.lastPvV / oc.voc : 1;
      return { value: (oc.terminalV(a) - oc.terminalV(b)) * scale, note: scale !== 1 ? 'Inverter is loading the string' : undefined };
    }
    return { value: 0, note: 'No common reference between these circuits' };
  }

  private batteryPotentials(): Map<string, number> {
    // Re-solve and read every battery-domain terminal potential.
    const out = new Map<string, number>();
    const nets = new Nets(this.wires, closedLinks(this.switches));
    const v = this.pack.state.bmsOpen ? 0 : this.pack.emf;
    for (const [id, t] of TERMINAL) {
      if (t.domain !== 'battery') continue;
      out.set(id, nets.same(id, 'bat_p') ? v : 0);
    }
    return out;
  }
}
