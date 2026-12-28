import { readPreview } from '@/app/documents/source';
import { previewPart } from '@/lib/preview';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
};
let rendering = 0;

type Context = { params: Promise<{id: string; part: string}> };

export async function GET(request: Request, { params }: Context) {
  if (request.headers.get('sec-fetch-site') !== 'same-origin' ||
      request.headers.get('sec-fetch-dest') !== 'image') {
    return new Response(null, { status: 403, headers });
  }
  const { id, part } = await params;
  const view = previewPart(part);
  if (!view || !/^[a-zA-Z0-9_-]{1,60}$/.test(id)) return new Response(null, { status: 404, headers });
  if (rendering >= 4) return new Response(null, { status: 503, headers });
  rendering++;
  try {
    const bytes = await readPreview(id, view);
    if (!bytes) return new Response(null, { status: 404, headers });
    return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': 'image/jpeg' } });
  } catch {
    return new Response(null, { status: 503, headers });
  } finally {
    rendering--;
  }
}
