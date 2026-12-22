import { startEngine } from '../engine/host/client';
import { ScenarioRunner } from '../learn/runner';
import { scenario } from '../learn/scenarios';
import { Installation, type Setup } from './installation';

/** An empty site with a bare inverter on the wall. */
export const EMPTY_SITE: Setup = { wires: [] };

/** Engine, installation and current job. Shared by the 3D page and the lab. */
export class Session {
  runner: ScenarioRunner | null = null;
  onRunner: (moveFocus: boolean) => void = () => {};

  private constructor(readonly site: Installation) {}

  static async open(): Promise<Session> {
    return new Session(new Installation(await startEngine()));
  }

  async start(id: string): Promise<void> {
    this.runner?.stop();
    const sc = scenario(id);
    // Until the new site is loaded, nothing may be judged against the old one.
    this.runner = null;
    await this.site.load(sc.setup);
    const r = new ScenarioRunner(sc, this.site);
    this.runner = r;
    let at = r.index;
    r.onChange = () => {
      const moved = r.index !== at || r.finished;
      at = r.index;
      this.onRunner(moved);
    };
    this.onRunner(true);
  }

  async leave(): Promise<void> {
    this.runner?.stop();
    this.runner = null;
    await this.site.load(EMPTY_SITE);
    this.onRunner(true);
  }

  /** Step the engine four times a second. */
  run(): void {
    setInterval(() => {
      if (!document.hidden && this.site.timeScale > 0) void this.site.tick(0.25);
    }, 250);
  }
}
