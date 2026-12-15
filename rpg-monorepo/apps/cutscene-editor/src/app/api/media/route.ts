import fs from 'node:fs/promises';

import { NextResponse } from 'next/server';

import {
  isAllowedMediaFileName,
  mediaContentType,
  parseByteRange,
} from '@/lib/media-http';
import { resolveCutsceneMediaPath } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

function jsonError(
  status: number,
  message: string,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return new NextResponse(JSON.stringify({ ok: false, error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const file = url.searchParams.get('file') ?? '';
  if (!isAllowedMediaFileName(file)) {
    return jsonError(400, '文件名无效或媒体类型不受支持');
  }
  let filePath: string | null;
  try {
    filePath = resolveCutsceneMediaPath(file);
  } catch (error) {
    return jsonError(
      500,
      error instanceof Error ? error.message : '无法定位当前游戏项目',
    );
  }
  if (!filePath) {
    return jsonError(400, '文件路径无效');
  }

  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(filePath);
  } catch {
    return jsonError(404, '媒体文件不存在');
  }
  if (!stat.isFile()) {
    return jsonError(404, '媒体文件不存在');
  }

  const size = stat.size;
  const contentType = mediaContentType(file);
  const baseHeaders: Record<string, string> = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const range = parseByteRange(rangeHeader, size);
    if (!range.ok) {
      return jsonError(416, range.reason, {
        'Content-Range': `bytes */${size}`,
        'Accept-Ranges': 'bytes',
      });
    }
    const length = range.end - range.start + 1;
    try {
      const handle = await fs.open(filePath, 'r');
      let data: Buffer;
      try {
        data = Buffer.alloc(length);
        const { bytesRead } = await handle.read(data, 0, length, range.start);
        if (bytesRead !== length) {
          data = data.subarray(0, bytesRead);
        }
      } finally {
        await handle.close();
      }
      return new Response(new Uint8Array(data), {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
          'Content-Length': String(data.length),
        },
      });
    } catch {
      return jsonError(404, '媒体文件不存在');
    }
  }

  try {
    const data = await fs.readFile(filePath);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(data.length),
      },
    });
  } catch {
    return jsonError(404, '媒体文件不存在');
  }
}
