/// Registers the Host half of dsh-figure-workbench.
///
/// The panel renders in the browser. The Host owns project persistence, the
/// stdlib Python statistics run (`uv run python`), the scoped DSH Agent
/// and isolated analysis runner, and the guarded export.
import { applyRoutes } from './host/host.mjs'

export const inject = ['webServer', 'agents', 'agentDefaultModel', 'tools']

export function apply(ctx) {
  ctx.effect(() => applyRoutes(ctx), 'dsh-figure-workbench: routes')
}
