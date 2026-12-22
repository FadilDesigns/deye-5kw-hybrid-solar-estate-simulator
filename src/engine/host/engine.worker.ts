import { EngineHost, type Request } from './host';

const host = new EngineHost();
const scope = self as unknown as { onmessage: (e: MessageEvent<Request>) => void; postMessage(m: unknown): void };
scope.onmessage = (e) => scope.postMessage(host.handle(e.data));
scope.postMessage({ id: 0 }); // ready
