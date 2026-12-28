export function acceptsSubmission(origin, headers, upload) {
  const site = headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') return false;
  if (headers.origin === origin) return true;
  if (site !== 'same-origin' || headers['sec-fetch-mode'] !== 'cors' ||
      headers['sec-fetch-dest'] !== 'empty') return false;
  if (headers.origin !== origin.replace(/:\d+$/, '')) return false;
  if (!headers.referer?.startsWith(origin + '/')) return false;
  return upload ? headers['x-trainer-origin'] === origin : !!headers['next-action'];
}
