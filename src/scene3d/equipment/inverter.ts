import * as THREE from 'three';
import { visibleAlarms } from '../../app/alarms';
import type { Installation } from '../../app/installation';
import { BRANDING } from '../../engine/data/hardware';
import { MAT, box, cylinder, nameplate } from '../materials';
import { Lever, type Equipment, type Registry } from '../registry';
import { LCD, Screen } from './screen';

const TERMINAL_ROW: [string, number][] = [
  ['inv_pv1_p', -0.34], ['inv_pv1_n', -0.272], ['inv_bat_p', -0.19], ['inv_bat_n', -0.122], ['inv_bms', -0.045],
  ['inv_grid_l', 0.035], ['inv_grid_n', 0.095], ['inv_grid_pe', 0.155],
  ['inv_load_l', 0.225], ['inv_load_n', 0.285], ['inv_load_pe', 0.345],
];

export function buildInverter(reg: Registry): Equipment<Installation> {
  const g = new THREE.Group();
  g.position.set(0.05, 2.45, -2.66);
  reg.scene.add(g);
  box(0.78, 1.04, 0.14, MAT.charcoal, [0, 0, 0.07], g);
  for (let f = -7; f <= 7; f++) box(0.014, 0.98, 0.05, MAT.darkSteel, [f * 0.05, 0, 0.015], g);
  const shell = new THREE.MeshPhysicalMaterial({ color: 0xf1f1ec, roughness: 0.32, clearcoat: 0.4 });
  box(0.76, 0.86, 0.18, shell, [0, 0.09, 0.21], g);
  const name = nameplate([BRANDING.inverterShortName, 'Hybrid inverter 5 kW'], 0.44, 0.12);
  name.position.set(0, 0.435, 0.302);
  g.add(name);

  const lamps = [0x5fd38d, 0x5fd38d, 0x5fd38d, 0xff5a4a].map((c) => new THREE.MeshStandardMaterial({ color: 0x59605e, emissive: c, emissiveIntensity: 0 }));
  ['PV', 'Grid', 'Run', 'Alarm'].forEach((text, k) => {
    const x = -0.165 + k * 0.11;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), lamps[k]);
    led.position.set(x, 0.345, 0.302);
    const label = nameplate([text], 0.1, 0.034, '#f1f1ec');
    label.position.set(x, 0.312, 0.3085);
    g.add(led, label);
  });

  box(0.5, 0.34, 0.015, MAT.charcoal, [0, 0.12, 0.3], g);
  const lcd = new Screen(0.46, 0.3);
  lcd.mesh.position.set(0, 0.12, 0.309);
  g.add(lcd.mesh);
  for (const x of [-0.12, -0.04, 0.04, 0.12]) cylinder(0.014, 0.014, 0.012, MAT.charcoal, [x, -0.09, 0.304], g, 12).rotation.x = Math.PI / 2;

  const warn = nameplate(['Two sources: isolate PV, battery and grid'], 0.68, 0.058, '#f2c81f');
  warn.position.set(0, -0.165, 0.302);
  const ports = [['PV 1', -0.306, 0.13], ['Battery', -0.156, 0.13], ['BMS', -0.045, 0.07], ['GRID', 0.095, 0.17], ['LOAD', 0.285, 0.17]] as const;
  for (const [text, x, w] of ports) {
    const p = nameplate([text], w, 0.062);
    p.position.set(x, -0.3, 0.302);
    g.add(p);
  }
  g.add(warn);
  // Terminal block
  box(0.78, 0.13, 0.12, MAT.charcoal, [0, -0.46, 0.17], g);
  for (const [id, x] of TERMINAL_ROW) reg.stud(id, g, [x, -0.48, 0.24], 'down', 0.95);
  reg.stud('inv_pe', g, [-0.42, -0.48, 0.1], 'down', 1);

  // PV DC switch on the left, power button on the right
  const knob = new THREE.Group();
  knob.position.set(-0.41, 0.02, 0.2);
  g.add(knob);
  const red = new THREE.MeshStandardMaterial({ color: 0xc4261d, roughness: 0.4 });
  box(0.05, 0.11, 0.045, red, [0, 0, 0], knob);
  const pvSwitch = new Lever(knob, 'x', Math.PI / 2, 0);
  reg.switchArea('pvIsolator', g, [0.12, 0.18, 0.16], [-0.43, 0.02, 0.2]);
  const swLabel = nameplate(['PV switch'], 0.115, 0.045);
  swLabel.position.set(-0.32, 0.02, 0.302);
  const button = new THREE.MeshStandardMaterial({ color: 0x4c5452, emissive: 0x5fd38d, emissiveIntensity: 0 });
  cylinder(0.03, 0.03, 0.03, button, [0.395, 0.02, 0.21], g).rotation.z = Math.PI / 2;
  reg.switchArea('inverterPower', g, [0.12, 0.16, 0.16], [0.42, 0.02, 0.21]);
  const pwLabel = nameplate(['Power'], 0.11, 0.045);
  pwLabel.position.set(0.325, 0.02, 0.302);
  g.add(swLabel, pwLabel);

  return {
    show(site) {
      const s = site.snapshot;
      pvSwitch.on = site.switches.pvIsolator;
      button.emissiveIntensity = site.switches.inverterPower ? 0.9 : 0;
      if (!s) return;
      const alarm = visibleAlarms(site).find((a) => a.severity === 'hazard' || a.severity === 'fault');
      const running = s.inverter.state === 'running';
      [s.pv.powerW > 5, s.inverter.gridConnected, running, !!alarm].forEach((on, k) => (lamps[k].emissiveIntensity = on ? 1.5 : 0));
      lcd.draw((ctx, w, h) => {
        const lit = s.inverter.state !== 'off';
        ctx.fillStyle = lit ? LCD.ground : '#101a1a';
        ctx.fillRect(0, 0, w, h);
        if (!lit) return;
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = alarm ? LCD.alarm : LCD.ink;
        ctx.font = '600 34px Barlow, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(s.halted ? 'Stopped' : { off: 'Off', starting: 'Starting', running: 'Running', fault: 'Fault' }[s.inverter.state], 20, 44);
        if (alarm) {
          ctx.font = '500 32px Barlow, sans-serif';
          wrap(ctx, alarm.title, 20, 104, w - 40, 38);
          return;
        }
        const rows: [string, string][] = [
          ['PV', `${Math.round(s.pv.powerW)} W`],
          ['Battery', `${Math.round(s.battery.soc * 100)} %`],
          ['Grid', s.inverter.gridConnected ? `${Math.round(s.inverter.gridW)} W` : 'none'],
          ['Load', `${Math.round(s.inverter.loadW)} W`],
        ];
        rows.forEach(([k, v], i) => {
          const y = 102 + i * 54;
          ctx.fillStyle = LCD.dim;
          ctx.font = '500 34px Barlow, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(k, 20, y);
          ctx.fillStyle = LCD.ink;
          ctx.font = '700 40px "B612 Mono", monospace';
          ctx.textAlign = 'right';
          ctx.fillText(v, w - 20, y);
        });
      });
    },
    frame: (dt) => pvSwitch.frame(dt),
  };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, line: number): void {
  let row = '';
  for (const word of text.split(' ')) {
    if (row && ctx.measureText(`${row} ${word}`).width > width) {
      ctx.fillText(row, x, y);
      y += line;
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }
  ctx.fillText(row, x, y);
}
