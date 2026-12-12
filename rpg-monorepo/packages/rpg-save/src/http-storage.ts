import type { SaveStorage } from './save';

export interface HttpSaveStorageOptions {
  /** 云存档服务根地址，例如 https://save.example.com/api */
  baseUrl: string;
  /** 自定义槽位路径；默认 /saves/{slot} */
  slotPath?: (slot: number) => string;
  /** 额外请求头，例如 Authorization */
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
}

/**
 * 通用 REST 云存档后端：
 * - GET    /saves/{slot} -> 200 文本 / 404 空槽
 * - PUT    /saves/{slot} <- 存档 JSON 文本
 * - DELETE /saves/{slot}
 */
export function createHttpSaveStorage(
  options: HttpSaveStorageOptions,
): SaveStorage {
  const base = options.baseUrl.replace(/\/+$/, '');
  const fetchImpl =
    options.fetchImpl ??
    (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const pathOf = options.slotPath ?? ((slot: number) => `/saves/${slot}`);

  const urlOf = (slot: number): string => `${base}${pathOf(slot)}`;
  const headers = (extra?: Record<string, string>): Record<string, string> => ({
    ...(options.headers ?? {}),
    ...(extra ?? {}),
  });

  return {
    async read(slot: number): Promise<string | null> {
      if (!fetchImpl) {
        return null;
      }
      try {
        const response = await fetchImpl(urlOf(slot), {
          method: 'GET',
          headers: headers(),
        });
        if (response.status === 404) {
          return null;
        }
        return response.ok ? await response.text() : null;
      } catch {
        return null;
      }
    },
    async write(slot: number, data: string): Promise<boolean> {
      if (!fetchImpl) {
        return false;
      }
      try {
        const response = await fetchImpl(urlOf(slot), {
          method: 'PUT',
          headers: headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
          body: data,
        });
        return response.ok;
      } catch {
        return false;
      }
    },
    async remove(slot: number): Promise<boolean> {
      if (!fetchImpl) {
        return false;
      }
      try {
        const response = await fetchImpl(urlOf(slot), {
          method: 'DELETE',
          headers: headers(),
        });
        return response.ok || response.status === 404;
      } catch {
        return false;
      }
    },
  };
}
