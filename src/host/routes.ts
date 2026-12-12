/**
 * HTTP surface of the plugin, mounted on the Host web server under
 * `/dsh-figure-workbench`. Loopback only; JSON in, JSON out.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ROUTE_PREFIX } from './paths.js';
import type { NativeHost } from './links.js';
import { ResearchController } from './controller.js';
const BODY_LIMIT = 20 * 1024 * 1024;

interface WebServerLike {
  register(route: {
    kind: 'prefix';
    path: string;
    handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
  }): () => void;
}

export interface HostContext extends NativeHost {
  webServer: WebServerLike;
  tools: {
    register(tool: ResearchController['tool']): unknown;
    guard(hook: ResearchController['guard']): unknown;
  };
}

function isLoopback(address: string | undefined): boolean {
  if (typeof address !== 'string') return false;
  return (
    address === '::1' ||
    address === '127.0.0.1' ||
    address.startsWith('127.') ||
    address.startsWith('::ffff:127.')
  );
}

function reply(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function failure(res: ServerResponse, error: unknown, fallback = 400): void {
  const record = error as { message?: string; code?: string; details?: unknown } | undefined;
  const code = typeof record?.code === 'string' ? record.code : 'bad-request';
  const status = code.endsWith('not-found') ? 404 : code === 'source-changed' ? 409 : fallback;
  reply(res, status, {
    ok: false,
    code,
    message: record?.message ?? String(error),
    details: record?.details ?? null,
  });
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > BODY_LIMIT) throw Object.assign(new Error('请求体超过 20 MiB'), { code: 'too-large' });
    chunks.push(buffer);
  }
  if (total === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw Object.assign(new Error('请求体必须是 JSON 对象'), { code: 'bad-json' });
  }
  return parsed as Record<string, unknown>;
}

function segmentsOf(req: IncomingMessage): string[] {
  const url = new URL(req.url ?? '/', 'http://loopback');
  const path = url.pathname;
  if (!path.startsWith(ROUTE_PREFIX)) return [];
  return path
    .slice(ROUTE_PREFIX.length)
    .split('/')
    .filter((part) => part.length > 0)
    .map((part) => decodeURIComponent(part));
}

export function applyRoutes(ctx: HostContext): () => void {
  const controller = new ResearchController();
  controller.links.install(ctx, controller.revoke);
  ctx.tools.register(controller.tool);
  ctx.tools.guard(controller.guard);
  const dispose = ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    handler: async (req, res) => {
      if (!isLoopback(req.socket?.remoteAddress)) {
        reply(res, 403, { ok: false, code: 'loopback-only', message: '只允许本机访问' });
        return;
      }
      try {
        await route(req, res, controller);
      } catch (error) {
        if (error instanceof SyntaxError) {
          reply(res, 400, { ok: false, code: 'bad-json', message: `JSON 解析失败：${error.message}` });
          return;
        }
        failure(res, error);
      }
    },
  });
  return () => {
    try {
      dispose();
    } catch {
      // The route is already gone.
    }
  };
}

async function route(
  req: IncomingMessage,
  res: ServerResponse,
  controller: ResearchController,
): Promise<void> {
  const parts = segmentsOf(req);
  const method = req.method ?? 'GET';

  if (parts[0] === 'research' && method === 'POST' && parts.length === 2) {
    if (
      !req.headers['content-type']?.startsWith('application/json') ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      reply(res, 403, { ok: false, message: '需要同源 JSON 请求' });
      return;
    }
    if (parts[1] === 'reference') throw Error('仅由原生会话创建引用');
    reply(res, 200, await controller.dispatch(parts[1], await readJson(req)));
    return;
  }
  reply(res, 404, { ok: false, message: '接口不存在' });
}
