export const PREFIX = '/dsh-figure-workbench';

export class ApiError extends Error {
  readonly payload: Record<string, unknown>;
  readonly status: number;

  constructor(message: string, status: number, payload: Record<string, unknown>) {
    super(message);
    this.payload = payload;
    this.status = status;
  }
}

export async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${PREFIX}${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new ApiError(`宿主连接失败：${error instanceof Error ? error.message : String(error)}`, 0, {
      ok: false,
      code: 'network',
    });
  }
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = { ok: false, code: 'bad-response', message: '宿主返回了非 JSON 响应' };
  }
  if (!response.ok || payload.ok === false) {
    const message = typeof payload.message === 'string' ? payload.message : `请求失败（${response.status}）`;
    const error = new ApiError(message, response.status, payload);
    throw error;
  }
  return payload as T;
}
