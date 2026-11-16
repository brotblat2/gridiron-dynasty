import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createLocalD1 } from './local-d1.mjs';

await promisify(execFile)(process.execPath, [new URL('./build-site.mjs', import.meta.url).pathname]);
const { default: worker } = await import('../dist/server/index.js');
const database = await createLocalD1();
const option = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
};
const port = Number(option('--port', 8000));
const host = option('--host', '127.0.0.1');
const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method;
    const body = method === 'GET' || method === 'HEAD' ? undefined : incoming;
    const request = new Request('http://' + incoming.headers.host + incoming.url, {
      method, headers: incoming.headers, body, duplex: body ? 'half' : undefined,
    });
    const response = await worker.fetch(request, { DB: database });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end('Preview error');
  }
});
server.listen(port, host);
await once(server, 'listening');
console.log('Gridiron Dynasty at http://' + host + ':' + port);
