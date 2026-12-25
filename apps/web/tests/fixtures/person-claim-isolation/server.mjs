import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { warmFixtureTransforms } from '../fixture-startup.mjs';

export async function startPersonClaimFixture(extraPlugins=[]) {
  const web = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const out = await mkdtemp(resolve(tmpdir(), 'pow-person-claim-'));
  const server = await createServer({
    configFile: false, envDir: out, root: web, cacheDir: resolve(out, 'cache'),
    plugins: [...extraPlugins,{
      // This fixture starts without the real Vite config or release data.
      name: 'person-claim-empty-release-data',
      resolveId(source) {
        if (source === 'virtual:pow-gazette-races' || source === 'virtual:pow-property-profiles') {
          return '\0' + source;
        }
      },
      load(id) {
        if (id === '\0virtual:pow-gazette-races') {
          return 'export const loadReleaseGazetteRace = async () => null;';
        }
        if (id === '\0virtual:pow-property-profiles') {
          return 'export const loadPropertyProfile = () => undefined;';
        }
      },
    }, react()],
    // Do not discover new dependencies and reload between fixture setup and assertions.
    optimizeDeps: {
      noDiscovery: true,
      include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client', 'react-router-dom', '@supabase/supabase-js', 'qrcode'],
    },
    define: {
      'import.meta.env.VITE_PUBLIC_DATA_PROVIDER': JSON.stringify('mock'),
      'import.meta.env.VITE_ENABLE_PUBLISHED_PROVIDER': JSON.stringify('false'),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(''),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(''),
    },
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  try { await server.listen(); } catch (error) {
    await server.close();
    await rm(out, { recursive: true, force: true });
    throw error;
  }
  return {
    origin: `http://127.0.0.1:${server.httpServer.address().port}`,
    warmup: () => warmFixtureTransforms(server, 'person-claim-isolation', ['/src/main.tsx', '/src/index.css', '/src/styles/archive.css', '/src/pages/ArchiveHomePage.tsx', '/src/pages/PersonPage.tsx']),
    async close() { await server.close(); await rm(out, { recursive: true, force: true }); },
  };
}
