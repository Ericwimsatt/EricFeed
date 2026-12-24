import { bindings, defineConfig, triggers } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'ericfeed-library',
    entrypoint: './src/server/worker.mjs',
    compatibilityDate: '2026-12-11',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['feeder.gingernet.net'],
    workersDev: true,
    previewUrls: false,
    assets: { runWorkerFirst: ['/api/*'] },
    observability: { enabled: true, redactQueryString: true, traces: { enabled: true, headSamplingRate: 0.1 } },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: 'c1a40663-5730-445b-a245-7d24918cdc5d', name: 'ericfeed-library' }),
      COPIES: bindings.r2({ name: 'ericfeed-reading-copies' }),
    },
    triggers: ['0 11 * * *', '0 12 * * *'].map(schedule => triggers.scheduled({ schedule })),
  },
});
