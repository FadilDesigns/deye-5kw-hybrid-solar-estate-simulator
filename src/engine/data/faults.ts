/**
 * Events the simulated system can raise. `inverterCode` is the code the real
 * inverter shows, where the manual confirms it; null means "to be confirmed
 * from the Deye manual" and the LCD shows the description instead.
 */
export type Severity = 'info' | 'warning' | 'fault' | 'hazard';

export interface FaultDef {
  id: string;
  severity: Severity;
  title: string;
  inverterCode: string | null;
  /** What the learner sees happen. */
  consequence: string;
  /** Why it happens, for the debrief (not shown until after the attempt). */
  explanation: string;
  /** IEC procedure or rule the learner should connect it to. */
  reference: string;
}

const f = (d: FaultDef) => d;

export const FAULTS = {
  batteryShortNoProtection: f({
    id: 'batteryShortNoProtection', severity: 'hazard', inverterCode: null,
    title: 'Battery short circuit with no overcurrent protection',
    consequence: 'Thousands of amps flow; cables overheat and can ignite. Simulation stopped.',
    explanation: 'A LiFePO4 pack can deliver several kA into a short. Only a correctly rated DC breaker or fuse in the positive conductor, close to the battery, limits the damage.',
    reference: 'IEC 60364-4-43 overcurrent protection; battery installation guidance in IEC 62485-5',
  }),
  batteryShortTripped: f({
    id: 'batteryShortTripped', severity: 'fault', inverterCode: null,
    title: 'DC breaker tripped on a battery short circuit',
    consequence: 'The 125 A DC breaker opened magnetically. Find the short before resetting it.',
    explanation: 'The fault current exceeded the breaker magnetic threshold, so it opened in milliseconds.',
    reference: 'IEC 60898-2 / 60947-2 DC breaker characteristics',
  }),
  batteryReversePolarity: f({
    id: 'batteryReversePolarity', severity: 'hazard', inverterCode: null,
    title: 'Battery connected to the inverter with reversed polarity',
    consequence: 'Reverse current flows through the inverter input stage; internal damage is likely.',
    explanation: 'Battery + must land on BAT+ and - on BAT-. Verify polarity with a meter before closing the DC breaker.',
    reference: 'IEC 62446-1 polarity verification (applied to the battery circuit)',
  }),
  batteryOutOfRange: f({
    id: 'batteryOutOfRange', severity: 'fault', inverterCode: null,
    title: 'Battery voltage outside inverter range',
    consequence: 'Inverter will not start from the battery.',
    explanation: 'The inverter battery input accepts about 40-60 V.',
    reference: 'Inverter datasheet battery input range',
  }),
  bmsTrip: f({
    id: 'bmsTrip', severity: 'fault', inverterCode: null,
    title: 'Battery BMS has disconnected the pack',
    consequence: 'Battery reads 0 V at its terminals until the BMS is reset.',
    explanation: 'The BMS opens its contactor on over-current, over-voltage or under-voltage to protect the cells.',
    reference: 'Battery manufacturer BMS protection settings',
  }),
  noBmsComms: f({
    id: 'noBmsComms', severity: 'warning', inverterCode: null,
    title: 'No BMS communication',
    consequence: 'Inverter falls back to voltage-based battery control; SoC reading is estimated.',
    explanation: 'With a lithium battery the CAN/RS485 link lets the BMS set charge limits. Without it, charging can overshoot.',
    reference: 'Inverter manual: lithium battery communication',
  }),
  pvBelowStart: f({
    id: 'pvBelowStart', severity: 'warning', inverterCode: null,
    title: 'PV voltage below start-up voltage',
    consequence: 'PV input stays idle; no solar power.',
    explanation: 'The string voltage at the inverter is below the start-up voltage. Put more modules in series.',
    reference: 'IEC 62548-1 string sizing against inverter MPPT range',
  }),
  pvOverVoltage: f({
    id: 'pvOverVoltage', severity: 'hazard', inverterCode: null,
    title: 'PV open-circuit voltage above inverter maximum',
    consequence: 'Inverter input is over-stressed and can fail permanently.',
    explanation: 'Voc rises in cold weather. Size the string using Voc at the lowest expected cell temperature.',
    reference: 'IEC 62548-1 maximum PV voltage, corrected for minimum temperature',
  }),
  pvReversePolarity: f({
    id: 'pvReversePolarity', severity: 'fault', inverterCode: null,
    title: 'PV string polarity reversed at the inverter',
    consequence: 'Inverter reads a negative PV voltage and will not operate the input.',
    explanation: 'Check polarity at the isolator before connecting the inverter.',
    reference: 'IEC 62446-1 clause 6.4 polarity test',
  }),
  pvOverCurrent: f({
    id: 'pvOverCurrent', severity: 'warning', inverterCode: null,
    title: 'PV current above the MPPT input rating',
    consequence: 'Inverter clips the current; extra parallel strings give no extra power.',
    explanation: 'Each MPPT input has a maximum operating and short-circuit current.',
    reference: 'Inverter datasheet MPPT current limits',
  }),
  pvShortCircuit: f({
    id: 'pvShortCircuit', severity: 'warning', inverterCode: null,
    title: 'PV string short-circuited',
    consequence: 'String current flows at about Isc but the breaker does not trip.',
    explanation: 'PV modules are current-limited sources: a short only draws about 1.0-1.25 × Isc, below most breaker ratings. Breakers do not protect against this; correct wiring and inspection do.',
    reference: 'IEC 62548-1 overcurrent protection for PV arrays',
  }),
  pvEarthFault: f({
    id: 'pvEarthFault', severity: 'fault', inverterCode: null,
    title: 'PV conductor connected to earth (insulation fault)',
    consequence: 'Inverter insulation check fails and it will not connect.',
    explanation: 'The inverter measures PV insulation resistance to earth before starting. A conductor touching earth makes it fail.',
    reference: 'IEC 62446-1 insulation resistance test',
  }),
  dcToAcCross: f({
    id: 'dcToAcCross', severity: 'hazard', inverterCode: null,
    title: 'DC conductor connected to an AC conductor',
    consequence: 'Mixed DC and AC circuits: severe damage and shock risk.',
    explanation: 'DC and AC circuits must be kept separate and clearly identified.',
    reference: 'IEC 60364-7-712 segregation of DC and AC circuits',
  }),
  pvToBatteryCross: f({
    id: 'pvToBatteryCross', severity: 'hazard', inverterCode: null,
    title: 'PV circuit connected to the battery circuit',
    consequence: 'Up to the full string voltage is applied to the 51 V battery bus.',
    explanation: 'PV goes only to the inverter PV input; the inverter controls charging.',
    reference: 'Inverter manual wiring diagram',
  }),
  powerToComms: f({
    id: 'powerToComms', severity: 'hazard', inverterCode: null,
    title: 'Power conductor landed on a communication port',
    consequence: 'Communication electronics destroyed.',
    explanation: 'The BMS port carries low-voltage signals only.',
    reference: 'Inverter manual: communication cable',
  }),
  acShortTripped: f({
    id: 'acShortTripped', severity: 'fault', inverterCode: null,
    title: 'Grid breaker tripped on a short circuit',
    consequence: 'The 20 A grid breaker opened. Find the short before resetting it.',
    explanation: 'Line touching neutral or earth draws a very large fault current.',
    reference: 'IEC 60364-4-41 automatic disconnection of supply',
  }),
  acShortNoProtection: f({
    id: 'acShortNoProtection', severity: 'hazard', inverterCode: null,
    title: 'AC short circuit with no breaker in the path',
    consequence: 'The utility fuse or the meter tails take the fault. Simulation stopped.',
    explanation: 'Every circuit from the supply must pass through a protective device sized for the cable.',
    reference: 'IEC 60364-4-43',
  }),
  inverterOutputShort: f({
    id: 'inverterOutputShort', severity: 'fault', inverterCode: null,
    title: 'Inverter output short circuit',
    consequence: 'Inverter shuts down its output to protect itself.',
    explanation: 'The inverter limits its own output current and stops when the load side is shorted.',
    reference: 'Inverter manual: output short-circuit protection',
  }),
  backfeed: f({
    id: 'backfeed', severity: 'hazard', inverterCode: null,
    title: 'Inverter output connected to the grid supply',
    consequence: 'The inverter LOAD output is tied to the utility; it can back-feed the street during an outage, endangering line workers.',
    explanation: 'The LOAD port is the backup output and must never connect to the grid side. Grid goes only to the GRID port.',
    reference: 'IEC 62109-2 / anti-islanding requirements; grid connection rules',
  }),
  lnSwapped: f({
    id: 'lnSwapped', severity: 'warning', inverterCode: null,
    title: 'Line and neutral swapped',
    consequence: 'System works, but switches and breakers now disconnect neutral instead of line, leaving appliances live when "off".',
    explanation: 'Keep L on L and N on N throughout; check polarity at every terminal.',
    reference: 'IEC 60364-6 initial verification: polarity',
  }),
  noEarth: f({
    id: 'noEarth', severity: 'warning', inverterCode: null,
    title: 'Equipment not earthed',
    consequence: 'An internal fault would leave the metal case live.',
    explanation: 'Inverter, SPDs and the distribution board must be bonded to the main earth bar.',
    reference: 'IEC 60364-5-54 earthing and protective conductors',
  }),
  spdNotEarthed: f({
    id: 'spdNotEarthed', severity: 'warning', inverterCode: null,
    title: 'Surge protector installed but not earthed',
    consequence: 'The SPD cannot divert a surge, so it gives no protection.',
    explanation: 'An SPD works by diverting surge current to earth through a short, direct conductor.',
    reference: 'IEC 61643-32 SPD selection and installation for PV',
  }),
  gridOutOfRange: f({
    id: 'gridOutOfRange', severity: 'info', inverterCode: null,
    title: 'Grid voltage outside the inverter window',
    consequence: 'Inverter disconnects from the grid and runs the loads from PV and battery.',
    explanation: 'Grid protection settings disconnect when voltage leaves the allowed window.',
    reference: 'Inverter grid protection settings',
  }),
  overload: f({
    id: 'overload', severity: 'fault', inverterCode: null,
    title: 'Inverter overload',
    consequence: 'Backup output shuts down when the load exceeds the inverter rating with no grid.',
    explanation: 'Off-grid, the inverter alone supplies the load, up to its rated power.',
    reference: 'Inverter datasheet rated output',
  }),
  breakerOverload: f({
    id: 'breakerOverload', severity: 'fault', inverterCode: null,
    title: 'Breaker tripped on overload',
    consequence: 'A breaker carried more than its rating for too long, heated up and opened.',
    explanation: 'The thermal part of a breaker follows heat, not just current: a small overload takes minutes to trip it, a large one takes seconds. Reduce the load before closing it again.',
    reference: 'IEC 60898-1 time-current characteristic; IEC 60364-4-43 overload protection',
  }),
  cableOverload: f({
    id: 'cableOverload', severity: 'warning', inverterCode: null,
    title: 'Cable carries more than its rated current',
    consequence: 'The cable runs hot; its insulation ages and can fail.',
    explanation: 'Cable size must be chosen so that load current is at or below the breaker rating, and the breaker rating is at or below the cable rating.',
    reference: 'IEC 60364-4-43 and IEC 60364-5-52 current-carrying capacity',
  }),
  surgeClamped: f({
    id: 'surgeClamped', severity: 'info', inverterCode: null,
    title: 'Surge diverted to earth',
    consequence: 'The surge protector held the voltage below what the inverter can withstand.',
    explanation: 'The SPD switched to a low impedance and sent the surge to the earth bar. What the inverter sees is the SPD protection level plus the voltage across its leads, so keep those leads short.',
    reference: 'IEC 60364-5-53 clause 534; IEC 61643-32',
  }),
  spdSpent: f({
    id: 'spdSpent', severity: 'warning', inverterCode: null,
    title: 'Surge protector cartridge used up',
    consequence: 'The status flag turned red. The next surge will not be diverted.',
    explanation: 'A surge above the nominal discharge current stresses the cartridge and its disconnector opens. Isolate the circuit and fit a new cartridge.',
    reference: 'IEC 61643-11 and 61643-31 SPD end-of-life indication',
  }),
  surgeDamage: f({
    id: 'surgeDamage', severity: 'hazard', inverterCode: null,
    title: 'Surge reached the inverter',
    consequence: 'The voltage at an inverter input went above its impulse withstand. The inverter is damaged.',
    explanation: 'There was no working path to earth in front of the inverter: the SPD was missing, not earthed, used up, or its leads were too long.',
    reference: 'IEC 60664-1 impulse withstand; IEC 61643-32',
  }),
  lowBattery: f({
    id: 'lowBattery', severity: 'info', inverterCode: null,
    title: 'Battery at shutdown SoC',
    consequence: 'Inverter stops discharging the battery.',
    explanation: 'The inverter stops discharging at the configured shutdown SoC to protect the battery.',
    reference: 'Inverter battery settings',
  }),
} as const;

export type FaultId = keyof typeof FAULTS;
