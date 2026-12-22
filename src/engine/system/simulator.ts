import { Lifepo4Pack } from '../battery/lifepo4';
import { FAULTS, type FaultId } from '../data/faults';
import { CABLE_RATING_A, INVERTER, PROTECTION } from '../data/hardware';
import { acOutputFrom, dcInputFor } from '../inverter/losses';
import type { Environment } from '../pv/module';
import { analyseAc, crossDomainFaults, type AcResult } from './ac';
import { isAcSide, loadResistance, solveAcCircuit, stampAcWiring, type AcCircuitResult } from './acCircuit';
import { ThermalTrip } from './breaker';
import { MODULE_IDS, TERMINAL, defaultCable } from './catalogue';
import { Circuit } from '../circuit/mna';
import { Mppt, PvArray, batteryShortCheck, solveBatteryBus, type MpptResult } from './dc';
import { Nets, closedLinks, wireResistance, type SwitchState, type Wire } from './netlist';
import { analyseSurge, type SurgeOutcome, type SurgeSide, type SurgeSize } from './surge';

/**
 * sellingFirst: surplus PV goes to the grid.
 * zeroExportToLoad: the inverter only supplies its own LOAD port.
 * zeroExportToCt: a current sensor at the grid connection also lets it supply
 * loads on the grid side, without exporting.
 */
export type WorkMode = 'sellingFirst' | 'zeroExportToLoad' | 'zeroExportToCt';

/** Time of use: from `fromHour`, hold the battery at `socTarget` while the grid is present. */
export interface TouSlot {
  fromHour: number;
  socTarget: number;
  gridCharge: boolean;
}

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
  timeOfUse: { enabled: boolean; slots: TouSlot[] };
  /** Clock time at t = 0. */
  startHour: number;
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
  timeOfUse: {
    enabled: false,
    // Example plan: keep the battery for the evening, refill from the grid after midnight.
    slots: [
      { fromHour: 0, socTarget: 0.6, gridCharge: true },
      { fromHour: 6, socTarget: 0.9, gridCharge: false },
      { fromHour: 18, socTarget: 0.3, gridCharge: false },
    ],
  },
  startHour: 12,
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
  /** Numbers behind this occurrence, for the debrief. */
  detail?: string;
}

export type MeterMode = 'dc' | 'ac' | 'ohm';
export interface MeterReading {
  /** Volts, or ohms in 'ohm' mode (Infinity = open circuit). */
  value: number;
  note?: string;
  /** 'live' = resistance test refused because the circuit is energised. */
  state?: 'live' | 'open';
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
    /** Voltage across the inverter BAT terminals with no current (V). */
    portVoltage: number;
  };
  spd: { dc: 'ok' | 'spent'; ac: 'ok' | 'spent' };
  gridBreakerCurrent: number;
  clockHour: number;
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
  /** Conditions seen in the previous step. */
  private present = new Set<FaultId>();
  private lowSoc = false;
  private dcTrip = new ThermalTrip(PROTECTION.dcBatteryBreakerRating.value);
  private gridTrip = new ThermalTrip(PROTECTION.gridBreakerRating.value);
  private spdSpent = { dc: false, ac: false };
  private inverterCurrent = 0;
  private touHolding = false;
  private nextWireId = 1;
  private acSolved: AcCircuitResult | null = null;
  private inverterState: InverterState = 'off';
  private startTimer = 0;
  energy = { pv: 0, load: 0, gridImport: 0, gridExport: 0, batteryIn: 0, batteryOut: 0 };
  last: Snapshot | null = null;
  private lastAc: AcResult | null = null;
  private lastPort = 0;
  private lastPvV = 0;
  /** Deye-style periodic global scan; between scans the MPPT hill-climbs. */
  private lastScan = -Infinity;
  private scanKey = '';
  mpptScanIntervalS = 60;

  // ------------------------------------------------------------ learner actions

  connect(a: string, b: string, cable?: { mm2?: number; lengthM?: number }): Wire {
    if (!TERMINAL.has(a) || !TERMINAL.has(b)) throw new Error(`Unknown terminal ${a} or ${b}`);
    const w: Wire = { id: `w${this.nextWireId++}_${a}_${b}`, a, b, ...cable };
    this.wires.push(w);
    return w;
  }

  disconnect(id: string): void {
    this.wires = this.wires.filter((w) => w.id !== id);
  }

  set(key: keyof SwitchState, on: boolean): void {
    this.switches[key] = on;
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
    this.present.clear();
    this.events = [];
    this.inverterState = 'off';
    this.pack.reset();
    this.dcTrip.reset();
    this.gridTrip.reset();
  }

  /** Fit new surge protector cartridges. */
  replaceSpd(side: SurgeSide): void {
    this.spdSpent[side] = false;
  }

  /** Send a surge down the outdoor cable of one side and see what the wiring does with it. */
  surge(side: SurgeSide, size: SurgeSize): SurgeOutcome {
    const links = closedLinks(this.switches, this.lastAc?.atsLinks ?? []);
    const out = analyseSurge(side, size, this.wires, new Nets(this.wires, links), !this.spdSpent[side]);
    const where = side === 'dc' ? 'PV' : 'GRID';
    const kv = (v: number) => `${(v / 1000).toFixed(1)} kV`;
    if (out.damaged) {
      this.raise('surgeDamage', `About ${kv(out.voltageAtInverter)} at the ${where} port, which withstands ${kv(out.withstand)}.`);
    } else if (out.diverted) {
      const detail = out.reachesInverter
        ? `Held to ${kv(out.voltageAtInverter)} at the ${where} port, below its ${kv(out.withstand)} withstand.`
        : `The ${where} port was isolated, so nothing reached the inverter.`;
      this.events.push({ t: this.t, fault: 'surgeClamped', detail });
    }
    if (out.cartridgeSpent) this.spdSpent[side] = true;
    return out;
  }

  private raise(f: FaultId, detail?: string) {
    if (!this.latched.has(f)) {
      this.latched.add(f);
      this.events.push({ t: this.t, fault: f, detail });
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
    this.lastPort = vb;
    const batteryOk = vb >= INVERTER.battery.minVoltage.value && vb <= INVERTER.battery.maxVoltage.value;
    if (vb > 1 && !batteryOk) transient.add('batteryOutOfRange');
    if (this.pack.state.bmsOpen) transient.add('bmsTrip');
    const bmsComms = nets.same('bat_bms', 'inv_bms');
    if (batteryOk && !bmsComms) transient.add('noBmsComms');
    if (this.spdSpent.dc || this.spdSpent.ac) transient.add('spdSpent');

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
    const slot = this.activeSlot();
    // Time of use only holds the battery back while there is a grid to run from.
    if (!slot || !gridOk || soc > slot.socTarget + 0.01) this.touHolding = false;
    else if (soc <= slot.socTarget) this.touHolding = true;
    const canDischarge = batteryOk && !this.lowSoc && !this.pack.state.bmsOpen && !this.touHolding;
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
    // With a current sensor the inverter also offsets loads fed straight from the grid.
    const ctLoad = outputOn && gridOk && this.settings.workMode === 'zeroExportToCt' ? gridDirectLoad : 0;
    const target = invLoad + ctLoad;
    const idleW = sw.inverterPower && canPower ? INVERTER.losses.idleConsumption.value : 0;
    const eta = INVERTER.losses.batteryConverterEfficiency.value;
    const lim = this.pack.limits();
    const chargeRoomA = batteryOk && !this.pack.state.bmsOpen ? Math.min(lim.maxCharge, this.settings.maxChargeCurrentA) : 0;
    const chargeRoomW = chargeRoomA * Math.max(vb, 0);
    const dischargeA = canDischarge ? Math.min(lim.maxDischarge, this.settings.maxDischargeCurrentA) : 0;

    const rated = INVERTER.ac.ratedPower.value;
    const exportAllowed = gridOk && this.settings.workMode === 'sellingFirst';
    const acCapacity = exportAllowed ? rated : Math.min(rated, target);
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
      const dcNeedLoad = dcInputFor(Math.min(rated, target)) + idleW;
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
        // Load above the inverter rating passes straight through from the grid.
        if (gridOk) gridW += Math.max(0, target - rated);
      } else {
        let deficit = -surplus;
        const fromBattery = Math.min(deficit, dischargeA * vb * eta);
        batteryDcW = fromBattery / eta;
        deficit -= fromBattery;
        if (deficit <= 0.5 && gridOk) gridW = Math.max(0, target - rated);
        if (deficit > 0.5) {
          if (gridOk) {
            // Grid covers the rest by passthrough, without inverter conversion loss.
            const fromInverter = acOutputFrom(Math.max(0, pvW + fromBattery - idleW));
            gridW = Math.max(0, target - fromInverter);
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
      {
        const converted = Math.min(rated, Math.max(0, servedLoad + ctLoad - Math.max(0, gridW)));
        lossW += dcInputFor(converted) - converted + idleW;
      }
    } else if (running && pvW > 0) {
      // No AC output but PV can still charge the battery.
      batteryDcW = -Math.min(pvW * eta, chargeRoomW);
    }

    // Grid charging.
    const gridCharge = slot ? slot.gridCharge && soc < slot.socTarget : this.settings.gridCharge;
    if (running && gridOk && gridCharge && batteryDcW > -chargeRoomW && this.pack.state.soc < 0.98) {
      const extra = Math.min(chargeRoomW + batteryDcW, this.settings.gridChargeCurrentA * vb);
      if (extra > 0) {
        batteryDcW -= extra;
        gridW += extra / eta;
      }
    }

    // ---- battery current through the real circuit
    const invCurrent = vb > 1 ? batteryDcW / vb : 0;
    const bus = solveBatteryBus(this.wires, this.switches, this.pack, invCurrent);
    this.inverterCurrent = invCurrent;
    if (this.dcTrip.step(bus.breakerCurrent, dt) && this.switches.dcBreaker) {
      this.switches.dcBreaker = false;
      this.raise('breakerOverload', '125 A battery breaker');
    }
    this.pack.step(bus.packCurrent, dt);

    // ---- AC voltages and currents
    this.acSolved = solveAcCircuit({
      wires: this.wires, sw: this.switches, atsLinks: ac.atsLinks, gridVoltage: g,
      inverterOutputOn: outputOn, gridConnected: gridOk, inverterVoltage: vOut,
      injectedW: outputOn && gridOk ? servedLoad + ctLoad - gridW : 0,
      loadW: demand,
    });
    const gridA = this.acSolved.gridBreakerCurrent;
    if (this.gridTrip.step(gridA, dt) && this.switches.gridBreaker) {
      this.switches.gridBreaker = false;
      this.raise('breakerOverload', '20 A grid breaker');
    }
    const hot = this.wires.find((w) => {
      const amps = Math.max(bus.wireCurrents.get(w.id) ?? 0, this.acSolved!.wireCurrent(w.id));
      return amps > cableRating(w.mm2 ?? defaultCable(w.a, w.b).mm2);
    });
    if (hot) transient.add('cableOverload');

    // ---- energy counters (kWh)
    const h = dt / 3600 / 1000;
    this.energy.pv += pvW * h;
    this.energy.load += (servedLoad + gridDirectLoad) * h;
    const gridNet = gridW + gridDirectLoad - ctLoad;
    if (gridNet > 0) this.energy.gridImport += gridNet * h;
    else this.energy.gridExport += -gridNet * h;
    if (batteryDcW > 0) this.energy.batteryOut += batteryDcW * h;
    else this.energy.batteryIn += -batteryDcW * h;

    // Log a condition when it begins, not for as long as it lasts. One that flickers is logged once a minute at most.
    for (const f of transient) {
      if (!this.present.has(f) && !this.events.some((e) => e.fault === f && this.t - e.t < 60)) this.events.push({ t: this.t, fault: f });
    }
    this.present = transient;
    const active = [...new Set([...this.latched, ...transient])];
    this.lastAc = ac;
    return this.snapshot(
      { ...pv, powerW: pvW },
      servedLoad,
      gridNet,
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

  get clockHour(): number {
    return (this.settings.startHour + this.t / 3600) % 24;
  }

  private activeSlot(): TouSlot | null {
    const { enabled, slots } = this.settings.timeOfUse;
    if (!enabled || !slots.length) return null;
    const sorted = [...slots].sort((x, y) => x.fromHour - y.fromHour);
    return [...sorted].reverse().find((s) => s.fromHour <= this.clockHour) ?? sorted[sorted.length - 1];
  }

  /** Global scan on start, every interval, or when wiring or shading changes. */
  private needsScan(): boolean {
    const key = JSON.stringify([this.wires.map((w) => w.id), this.array.modules.map((m) => m.shade), Math.round(this.conditions.irradiance / 50)]);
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
      // A stopped plant delivers nothing, but its string is still live.
      pv: pv && !this.halted ? pv : { state: 'no-pv', point: { v: pv?.voc ?? 0, i: 0, p: 0 }, voc: pv?.voc ?? 0, available: 0, powerW: 0 },
      battery: {
        soc: this.pack.state.soc,
        voltage: this.pack.state.bmsOpen ? 0 : v,
        current,
        powerW: current * v,
        bmsOpen: this.pack.state.bmsOpen,
        bmsComms,
        lowSocLatched: this.lowSoc,
        portVoltage: this.lastPort,
      },
      spd: { dc: this.spdSpent.dc ? 'spent' : 'ok', ac: this.spdSpent.ac ? 'spent' : 'ok' },
      gridBreakerCurrent: this.acSolved?.gridBreakerCurrent ?? 0,
      clockHour: this.clockHour,
      ac: {
        dbFeed: ac?.dbFeed ?? 'none',
        dbVoltage: outputOn || ac?.dbFeed === 'grid' ? (this.acSolved?.boardVoltage ?? 0) : 0,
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
   * Multimeter between two terminals. Voltage readings come from a solve of the
   * circuit at its present operating point, cable drops included. Probes on
   * circuits with no common reference read about 0 V, as a real meter would.
   */
  measure(a: string, b: string, mode: MeterMode): MeterReading {
    const ta = TERMINAL.get(a);
    const tb = TERMINAL.get(b);
    if (!ta || !tb) throw new Error('Unknown terminal');
    if (a === b) return mode === 'ohm' ? { value: 0 } : { value: 0, note: 'Both probes are on the same terminal' };
    if (ta.domain === 'comm' || tb.domain === 'comm') return { value: 0, note: 'Data port: nothing to read with a multimeter' };
    if (mode === 'ohm') return this.measureOhms(a, b);
    if (mode === 'ac') return this.measureAc(a, b);
    return this.measureDc(a, b);
  }

  private measureAc(a: string, b: string): MeterReading {
    if (!isAcSide(a) || !isAcSide(b)) return { value: 0, note: 'Meter is on AC, this is a DC circuit' };
    const va = this.acSolved?.voltage(a);
    const vb = this.acSolved?.voltage(b);
    if (va === undefined || vb === undefined) return { value: 0, note: 'Nothing is connected to one of these terminals' };
    return { value: Math.abs(va - vb) };
  }

  private measureDc(a: string, b: string): MeterReading {
    if (!this.dcConnected(a, b)) {
      const isAc = [a, b].every(isAcSide) && [a, b].some((id) => TERMINAL.get(id)!.domain === 'ac');
      return { value: 0, note: isAc ? 'Meter is on DC, this is an AC circuit' : 'No common reference between these points' };
    }
    const pvSide = [a, b].some((id) => TERMINAL.get(id)!.domain === 'pv') || !this.dcBatteryCircuitHas(a);
    if (pvSide) {
      const loaded = this.lastPvV > 0;
      const at = this.array.potentials(this.wires, this.switches, this.conditions, loaded ? this.lastPvV : null);
      return { value: (at(a) ?? 0) - (at(b) ?? 0), note: loaded ? 'Inverter is loading the string' : undefined };
    }
    const bus = solveBatteryBus(this.wires, this.switches, this.pack, this.inverterCurrent);
    return { value: (bus.potential(a) ?? 0) - (bus.potential(b) ?? 0) };
  }

  private dcNets(): Nets {
    const nets = new Nets(this.wires, closedLinks(this.switches));
    for (const m of MODULE_IDS) nets.union(`${m}_p`, `${m}_n`);
    nets.union('bat_p', 'bat_n');
    if (this.lastPvV > 0) nets.union('inv_mppt_p', 'inv_mppt_n');
    return nets;
  }

  private dcConnected(a: string, b: string): boolean {
    const nets = this.dcNets();
    if (!nets.same(a, b)) return false;
    return nets.members(a).some((id) => id === 'bat_p' || /^m\d_p$/.test(id));
  }

  private dcBatteryCircuitHas(id: string): boolean {
    return this.dcNets().same(id, 'bat_p');
  }

  /** Resistance test: refuses on a live circuit, otherwise pushes 1 A through the dead wiring. */
  private measureOhms(a: string, b: string): MeterReading {
    const live = Math.max(Math.abs(this.measureDc(a, b).value), this.measureAc(a, b).value);
    if (live > 1) return { value: NaN, state: 'live', note: 'Circuit is live. Isolate it before a resistance test' };
    const c = new Circuit();
    const links = closedLinks(this.switches, this.lastAc?.atsLinks ?? []);
    const ac = stampAcWiring(c, this.wires, links);
    for (const w of this.wires) if (!ac.has(w.id) && w.a !== w.b) c.resistor(w.a, w.b, wireResistance(w));
    for (const l of links) if (!(isAcSide(l.a) && isAcSide(l.b))) c.resistor(l.a, l.b, l.resistance);
    const demand = this.loads.filter((l) => l.on).reduce((sum, l) => sum + l.watts, 0);
    if (demand > 0) c.resistor('db_l', 'db_n', loadResistance(demand));
    c.currentSource(b, a, 1e-3, 'meter');
    const r = c.solve();
    const ohms = Math.abs(c.voltage(r, a) - c.voltage(r, b)) / 1e-3;
    return ohms > 1e6 ? { value: Infinity, state: 'open', note: 'Open circuit' } : { value: ohms };
  }
}

function cableRating(mm2: number): number {
  const table = CABLE_RATING_A.value;
  return (table.filter(([size]) => size <= mm2).pop() ?? table[0])[1];
}
