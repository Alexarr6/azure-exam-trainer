import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/documents/media/[id]/[part]/route';
import { previewPart } from '@/lib/preview';
import { readPreview } from '@/app/documents/source';

vi.mock('@/app/documents/source', () => ({ readPreview: vi.fn() }));

const read = vi.mocked(readPreview);
const site = { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'image' };
const image = (part = 'blank.jpg', headers: Record<string,string> = site, id = 'a1') =>
  GET(new Request('https://example.test', { headers }), { params: Promise.resolve({ id, part }) });

describe('local page images', () => {
  beforeEach(() => {
    read.mockReset();
  });

  it('only accepts same-origin image requests with stored windows or bounded page numbers', async () => {
    for (const headers of [{}, {...site,'Sec-Fetch-Site':'cross-site'}, {...site,'Sec-Fetch-Dest':'document'}]) {
      expect((await image('blank.jpg', headers)).status).toBe(403);
    }
    for (const name of ['page-0.jpg','page-1501.jpg','/etc','excerpt-4.jpg','solvedxjpg','page-2.jpg?a']) {
      expect((await image(name)).status).toBe(404);
    }
    expect((await image('blank.jpg',site,'../outside')).status).toBe(404);
    expect(read).not.toHaveBeenCalled();
    expect(previewPart('page-1500.jpg')).toEqual({kind:'page',index:1500});
    expect(previewPart('excerpt-3.jpg')).toEqual({kind:'excerpt',index:3});
    expect(previewPart('solved.jpg')).toEqual({kind:'solved'});
  });

  it('serves unencoded private bytes and does not disclose internal faults', async () => {
    read.mockResolvedValueOnce(Buffer.from([255,216,255,217])).mockResolvedValueOnce(null)
      .mockRejectedValueOnce(Error('private'));
    const res = await image();
    expect(read).toHaveBeenCalledWith('a1', {kind:'blank'});
    expect(res.headers.get('Content-Type')).toBe('image/jpeg');
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual([255,216,255,217]);
    expect((await image()).status).toBe(404);
    const failed = await image();
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe('');
  });

  it('bounds concurrent renders and recovers after a transient fault', async () => {
    let finish!: () => void;
    const pending = new Promise<null>(resolve => { finish = () => resolve(null); });
    read.mockReturnValue(pending);
    const jobs = Array.from({length:4}, () => image());
    expect((await image()).status).toBe(503);
    finish();
    await Promise.all(jobs);
    expect((await image()).status).toBe(404);
  });
});
