import { ALL_ON } from '../app/installation';
import { referenceWiring } from '../engine/system/reference';
import type { Evidence, Measurement, ObserveStep, Scenario } from './types';

const pair = (m: Measurement, a: string, b: string) => (m.red === a && m.black === b) || (m.red === b && m.black === a);
const between = (m: Measurement, x: string[], y: string[]) =>
  (x.includes(m.red) && y.includes(m.black)) || (y.includes(m.red) && x.includes(m.black));
/** Last reading the learner took across these two terminals during this step. */
const reads = (a: string, b: string, mode: Measurement['mode'] = 'dc') => (e: Evidence): number | null => {
  const m = e.measurements.filter((x) => x.mode === mode && pair(x, a, b)).pop();
  return m && Number.isFinite(m.reading.value) ? m.reading.value : null;
};
const EARTH = ['pe_1', 'pe_2', 'pe_3', 'pe_4', 'pe_5', 'pe_6', 'inv_pe', 'db_pe'];

const without = (wires: [string, string][], ...drop: string[]) => wires.filter(([a, b]) => !drop.includes(`${a}-${b}`));

const S1: Scenario = {
  id: 'S1', mode: 'guided', title: 'Wire the battery safely', minutes: 8, camera: 'control',
  brief: 'The inverter and battery are on the wall. Nothing is connected. Wire the battery, prove the polarity, then switch on.',
  outcomes: ['LO2'],
  setup: { wires: [['inv_pe', 'pe_1']], loads: [] },
  steps: [
    {
      kind: 'do', title: 'Wire the negative side', body: 'Join battery (-) to the negative busbar, then the busbar to inverter BAT (-).',
      done: (e) => e.nets().same('bat_n', 'inv_bat_n'),
      show: [['bat_n', 'nbus_1'], ['nbus_2', 'inv_bat_n']],
      hints: [
        'Look at the copper bar between the battery and the inverter.',
        'A busbar gives every negative conductor one shared return point.',
        'You need two cables: battery to busbar, and busbar to inverter.',
        'Join Battery (-) to Negative busbar stud 1, then Negative busbar stud 2 to Inverter BAT (-).',
      ],
    },
    {
      kind: 'do', title: 'Wire the positive side through the breaker', body: 'The breaker must sit between battery (+) and inverter BAT (+). Leave it off.',
      done: (e) => !e.nets({ dcBreaker: false }).same('bat_p', 'inv_bat_p') && e.nets({ dcBreaker: true }).same('bat_p', 'inv_bat_p'),
      show: [['bat_p', 'dcbrk_line'], ['dcbrk_load', 'inv_bat_p']],
      hints: [
        'Find the 125 A breaker beside the busbar.',
        'Overcurrent protection goes in the positive conductor, close to the source.',
        'If a cable runs from battery (+) straight to the inverter, the breaker protects nothing. Remove it.',
        'Join Battery (+) to the breaker battery side, then the breaker inverter side to Inverter BAT (+).',
      ],
    },
    {
      kind: 'do', title: 'Connect the data cable', body: 'Join the battery BMS port to the inverter BMS port.',
      done: (e) => e.nets().same('bat_bms', 'inv_bms'),
      show: [['bat_bms', 'inv_bms']],
      hints: [
        'Look for the two ports that carry data, not power.',
        'A lithium battery tells the inverter its limits over this link.',
        'Both ends are labelled BMS.',
        'Join Battery BMS port to Inverter BMS port.',
      ],
    },
    {
      kind: 'predict', id: 'open', label: 'Voltage across inverter BAT (+) and (-)', unit: 'V',
      title: 'Predict: breaker off', body: 'The breaker is still off. What will the meter read across the inverter battery terminals?',
    },
    {
      kind: 'observe', of: 'open', title: 'Now measure it', tolerance: 1,
      body: 'Set the meter to V DC. Put one probe on Inverter BAT (+) and the other on Inverter BAT (-).',
      value: reads('inv_bat_p', 'inv_bat_n'),
      explain: 'With the breaker off, no battery voltage should reach the inverter. If you read about 53 V here, something bypasses the breaker.',
      show: [['inv_bat_p', 'inv_bat_n']],
      hints: [
        'Use the multimeter, set to V DC.',
        'A voltmeter reads the difference between two points, so it needs two probes.',
        'Red probe on Inverter BAT (+), black probe on Inverter BAT (-).',
        'In the meter, choose the red and black terminals from the two lists. The reading appears at once.',
      ],
    },
    {
      kind: 'do', title: 'Prove the polarity before you switch on', body: 'Measure from the battery side of the breaker to Inverter BAT (-). Red probe on the breaker. The reading must be positive.',
      done: (e) => e.measurements.some((m) => m.mode === 'dc' && m.red === 'dcbrk_line' && ['inv_bat_n', 'nbus_1', 'nbus_2', 'bat_n'].includes(m.black) && m.reading.value > 40),
      show: [['dcbrk_line', 'inv_bat_n']],
      hints: [
        'You are checking the live side of an open breaker.',
        'A positive reading means the red probe is on the more positive point.',
        'If the sign is negative, the battery leads are swapped. Fix that first.',
        'Red probe on the 125 A breaker battery side, black probe on Inverter BAT (-).',
      ],
    },
    {
      kind: 'do', title: 'Switch on', body: 'Close the 125 A breaker, then press the inverter power button. Wait until the inverter runs.',
      done: (e) => e.snapshot?.inverter.state === 'running' && e.snapshot.battery.portVoltage > 40,
      hints: [
        'Both switches are in the Site tab, and on the equipment itself.',
        'The inverter needs a source before its button does anything.',
        'Breaker first, then the power button.',
        'Open the Site tab. Turn on "Battery breaker 125 A", then "Inverter power".',
      ],
    },
    {
      kind: 'choose', title: 'Explain it', body: 'Why does the breaker sit in the positive conductor close to the battery?',
      options: [
        { text: 'It limits the battery voltage to what the inverter can take', feedback: 'A breaker does not change voltage. It opens when the current is too high.' },
        { text: 'A short anywhere after it is cut off before the cable burns', correct: true, feedback: 'Yes. Only the short length of cable before the breaker is left unprotected, so you keep that length small.' },
        { text: 'It stops the battery from discharging at night', feedback: 'The inverter manages discharge. The breaker is there for faults and isolation.' },
      ],
    },
  ],
  summary: 'Order of work: negative, positive through the breaker, data, measure, then switch on. The measurement comes before the switch every time.',
};

const S2: Scenario = {
  id: 'S2', mode: 'guided', title: "Why won't the PV start?", minutes: 8, camera: 'canopy',
  brief: 'The array is wired and every switch is on. The sun is out. The inverter runs, but solar power stays at zero.',
  outcomes: ['LO1'],
  setup: { wires: referenceWiring('2S2P'), switches: ALL_ON },
  steps: [
    {
      kind: 'predict', id: 'string', label: 'Voltage across inverter PV1 (+) and (-)', unit: 'V',
      title: 'Predict the array voltage', body: 'Each panel gives about 45 V in this heat with nothing connected. The four panels are wired as two pairs: two in series, the pairs in parallel. What reaches the inverter?',
    },
    {
      kind: 'observe', of: 'string', title: 'Now measure it', tolerance: 8,
      body: 'Meter on V DC, probes on Inverter PV1 (+) and PV1 (-).',
      value: reads('inv_pv1_p', 'inv_pv1_n'),
      explain: 'Two panels in series add their voltage. Putting pairs in parallel adds current, not voltage.',
      show: [['inv_pv1_p', 'inv_pv1_n']],
      hints: [
        'Look at the voltage at the inverter PV terminals.',
        'Modules in series add voltage. In parallel they add current.',
        'Red probe on Inverter PV1 (+), black on Inverter PV1 (-), meter on V DC.',
        'Choose the two PV1 terminals in the meter lists.',
      ],
    },
    {
      kind: 'choose', title: 'Explain the zero', body: 'The inverter display says the PV voltage is below start-up. Why is there no solar power?',
      options: [
        { text: 'The array gives too little current', feedback: 'In parallel the current is doubled. Current is not what is missing.' },
        { text: 'The array voltage is below what the inverter needs to start', correct: true, feedback: 'Yes. The input stays idle until the string voltage passes the start-up value, whatever the current.' },
        { text: 'The sun is not strong enough', feedback: 'More sun raises the current a lot but the voltage only a little. It would not reach start-up.' },
      ],
      hints: [
        'Read the PV line on the inverter display.',
        'An inverter input has a voltage it needs before it wakes up.',
        'Compare your reading with the start-up voltage of 125 V.',
        'About 90 V is below 125 V, so the input never starts.',
      ],
    },
    {
      kind: 'do', title: 'Fix the array', body: 'Rewire the four panels so the inverter starts producing. Switch the PV breaker off first if you want to work the way you would on site.',
      done: (e) => (e.snapshot?.pv.powerW ?? 0) > 100,
      show: [['m2_n', 'm3_p'], ['m1_p', 'comb_p'], ['m4_n', 'comb_n']],
      hints: [
        'Look under the canopy, where the panel leads meet the combiner.',
        'You need more voltage, so more modules in one series string.',
        'Each (-) goes to the next (+). Only the first (+) and the last (-) go to the combiner.',
        'Remove Panel 2 (-) and Panel 3 (+) from the combiner bars, and join them to each other.',
      ],
    },
    {
      kind: 'choose', title: 'Take it further', body: 'A customer adds a second string of four panels in parallel with yours. What changes at the inverter?',
      options: [
        { text: 'The voltage doubles', feedback: 'Voltage doubles when you double the number in series.' },
        { text: 'The current doubles and the voltage stays the same', correct: true, feedback: 'Yes. Then you must check the current against the input limit of the inverter.' },
        { text: 'Nothing, the inverter only uses one string', feedback: 'Both strings feed the same input and add their current.' },
      ],
    },
  ],
  summary: 'Series sets the voltage, parallel sets the current. Size the string voltage first: it decides whether the inverter starts at all.',
};

const heldVoltage: ObserveStep = {
  kind: 'observe', of: 'held', title: 'Now measure it', tolerance: 6,
  body: 'Meter on V DC, probes on Inverter PV1 (+) and PV1 (-), with the inverter running.',
  value: reads('inv_pv1_p', 'inv_pv1_n'),
  explain: 'The cells are near 57 °C, not 25 °C. Hot cells lose voltage, so the best point of the string has slipped to about 148 V. The inverter cannot track below 150 V, so it sits on that floor.',
  show: [['inv_pv1_p', 'inv_pv1_n']],
  hints: [
    'Look at the voltage at the inverter PV terminals while it is running.',
    'Datasheet values are at 25 °C cell temperature. Cells in the sun are much hotter.',
    'Red probe on Inverter PV1 (+), black on Inverter PV1 (-), meter on V DC.',
    'Choose the two PV1 terminals in the meter lists.',
  ],
};

const S3: Scenario = {
  id: 'S3', mode: 'guided', title: 'Hot afternoon, low output', minutes: 10, camera: 'carport',
  brief: 'Four panels in series, a hot clear afternoon, 30 °C in the shade. It works, but it has no margin left. Find out why.',
  outcomes: ['LO1'],
  setup: { wires: referenceWiring('4S'), switches: ALL_ON, settings: { workMode: 'sellingFirst' }, conditions: { irradiance: 850, ambientC: 30 } },
  steps: [
    {
      kind: 'predict', id: 'held', label: 'String voltage while running', unit: 'V',
      title: 'Predict the working voltage', body: 'The datasheet gives 41.5 V per panel at maximum power, at 25 °C cell temperature. Four are in series. What voltage will the inverter hold this afternoon?',
    },
    heldVoltage,
    {
      kind: 'do', title: 'See the whole curve', body: 'Open the I-V tracer beside the multimeter and trace the string. Compare the power peak with the shaded tracking window.',
      done: (e) => (e.trace?.voc ?? 0) > 100,
      hints: [
        'The tracer is in the instrument area, next to the multimeter.',
        'The curve shows every voltage the string could work at, and the power at each.',
        'Find the top of the power curve and read the voltage below it.',
        'Choose "I-V tracer", then "Trace string".',
      ],
    },
    {
      kind: 'do', title: 'Cool the panels', body: 'In the Site tab, lower the air temperature until the string works clearly above 150 V.',
      done: (e) => e.snapshot?.pv.state === 'tracking' && e.snapshot.pv.point.v > 152,
      hints: [
        'You are looking for the air temperature slider.',
        'Silicon loses about a quarter of a percent of its voltage for each degree.',
        'Watch the PV voltage on the display while you move the slider.',
        'Set air temperature to about 15 °C or lower and wait for the next reading.',
      ],
    },
    {
      kind: 'choose', title: 'Change the design', body: 'You cannot cool the customer’s roof. What would you change?',
      options: [
        { text: 'Put the panels in parallel so each works on its own', feedback: 'That drops the voltage to one panel, far below start-up.' },
        { text: 'Put more panels in series', correct: true, feedback: 'Yes. A fifth panel lifts the hot working voltage to about 185 V. Then check the cold open-circuit voltage against the inverter maximum.' },
        { text: 'Fit a thicker cable', feedback: 'The cable loses less than one volt here. The heat costs about eighteen.' },
      ],
    },
  ],
  summary: 'Check a string at both ends of the temperature range: hottest for the bottom of the window, coldest for the maximum input voltage.',
};

const S7: Scenario = {
  id: 'S7', mode: 'diagnose', title: 'Appliances stay live when switched off', minutes: 8, camera: 'living',
  brief: 'The customer felt a tingle from a lamp that was switched off. Everything else works. Something is wrong between the changeover and the distribution board.',
  outcomes: ['LO7'],
  setup: {
    wires: [...without(referenceWiring('4S'), 'ats_out_l-db_l', 'ats_out_n-db_n'), ['ats_out_l', 'db_n'], ['ats_out_n', 'db_l']],
    switches: ALL_ON,
  },
  steps: [
    {
      kind: 'do', title: 'Gather evidence', body: 'Measure at the distribution board on V AC. Take line to neutral, and then each of them to earth.',
      done: (e) => {
        const ac = e.measurements.filter((m) => m.mode === 'ac');
        return ac.some((m) => between(m, ['db_l'], EARTH)) && ac.some((m) => between(m, ['db_n'], EARTH));
      },
      show: [['db_n', 'db_pe'], ['db_l', 'db_pe']],
      hints: [
        'Start at the board, since that is where the complaint is.',
        'Line to neutral reads the same whichever way round it is. Earth is your fixed reference.',
        'Measure L to earth and N to earth. One should be near 230 V, the other near 0 V.',
        'Meter on V AC. Probes on Distribution board N and Distribution board earth, then on L and earth.',
      ],
    },
    {
      kind: 'choose', title: 'Name the fault', body: 'What do your readings show?',
      options: [
        { text: 'The board has lost its earth', feedback: 'With no earth, neither reading would be a steady 230 V. One of yours was.' },
        { text: 'The neutral is broken', feedback: 'Then line to neutral would read about 0 V and nothing would run.' },
        { text: 'Line and neutral are swapped', correct: true, feedback: 'Yes. The neutral terminal is at 230 V to earth. Single-pole switches now cut the neutral and leave the appliance live.' },
        { text: 'The inverter output voltage is too high', feedback: 'Line to neutral is a normal 230 V.' },
      ],
    },
    {
      kind: 'do', title: 'Repair it', body: 'Find the two crossed conductors, put them right, and leave the board powered.',
      done: (e) => !!e.snapshot && !e.snapshot.active.includes('lnSwapped') && e.snapshot.ac.dbVoltage > 200,
      show: [['ats_out_l', 'db_l'], ['ats_out_n', 'db_n']],
      hints: [
        'Follow the two cables back from the board.',
        'The swap is wherever a line terminal is joined to a neutral terminal.',
        'Look at the two cables from the changeover output.',
        'Remove both cables between changeover output and board. Then join L to L and N to N.',
      ],
    },
    {
      kind: 'do', title: 'Prove the repair', body: 'Measure neutral to earth at the board again. It must be close to 0 V.',
      done: (e) => e.measurements.some((m) => m.mode === 'ac' && between(m, ['db_n'], EARTH) && m.reading.value < 5),
      show: [['db_n', 'db_pe']],
      hints: [
        'Repeat the test that showed the fault.',
        'A repair is only finished when the same measurement is right.',
        'Distribution board N to Distribution board earth, on V AC.',
        'Choose those two terminals in the meter lists.',
      ],
    },
  ],
  summary: 'A line to neutral test cannot find swapped polarity. Always test both conductors to earth.',
};

const S8: Scenario = {
  id: 'S8', mode: 'diagnose', title: 'The grid breaker keeps tripping', minutes: 8, camera: 'control',
  brief: 'The 20 A grid breaker trips the moment it is closed. The house is running from battery and solar for now.',
  outcomes: ['LO7'],
  setup: {
    wires: [...referenceWiring('4S'), ['gmcb_out_l', 'ats_grid_n']],
    switches: { ...ALL_ON, gridBreaker: false },
  },
  steps: [
    {
      kind: 'do', title: 'Test it dead', body: 'Keep the grid breaker off. Use the resistance setting between L and N on the outgoing side of the breaker.',
      done: (e) => e.measurements.some((m) => m.mode === 'ohm' && m.reading.value < 1 && between(m, ['gmcb_out_l', 'inv_grid_l', 'acspd_l', 'ats_grid_l'], ['gmcb_out_n', 'inv_grid_n', 'acspd_n', 'ats_grid_n'])),
      show: [['gmcb_out_l', 'gmcb_out_n']],
      hints: [
        'Voltage readings are no help here: the breaker is open, so there is none.',
        'A resistance test shows whether two conductors touch. The circuit must be dead first.',
        'Meter on Ω, one probe on Grid breaker out L, the other on Grid breaker out N.',
        'Choose those two terminals in the meter lists. A healthy circuit reads open.',
      ],
    },
    {
      kind: 'choose', title: 'Name the fault', body: 'What does the reading mean?',
      options: [
        { text: 'The circuit is overloaded', feedback: 'An overload trips after seconds or minutes, and its resistance is many ohms.' },
        { text: 'Line and neutral are joined after the breaker', correct: true, feedback: 'Yes. Close to zero ohms with the loads disconnected is a short circuit, so the breaker trips magnetically at once.' },
        { text: 'The breaker is worn out', feedback: 'It does what it should. Changing it would leave the short in place.' },
        { text: 'The surge protector needs a new cartridge', feedback: 'Its flag is green, and a healthy one reads open at this test voltage.' },
      ],
    },
    {
      kind: 'do', title: 'Find it, clear it, close the breaker', body: 'Look for the cable that joins a line terminal to a neutral terminal. Remove it, then close the grid breaker. It must stay closed.',
      done: (e) => !!e.snapshot?.switches.gridBreaker && e.snapshot.ac.gridAtInverter,
      show: [['gmcb_out_l', 'ats_grid_n']],
      hints: [
        'Split the problem: the short is in one of the branches that leave the breaker.',
        'Three branches leave it: to the inverter, to the surge protector and to the changeover.',
        'Look at the changeover grid side. Its N terminal has two cables on it.',
        'Remove the cable from Grid breaker out L to Changeover grid-side N. Then close the grid breaker.',
      ],
    },
    {
      kind: 'choose', title: 'Explain it', body: 'Why is it wrong to keep resetting a breaker that trips at once?',
      options: [
        { text: 'It uses up energy from the grid', feedback: 'The energy is small. The damage each time is not.' },
        { text: 'Each reset drives the full fault current through the cable and contacts again', correct: true, feedback: 'Yes. The breaker survives only a few such operations, and the fault point can start a fire.' },
        { text: 'The breaker learns to trip sooner', feedback: 'It has no memory apart from the heat left in it.' },
      ],
    },
  ],
  summary: 'Isolate, test dead, split the circuit, and only then restore the supply.',
};

/** Where the damaged cable can be: the number of whole modules between string (+) and the fault. */
export const S9_FAULTS = [
  { at: 'comb_p', text: 'In the main (+) cable' },
  { at: 'm1_n', text: 'Between panel 1 and panel 2' },
  { at: 'm2_n', text: 'Between panel 2 and panel 3' },
  { at: 'm3_n', text: 'Between panel 3 and panel 4' },
  { at: 'comb_n', text: 'In the main (-) cable' },
] as const;

export function s9(variant: number): Scenario {
  const isPole = (m: Measurement, id: string) => m.mode === 'dc' && between(m, POLES[id], EARTH);
  return {
    id: 'S9', mode: 'diagnose', title: 'No solar after rain', minutes: 10, camera: 'canopy',
    brief: 'It rained all night. This morning the inverter shows an insulation alarm and makes no solar power. No damage can be seen.',
    outcomes: ['LO7', 'LO3'],
    setup: { wires: referenceWiring('4S'), hidden: [[S9_FAULTS[variant].at, 'pe_5']], switches: ALL_ON },
    steps: [
      {
        kind: 'do', title: 'Measure each pole to earth', body: 'On V DC, measure PV (+) to earth and PV (-) to earth. The combiner is a good place. A healthy array floats and reads 0 V both ways.',
        done: (e) => e.measurements.some((m) => isPole(m, 'p')) && e.measurements.some((m) => isPole(m, 'n')),
        show: [['comb_p', 'pe_2'], ['comb_n', 'pe_2']],
        hints: [
          'Work on the DC side, between the array and the PV breaker.',
          'PV conductors should have no connection to earth. If one touches earth, the poles read a voltage to earth.',
          'Measure Combiner (+) to an earth bar stud, then Combiner (-) to an earth bar stud.',
          'Meter on V DC. Red on the combiner, black on Main earth bar stud 2. Do it for both bars and write down both values.',
        ],
      },
      {
        kind: 'choose', title: 'Locate the fault', body: 'Each panel gives about 45 V. The voltage from (+) to earth tells you how many panels lie between (+) and the fault. Where is it?',
        repairsCable: true,
        options: S9_FAULTS.map((f, k) => ({
          text: f.text,
          correct: k === variant,
          feedback: k === variant
            ? `Yes. ${k === 0 ? 'No panel lies' : k === 1 ? 'One panel lies' : `${['', '', 'Two', 'Three', 'Four'][k]} panels lie`} between (+) and earth. The damaged cable has been replaced.`
            : `That would read about ${k * 45} V from (+) to earth and ${(4 - k) * 45} V from earth to (-). Compare with your readings.`,
        })),
        hints: [
          'Go back to your two readings.',
          'The two readings add up to the whole string. The fault divides it.',
          'Divide the (+) to earth reading by 45 V and round it.',
          'Count that many panels from the (+) end, starting at panel 1. The fault is just after the last one.',
        ],
      },
      {
        kind: 'do', title: 'Bring the array back', body: 'Check that the insulation alarm has gone and solar power has returned.',
        done: (e) => (e.snapshot?.pv.powerW ?? 0) > 100 && !e.snapshot!.active.includes('pvEarthFault'),
        hints: [
          'Watch the inverter display.',
          'The inverter tests insulation before each start.',
          'Check that the PV breaker, the PV switch and the inverter power are on.',
          'Turn on every switch in the Site tab and wait a few seconds.',
        ],
      },
      {
        kind: 'choose', title: 'Explain it', body: 'Why did the inverter refuse to start with only one conductor touching earth?',
        options: [
          { text: 'One earth fault already drains the whole string', feedback: 'With one fault there is no loop for the current. The string voltage was still there.' },
          { text: 'The metal frame may be live, and a second fault would short part of the string', correct: true, feedback: 'Yes. One fault is a warning. A second one lets string current flow through frames and earth, and no breaker would trip.' },
          { text: 'Rain makes the panels too cold', feedback: 'Cold raises the voltage a little. It does not cause an insulation alarm.' },
        ],
      },
    ],
    summary: 'The voltage from each pole to earth both proves an earth fault and shows where it is.',
  };
}
const POLES: Record<string, string[]> = {
  p: ['comb_p', 'pvmcb_in_p', 'pvmcb_out_p', 'inv_pv1_p', 'm1_p', 'pvspd_p'],
  n: ['comb_n', 'pvmcb_in_n', 'pvmcb_out_n', 'inv_pv1_n', 'm4_n', 'pvspd_n'],
};

export const SCENARIO_LIST = [S1, S2, S3, S7, S8, s9(2)].map(({ id, mode, title, minutes, brief }) => ({ id, mode, title, minutes, brief }));

export function scenario(id: string, random: () => number = Math.random): Scenario {
  if (id === 'S9') return s9(Math.floor(random() * S9_FAULTS.length));
  const found = [S1, S2, S3, S7, S8].find((s) => s.id === id);
  if (!found) throw new Error(`Unknown scenario ${id}`);
  return found;
}

