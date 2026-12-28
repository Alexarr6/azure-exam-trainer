import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastLocally } from '@/lib/local-assistant';

const input = { prompt: 'What is the unit of length?', options: ['Metre', 'Second'], evidence: '' };

afterEach(() => vi.unstubAllGlobals());

describe('optional local review assistant', () => {
  it('does not request model installation or network access', async () => {
    const create = vi.fn();
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    for (const state of ['unavailable', 'downloadable', 'downloading']) {
      vi.stubGlobal('LanguageModel', { availability: async () => state, create });
      expect(await contrastLocally(input)).toBeNull();
    }
    expect(create).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });

  it('disposes of a session even if inference fails', async () => {
    const destroy = vi.fn();
    const prompt = vi.fn().mockResolvedValueOnce('  Verify the dimension. ').mockRejectedValueOnce(new Error('Stopped'));
    vi.stubGlobal('LanguageModel', { availability: async () => 'available', create: async () => ({ prompt, destroy }) });
    expect(await contrastLocally(input)).toBe('Verify the dimension.');
    await expect(contrastLocally(input)).rejects.toThrow('Stopped');
    expect(destroy).toHaveBeenCalledTimes(2);
  });
});
