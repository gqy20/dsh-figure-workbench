/**
 * Built entry of the Host half. `index.js` imports `applyRoutes` from
 * `host/host.mjs`, which esbuild generates from this TypeScript source.
 */
export { applyRoutes } from './routes.js';
export { ResearchController } from './controller.js';
export { AgentBridge } from './agent.js';
export { loadManifest, persist } from './storage.js';
export { initialPlan } from '../shared/research.js';
