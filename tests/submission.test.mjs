import { describe, expect, it } from 'vitest';
import { acceptsSubmission } from '../deploy/submission.mjs';

describe.each(['http://127.0.0.1:8782', 'https://reader.example.ts.net:10443'])('submission origin %s', origin => {
  const portless = origin.slice(0, origin.lastIndexOf(':'));
  const browser = {
    origin: portless,
    referer: origin + '/documents/item',
    'sec-fetch-site': 'same-origin',
    'sec-fetch-mode': 'cors',
    'sec-fetch-dest': 'empty',
    'next-action': 'action-id',
  };

  it('accepts a complete matching origin and rejects cross-site signals even if the origin matches', () => {
    expect(acceptsSubmission(origin, { origin }, true)).toBe(true);
    for (const site of ['same-site', 'cross-site', 'none']) {
      expect(acceptsSubmission(origin, { origin, 'sec-fetch-site': site }, false)).toBe(false);
    }
  });

  it('recovers a missing port only from a matching source with independent fetch metadata', () => {
    expect(acceptsSubmission(origin, browser, false)).toBe(true);
    expect(acceptsSubmission(origin, browser, true)).toBe(false);
    expect(acceptsSubmission(origin, { ...browser, 'x-trainer-origin': origin }, true)).toBe(true);
    expect(acceptsSubmission(origin, { ...browser, 'x-trainer-origin': portless }, true)).toBe(false);
    for (const key of Object.keys(browser)) {
      expect(acceptsSubmission(origin, { ...browser, [key]: undefined }, false)).toBe(false);
    }
  });

  it('rejects explicit port mismatches, lookalikes, alternate schemes, and ordinary forms', () => {
    for (const bad of ['null', '', portless + ':9999', origin + '.test', origin + '@other.test',
      origin + '?query', origin + '#fragment', portless + '/', origin.replace(/^https?/, 'file')]) {
      expect(acceptsSubmission(origin, { ...browser, origin: bad }, false)).toBe(false);
      expect(acceptsSubmission(origin, { ...browser, referer: bad + '/documents' }, false)).toBe(false);
    }
    for (const changes of [{ 'sec-fetch-mode': 'navigate' }, { 'sec-fetch-dest': 'document' },
      { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site' }, { referer: portless + '/' }]) {
      expect(acceptsSubmission(origin, { ...browser, ...changes }, false)).toBe(false);
    }
  });
});
