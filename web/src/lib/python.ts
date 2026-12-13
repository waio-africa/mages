/**
 * One shared Pyodide worker per page: cells share variables (like a notebook)
 * and run one at a time. "Stop" or a timeout terminates the worker; the next run
 * starts a fresh interpreter.
 */
export type PyEvent =
  | { type: 'status'; phase: 'loading' | 'packages' | 'running'; pkgs?: string }
  | { type: 'stdout' | 'stderr'; text: string }
  | { type: 'image'; data: string }
  | { type: 'done'; ok: boolean; error?: string; timedOut?: boolean; stopped?: boolean };

let worker: Worker | null = null;
let nextId = 1;
let queue: Promise<unknown> = Promise.resolve();
let active: { id: number; finish: (e: PyEvent & { type: 'done' }) => void } | null = null;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/pyodide.worker.ts', import.meta.url), { type: 'module' });
  }
  return worker;
}

/** Terminates the running program (and the interpreter). */
export function stopPython(reason: 'stopped' | 'timedOut' = 'stopped'): void {
  worker?.terminate();
  worker = null;
  active?.finish({ type: 'done', ok: false, [reason]: true });
}

export function runPython(code: string, onEvent: (e: PyEvent) => void, timeoutMs = 30_000): Promise<PyEvent & { type: 'done' }> {
  const run = () =>
    new Promise<PyEvent & { type: 'done' }>((resolve) => {
      const id = nextId++;
      const w = getWorker();
      let timer: number | undefined;
      const finish = (e: PyEvent & { type: 'done' }) => {
        clearTimeout(timer);
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
        active = null;
        onEvent(e);
        resolve(e);
      };
      const onMessage = (m: MessageEvent<PyEvent & { id: number }>) => {
        if (m.data.id !== id) return;
        if (m.data.type === 'status' && m.data.phase === 'running') {
          // Only the program itself is timed, not the download of Python.
          timer = window.setTimeout(() => stopPython('timedOut'), timeoutMs);
        }
        if (m.data.type === 'done') finish(m.data);
        else onEvent(m.data);
      };
      const onError = () => {
        worker = null;
        finish({ type: 'done', ok: false, error: 'worker-error' });
      };
      active = { id, finish };
      w.addEventListener('message', onMessage);
      w.addEventListener('error', onError);
      w.postMessage({ id, code });
    });
  const p = queue.then(run, run);
  queue = p;
  return p;
}
