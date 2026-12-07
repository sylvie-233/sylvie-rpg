import { readTilesetImage } from '@/lib/server-content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const bytes = await readTilesetImage();
    return new Response(bytes.slice().buffer, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response('tileset image not found', { status: 404 });
  }
}
