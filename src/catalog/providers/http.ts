/** Общий HTTP-помощник провайдеров: таймаут, отмена, понятные ошибки сети. */

export class CatalogHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly url?: string,
  ) {
    super(message);
    this.name = 'CatalogHttpError';
  }
}

export interface FetchJsonOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
}

function abortError(): Error {
  const error = new Error('Запрос отменён');
  error.name = 'AbortError';
  return error;
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 15000);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const external = options.signal;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) {
      clearTimeout(timer);
      throw abortError();
    }
    external.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers: { Accept: 'application/json', ...(options.headers ?? {}) },
      body: options.body,
      signal: controller.signal,
    });
    if (!response.ok) {
      let detail = '';
      try {
        const text = await response.text();
        const parsed = JSON.parse(text) as { error?: string; message?: string };
        detail = parsed.error ?? parsed.message ?? '';
      } catch {
        // тело не JSON — используем код статуса
      }
      if (response.status === 403) {
        throw new CatalogHttpError(`Доступ запрещён (${response.status})${detail ? `: ${detail}` : ''}`, response.status, url);
      }
      if (response.status === 404) {
        throw new CatalogHttpError('Не найдено (404)', 404, url);
      }
      if (response.status === 429) {
        throw new CatalogHttpError('Превышен лимит запросов (429)', 429, url);
      }
      throw new CatalogHttpError(`Ошибка сети: HTTP ${response.status}${detail ? ` — ${detail}` : ''}`, response.status, url);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (timedOut) throw new CatalogHttpError(`Превышено время ожидания ответа (${Math.round(timeoutMs / 1000)} с)`, undefined, url);
    if (external?.aborted) throw abortError();
    if (error instanceof CatalogHttpError) throw error;
    if ((error as { name?: string })?.name === 'AbortError') throw abortError();
    const message = error instanceof Error ? error.message : String(error);
    throw new CatalogHttpError(`Нет связи с источником: ${message}`, undefined, url);
  } finally {
    clearTimeout(timer);
    external?.removeEventListener('abort', onExternalAbort);
  }
}
