const assetTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
};

function rosterUrl(resource, year) {
  const upstream = 'https://github.com/nflverse/nflverse-data/releases/download';
  if (resource === 'roster') return upstream + '/rosters/roster_' + year + '.csv';
  if (resource === 'snaps') return upstream + '/snap_counts/snap_counts_' + year + '.csv';
  if (resource === 'draft') return upstream + '/draft_picks/draft_picks.csv';
  return upstream + '/stats_player/stats_player_reg_' + year + '.csv';
}

async function serveFeed(request, context) {
  const url = new URL(request.url);
  const resource = url.searchParams.get('type');
  const year = Number(url.searchParams.get('season'));
  const currentYear = new Date().getUTCFullYear();
  if (!['roster', 'stats', 'snaps', 'draft'].includes(resource) || !Number.isInteger(year) || year < currentYear - 5 || year > currentYear) {
    return new Response('Invalid roster feed request.', { status: 400 });
  }
  const cacheUrl = new URL('/api/nflverse', url);
  cacheUrl.searchParams.set('type', resource);
  cacheUrl.searchParams.set('season', String(year));
  const cacheKey = new Request(cacheUrl);
  const cache = globalThis.caches?.default;
  const cached = await cache?.match(cacheKey).catch(() => null);
  if (cached) return cached;

  try {
    const upstream = await fetch(rosterUrl(resource, year), {
      signal: AbortSignal.timeout(8500),
      headers: { accept: 'text/csv, application/octet-stream' },
    });
    if (upstream.status === 404) return new Response('This season has no published file yet.', { status: 404 });
    if (!upstream.ok) throw new Error('Upstream status ' + upstream.status);
    const csv = await upstream.text();
    if (!csv || csv.startsWith('<') || !csv.slice(0, 2048).includes('season')) throw new Error('Unexpected feed format');
    const maxAge = year === currentYear ? 900 : 86400;
    const response = new Response(csv, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'public, max-age=' + maxAge },
    });
    if (cache && context?.waitUntil) context.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
    return response;
  } catch {
    return new Response('The roster provider is temporarily unavailable.', { status: 502 });
  }
}

function serveSite(request, assets, context, env) {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith('/api/h2h/')) return serveOnlineRoom(request, env?.DB, pathname);
  if (pathname === '/api/nflverse' && request.method === 'GET') return serveFeed(request, context);
  if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405 });
  const file = pathname === '/' ? '/index.html' : pathname;
  const asset = Object.hasOwn(assets, file) ? assets[file] : null;
  if (!asset) return new Response('Not found', { status: 404 });
  const ext = file.slice(file.lastIndexOf('.'));
  return new Response(request.method === 'HEAD' ? null : (ext === '.webp' ? Uint8Array.from(atob(asset), c => c.charCodeAt(0)) : asset), {
    headers: {
      'Content-Type': assetTypes[ext],
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
