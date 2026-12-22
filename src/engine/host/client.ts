import { EngineHost, type EngineApi, type Method, type Request, type Response } from './host';

/** The engine as seen by the interface: same methods, every answer arrives later. */
export type EngineClient = {
  [M in Method]: (...args: Parameters<EngineApi[M]>) => Promise<ReturnType<EngineApi[M]>>;
} & { readonly inWorker: boolean };

type Transport = (req: Request, reply: (r: Response) => void) => void;

function clientOver(send: Transport, inWorker: boolean): EngineClient {
  let nextId = 1;
  const call = (method: Method) => (...args: unknown[]) =>
    new Promise((resolve, reject) => {
      send({ id: nextId++, method, args }, (r) => (r.error ? reject(new Error(r.error)) : resolve(r.result)));
    });
  const methods: Method[] = ['patch', 'step', 'measure', 'trace', 'surge', 'replaceSpd', 'acknowledge', 'restart', 'reset'];
  return { ...Object.fromEntries(methods.map((m) => [m, call(m)])), inWorker } as EngineClient;
}

/** Same interface without a worker, for tests and for browsers that refuse workers. */
export function inThreadClient(host = new EngineHost()): EngineClient {
  return clientOver((req, reply) => queueMicrotask(() => reply(host.handle(structuredClone(req)))), false);
}

function workerClient(worker: Worker): EngineClient {
  const waiting = new Map<number, (r: Response) => void>();
  worker.onmessage = (e: MessageEvent<Response>) => {
    waiting.get(e.data.id)?.(e.data);
    waiting.delete(e.data.id);
  };
  worker.onerror = (e) => {
    for (const [id, reply] of waiting) reply({ id, error: `Engine worker stopped: ${e.message}` });
    waiting.clear();
  };
  return clientOver((req, reply) => {
    waiting.set(req.id, reply);
    worker.postMessage(req);
  }, true);
}

/** Start the engine in a worker; fall back to the page's own thread if that is not possible. */
export async function startEngine(timeoutMs = 8000): Promise<EngineClient> {
  try {
    const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Engine worker did not start')), timeoutMs);
      const settle = (fn: () => void) => () => {
        clearTimeout(timer);
        fn();
      };
      worker.onmessage = settle(resolve);
      worker.onerror = settle(() => {
        worker.terminate();
        reject(new Error('Engine worker failed to load'));
      });
    });
    return workerClient(worker);
  } catch (e) {
    console.warn('Running the engine on the main thread.', e);
    return inThreadClient();
  }
}
