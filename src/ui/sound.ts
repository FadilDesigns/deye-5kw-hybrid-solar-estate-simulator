/** Two quiet cues made in the browser. Off until the learner turns them on. */
let ctx: AudioContext | null = null;
export const soundOn = () => ctx !== null;
export function setSound(on: boolean): void {
  if (on) ctx ??= new AudioContext();
  else {
    void ctx?.close();
    ctx = null;
  }
}
function tone(freq: number, ms: number, type: OscillatorType, gain: number, at = 0): void {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = ctx.currentTime + at;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + ms / 1000);
}
export const click = () => tone(190, 45, 'square', 0.05);
export const alarmSound = () => [0, 0.22].forEach((at) => tone(740, 160, 'sine', 0.09, at));
