/// <reference lib="webworker" />
/**
 * Runs Python with Pyodide off the main thread.
 * In:  { id, code }
 * Out: { id, type: 'status', phase: 'loading' | 'packages' | 'running', pkgs? }
 *      { id, type: 'stdout' | 'stderr', text }
 *      { id, type: 'image', data }   (PNG base64 for each matplotlib figure)
 *      { id, type: 'done', ok, error? }
 */
export const PYODIDE_VERSION = '0.27.7';
const INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

interface Pyodide {
  loadPackagesFromImports(code: string, opts?: { messageCallback?: (m: string) => void; errorCallback?: (m: string) => void }): Promise<unknown>;
  runPythonAsync(code: string): Promise<unknown>;
  loadPackage(name: string, opts?: { messageCallback?: (m: string) => void }): Promise<unknown>;
  setStdout(o: { batched: (s: string) => void }): void;
  setStderr(o: { batched: (s: string) => void }): void;
  setStdin(o: { error: boolean }): void;
}

let pyodide: Promise<Pyodide> | null = null;
let current = 0;

function post(msg: Record<string, unknown>) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: current, ...msg });
}

function load(): Promise<Pyodide> {
  pyodide ??= (async () => {
    const mod = (await import(/* @vite-ignore */ `${INDEX_URL}pyodide.mjs`)) as { loadPyodide: (o: object) => Promise<Pyodide> };
    const py = await mod.loadPyodide({ indexURL: INDEX_URL });
    py.setStdout({ batched: (text) => post({ type: 'stdout', text }) });
    py.setStderr({
      batched: (text) => {
        // One-off notice on first matplotlib import; not an error for students.
        if (!text.startsWith('Matplotlib is building the font cache')) post({ type: 'stderr', text });
      },
    });
    // No keyboard input in lessons: input() raises an EOFError instead of hanging.
    py.setStdin({ error: true });
    return py;
  })();
  pyodide.catch(() => (pyodide = null)); // a failed download is retried on the next run
  return pyodide;
}

const MPL_SETUP = `
import sys
if "matplotlib" in sys.modules or "matplotlib.pyplot" in sys.modules or __waio_uses_mpl:
    import matplotlib
    matplotlib.use("AGG")
`;
const MPL_COLLECT = `
def __waio_figures():
    import sys
    if "matplotlib.pyplot" not in sys.modules:
        return []
    import io, base64
    import matplotlib.pyplot as plt
    out = []
    for num in plt.get_fignums():
        buf = io.BytesIO()
        plt.figure(num).savefig(buf, format="png", dpi=110, bbox_inches="tight")
        out.append(base64.b64encode(buf.getvalue()).decode())
    plt.close("all")
    return out
__waio_figures()
`;

self.onmessage = async (e: MessageEvent<{ id: number; code: string }>) => {
  current = e.data.id;
  const code = e.data.code;
  try {
    post({ type: 'status', phase: 'loading' });
    const py = await load();
    const pkgs = [...code.matchAll(/^\s*(?:import|from)\s+([a-zA-Z_][\w]*)/gm)].map((m) => m[1]);
    if (pkgs.length) {
      post({ type: 'status', phase: 'packages', pkgs: [...new Set(pkgs)].join(', ') });
      // Keep install chatter ('Loading numpy…') out of the student's output; the UI shows its own status.
      await py.loadPackagesFromImports(code, { messageCallback: () => {}, errorCallback: (text) => post({ type: 'stderr', text }) });
      // Pure-Python packages that Pyodide does not bundle (e.g. seaborn) come from PyPI via micropip.
      const missing = (await py.runPythonAsync(
        `import importlib.util\n[m for m in ${JSON.stringify([...new Set(pkgs)])} if importlib.util.find_spec(m) is None]`,
      )) as { toJs?: () => string[] } | undefined;
      const names = missing?.toJs?.() ?? [];
      if (names.length) {
        await py.loadPackage('micropip', { messageCallback: () => {} });
        await py.runPythonAsync(
          `import micropip\nfor __m in ${JSON.stringify(names)}:\n    try:\n        await micropip.install(__m)\n    except Exception:\n        pass`,
        );
      }
    }
    post({ type: 'status', phase: 'running' });
    const usesMpl = /matplotlib|seaborn/.test(code);
    await py.runPythonAsync(`__waio_uses_mpl = ${usesMpl ? 'True' : 'False'}\n${MPL_SETUP}`);
    await py.runPythonAsync(code);
    const figs = (await py.runPythonAsync(MPL_COLLECT)) as { toJs?: () => string[] } | undefined;
    for (const data of figs?.toJs?.() ?? []) post({ type: 'image', data });
    post({ type: 'done', ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    post({ type: 'done', ok: false, error: msg });
  }
};
