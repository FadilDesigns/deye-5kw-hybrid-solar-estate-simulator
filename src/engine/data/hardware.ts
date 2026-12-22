import { sourced } from './sourced';

/**
 * Product naming lives here only, so the brand can be swapped for a generic
 * name in one place if permission to use it is not granted (see DECISIONS.md).
 */
export const BRANDING = {
  inverterName: 'Deye SUN-5K-SG03LP1-EU',
  inverterShortName: 'Deye SUN-5K',
  batteryName: '5.12 kWh LiFePO4 (51.2 V 100 Ah)',
};

const DS_SEARCH =
  'Deye SUN-(3.6-6)K-SG03LP1 datasheet, as quoted in search results (deyeinverter.com PDF not reachable from build environment)';
const TYPICAL = 'Typical engineering value for this class of product';

/** Inverter parameters. Primary source still to be read: official datasheet and manual. */
export const INVERTER = {
  pv: {
    startupVoltage: sourced(125, 'V', DS_SEARCH, false, 'One source shows 120 V for the 5K'),
    mpptMinVoltage: sourced(150, 'V', DS_SEARCH, false),
    mpptMaxVoltage: sourced(425, 'V', DS_SEARCH, false),
    fullLoadMinVoltage: sourced(300, 'V', DS_SEARCH, false),
    ratedInputVoltage: sourced(370, 'V', DS_SEARCH, false),
    maxInputVoltage: sourced(500, 'V', DS_SEARCH, false),
    maxInputPower: sourced(6500, 'W', DS_SEARCH, false),
    mpptCount: sourced(2, '', DS_SEARCH, false),
    maxOperatingCurrentPerMppt: sourced(13, 'A', DS_SEARCH, false, 'Sources conflict (13 A vs 18 A)'),
    maxShortCircuitCurrentPerMppt: sourced(17, 'A', DS_SEARCH, false, 'Sources conflict'),
  },
  battery: {
    minVoltage: sourced(40, 'V', TYPICAL, false, 'Deye LV hybrids list 40-60 V; confirm'),
    maxVoltage: sourced(60, 'V', TYPICAL, false),
    maxChargeCurrent: sourced(120, 'A', 'Legacy simulator label', false),
    maxDischargeCurrent: sourced(120, 'A', 'Legacy simulator label', false),
  },
  ac: {
    ratedPower: sourced(5000, 'W', 'Model name SUN-5K', true),
    nominalVoltage: sourced(230, 'V', 'NEMSA notice: 230 V 50 Hz low voltage in Nigeria', true),
    frequency: sourced(50, 'Hz', 'NEMSA notice', true),
    gridVoltageLow: sourced(185, 'V', 'Legacy simulator', false, 'Read grid protection defaults from manual'),
    gridVoltageHigh: sourced(265, 'V', 'Legacy simulator', false),
    maxPassthroughCurrent: sourced(35, 'A', TYPICAL, false),
  },
  losses: {
    /** Loss model Ploss = p0 + p1*P + p2*P^2 (Driesse-style), fitted to ~96-97 % peak. */
    p0: sourced(30, 'W', 'Fitted so peak efficiency is about 96.6 %', false),
    p1: sourced(0.01, '', 'Fitted', false),
    p2: sourced(5.1e-6, '1/W', 'Fitted', false),
    batteryConverterEfficiency: sourced(0.97, '', TYPICAL, false),
    idleConsumption: sourced(40, 'W', TYPICAL, false),
  },
};

/**
 * Generic 450 W module typical of 144 half-cell mono PERC panels. Not a named
 * product; replace with the datasheet of the panel used in the course.
 */
export const PV_MODULE = {
  pmax: sourced(450, 'W', TYPICAL, false),
  voc: sourced(49.5, 'V', TYPICAL, false),
  isc: sourced(11.6, 'A', TYPICAL, false),
  vmp: sourced(41.5, 'V', TYPICAL, false),
  imp: sourced(10.85, 'A', TYPICAL, false),
  cellsInSeries: sourced(72, '', '144 half-cells = 72 cell-equivalents in series', false),
  bypassDiodes: sourced(3, '', TYPICAL, false),
  tempCoeffVoc: sourced(-0.0027, '1/K', TYPICAL, false),
  tempCoeffIsc: sourced(0.00048, '1/K', TYPICAL, false),
  noct: sourced(45, '°C', TYPICAL, false),
};

/**
 * 16S LiFePO4 pack. OCV curve is a typical LFP shape; fit to the open A123
 * dataset (Mendeley p8kf893yv3) or the battery supplier's curve before release.
 */
export const BATTERY = {
  capacityAh: sourced(100, 'Ah', 'Product name 51.2 V 100 Ah', true),
  cellsInSeries: sourced(16, '', '51.2 V / 3.2 V nominal', true),
  r0: sourced(0.015, 'Ω', TYPICAL, false, 'Pack ohmic resistance'),
  r1: sourced(0.01, 'Ω', TYPICAL, false),
  c1: sourced(3000, 'F', TYPICAL, false, 'Gives a 30 s polarisation time constant'),
  cellVmin: sourced(2.5, 'V', TYPICAL, false),
  cellVmax: sourced(3.65, 'V', TYPICAL, false),
  bmsMaxChargeCurrent: sourced(100, 'A', TYPICAL, false),
  bmsMaxDischargeCurrent: sourced(100, 'A', TYPICAL, false),
  /** Cell open-circuit voltage vs state of charge (fraction 0..1). */
  ocvCurve: sourced(
    [
      [0.0, 2.8], [0.05, 3.1], [0.1, 3.2], [0.2, 3.25], [0.3, 3.28], [0.4, 3.29],
      [0.5, 3.3], [0.6, 3.31], [0.7, 3.32], [0.8, 3.33], [0.9, 3.35], [0.95, 3.38], [1.0, 3.45],
    ] as [number, number][],
    'V',
    'Typical LiFePO4 curve shape',
    false,
  ),
};

/** Protection devices in the reference installation. */
export const PROTECTION = {
  dcBatteryBreakerRating: sourced(125, 'A', 'Reference design', true),
  pvBreakerRating: sourced(32, 'A', 'Reference design', true),
  gridBreakerRating: sourced(20, 'A', 'Reference design', true),
  /** DC breaker magnetic trip as a multiple of rating. */
  magneticTripMultiple: sourced(10, '×In', TYPICAL, false),
  /** Pack current above which the simulator treats the battery circuit as shorted. */
  batteryShortCurrent: sourced(300, 'A', TYPICAL, false, 'Three times the BMS discharge limit'),
  /**
   * Thermal trip: first-order heating model. Together these satisfy the
   * conventional points usually quoted for IEC 60898-1: no trip at 1.13 In,
   * trip within 1 h at 1.45 In, trip between 1 s and 60 s at 2.55 In.
   */
  thermalTripHeat: sourced(1.45, '×In²', 'Fitted to the IEC 60898-1 conventional points', false, 'Check the points against the standard'),
  thermalTimeConstant: sourced(120, 's', 'Fitted to the IEC 60898-1 conventional points', false),
};

/** Supply and AC circuit impedances used for voltage drop. */
export const AC_CIRCUIT = {
  supplyLoopImpedance: sourced(
    0.35, 'Ω', 'Maximum external loop impedance commonly declared for TN-C-S supplies (UK practice)', false,
    'Site value must be measured',
  ),
  inverterOutputImpedance: sourced(0.02, 'Ω', TYPICAL, false),
  passthroughImpedance: sourced(0.01, 'Ω', TYPICAL, false, 'Grid relay and internal wiring, per conductor'),
};

/** Continuous current rating of copper PVC cable, two loaded conductors, clipped direct. */
export const CABLE_RATING_A = sourced(
  [
    [1.5, 19.5], [2.5, 27], [4, 36], [6, 46], [10, 63], [16, 85], [25, 112], [35, 138], [50, 168],
  ] as [number, number][],
  'A',
  'IEC 60364-5-52 Table B.52.4 method C, values as commonly quoted',
  false,
  'Check against the published table; no correction for heat or grouping',
);

/** Surge test. A surge splits between the two conductors of the circuit it arrives on. */
export const SURGE = {
  frontTime: sourced(8e-6, 's', '8/20 µs current wave (IEC 61643 test wave)', false),
  leadInductance: sourced(1e-6, 'H/m', 'Common rule of thumb for a straight conductor', false),
  dcProtectionLevel: sourced(2200, 'V', TYPICAL, false, 'Up of a 600 V DC Type 2 SPD; read from the SPD used'),
  acProtectionLevel: sourced(1500, 'V', TYPICAL, false, 'Up of a 275 V AC Type 2 SPD; read from the SPD used'),
  nominalDischargeCurrent: sourced(20000, 'A', TYPICAL, false, 'In per pole; read from the SPD used'),
  dcWithstand: sourced(4000, 'V', 'IEC 60664-1 rated impulse voltage, 600 V system, category II', false, 'Check table'),
  acWithstand: sourced(4000, 'V', 'IEC 60664-1 rated impulse voltage, 300 V system, category III', false, 'Check table'),
  /** Conductor-to-earth voltage with nothing to divert the surge. */
  unprotectedVoltage: sourced(6000, 'V', TYPICAL, false),
  inducedCurrent: sourced(5000, 'A', 'Training case: surge induced by a nearby strike', false),
  severeCurrent: sourced(50000, 'A', 'Training case: strike close to the building', false),
};

/** Copper resistivity at 20 °C. */
export const COPPER_RESISTIVITY = 1.72e-8; // Ω·m
