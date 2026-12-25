import { performance } from 'node:perf_hooks';
import { normalizePath } from 'vite';

// Warm only the known local source transforms, not browser state or API routes.
// The caller gives this separate beforeAll hook its own 90s timeout; original tests retain 30s / 5s.
export const FIXTURE_STARTUP_TIMEOUT_MS = 90_000;
const WARMUP_TIMEOUT_MS = 75_000;
export function fsTransformPath(absoluteFile) { return '/@fs/' + normalizePath(absoluteFile); }

export async function warmFixtureTransforms(server, fixtureName, urls) {
  const started = performance.now();
  let timer;
  let activeUrl = '';
  let expired = false;
  const work = async () => {
    for (const url of urls) {
      if (expired) return;
      activeUrl = url;
      const begin = performance.now();
      const result = await server.transformRequest(url);
      if (!result || typeof result.code !== 'string') throw new Error(`[${fixtureName}] missing transform: ${url}`);
      console.info(`[fixture-startup] ${fixtureName} transform ${url} ${Math.round(performance.now() - begin)}ms`);
    }
    console.info(`[fixture-startup] ${fixtureName} warm complete ${Math.round(performance.now() - started)}ms`);
  };
  try {
    await Promise.race([work(), new Promise((_, reject) => {
      timer = setTimeout(() => { expired = true; reject(new Error(`[${fixtureName}] transform warmup exceeded ${WARMUP_TIMEOUT_MS}ms at ${activeUrl}`)); }, WARMUP_TIMEOUT_MS);
    })]);
  } finally { clearTimeout(timer); }
}
