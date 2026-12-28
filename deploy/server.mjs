import { constants, copyFileSync, existsSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { acceptsSubmission } from './submission.mjs';

process.umask(0o077);
const { TRAINER_ACCESS: mode, TRAINER_HOST: host, TRAINER_LOGIN: login } = process.env;
const local = mode === 'local';
if (!local && (mode !== 'tailnet' || !host || !login || !/^[a-z0-9.-]+\.ts\.net:\d+$/.test(host))) {
  throw new Error('Provide valid private access settings.');
}

const db = '/data/study.db';
if (!existsSync(db)) copyFileSync('/app/empty.db', db, constants.COPYFILE_EXCL);

process.env.HOSTNAME = '127.0.0.1';
process.env.PORT = '3001';
delete process.env.TRAINER_LOGIN;
await import('./server.js');

let submitting = 0;
let active = false;
const limit = 64 * 1024 * 1024 + 128 * 1024;
const server = createServer((incoming, response) => {
  const { headers, method, url } = incoming;
  const authority = headers.host || '';
  const authorized = local
    ? /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(authority)
    : authority === host && headers['tailscale-user-login'] === login && incoming.headersDistinct['tailscale-user-login']?.length === 1;
  const origin = `${local ? 'http' : 'https'}://${authority}`;
  const upload = method === 'POST' && url.split('?')[0] === '/api/documents/upload';
  if (!authorized || incoming.headersDistinct.host?.length !== 1 || !url.startsWith('/') || url.startsWith('//') ||
      (method === 'POST' && (incoming.headersDistinct.origin?.length !== 1 ||
        !acceptsSubmission(origin, headers, upload)))) {
    response.writeHead(403).end();
    return;
  }
  if (!['GET', 'HEAD', 'POST'].includes(method)) {
    response.writeHead(405).end();
    return;
  }
  if (method === 'POST') {
    const length = Number(headers['content-length']);
    if (!Number.isSafeInteger(length) || length < 1 || length > (upload ? limit : 1048576)) {
      response.writeHead(413).end();
      return;
    }
  }
  if (upload && active) {
    response.writeHead(409, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Ya hay una importación en curso.' }));
    return;
  }
  if (upload) active = true;
  if (method === 'POST') submitting++;
  const forwarded = { ...headers };
  for (const key of Object.keys(forwarded)) {
    if (/^(tailscale-|x-forwarded-|x-middleware-|forwarded$|connection$|upgrade$|proxy-|transfer-encoding$)/i.test(key)) delete forwarded[key];
  }
  delete forwarded['x-trainer-origin'];
  if (method === 'POST') forwarded.origin = origin;
  forwarded['x-forwarded-host'] = authority;
  forwarded['x-forwarded-proto'] = local ? 'http' : 'https';
  const upstream = request({ hostname: '127.0.0.1', port: 3001, path: url, headers: forwarded, method }, result => {
    response.writeHead(result.statusCode, {
      ...result.headers,
      'X-Trainer-Activity': submitting ? 'importing' : 'idle',
      'X-Content-Type-Options': 'nosniff',
    });
    result.pipe(response);
    result.on('error', () => response.destroy());
  });
  upstream.on('error', () => {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  });
  upstream.on('close', () => {
    if (method === 'POST') submitting--;
    if (upload) active = false;
  });
  upstream.setTimeout(360_000, () => upstream.destroy());
  incoming.on('aborted', () => upstream.destroy());
  incoming.pipe(upstream);
});
server.listen(3000, '0.0.0.0');
