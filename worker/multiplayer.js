const invitePattern = /^[0-9a-f]{24}$/;
const roleTokenPattern = /^[0-9a-f]{48}$/;
const roomLifetime = 6 * 60 * 60 * 1000;
const peerTimeout = 6500;
const bodyLimit = 65 * 1024;
const optionsLimit = 8 * 1024;
const eventLimit = 128;

const roomStateFields = 'guest_key IS NOT NULL AS ready, host_seen_at, guest_seen_at, guest_event_ack, guest_last_event, closed_by, snapshot_version, guest_update_version';
const roomMemberFields = 'options, ' + roomStateFields;
const integer = value => Number.isSafeInteger(value) && value >= 0;
const jsonObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const encodeHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const randomKey = length => encodeHex(crypto.getRandomValues(new Uint8Array(length)));
const keyHash = async key => encodeHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))));

function roomResponse(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}

function roomError(status, code, message) {
  return roomResponse({ code, message }, status);
}

async function readRoomBody(request) {
  if (!request.body) return {};
  if (Number(request.headers.get('Content-Length')) > bodyLimit) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bodyLimit) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(text + decoder.decode());
    return jsonObject(body) ? body : null;
  } catch {
    return null;
  }
}

async function memberHash(request) {
  const authorization = request.headers.get('Authorization');
  const key = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  return roleTokenPattern.test(key) ? keyHash(key) : null;
}

function roomState(row, role, now) {
  const peerSeenAt = role === 'host' ? row.guest_seen_at : row.host_seen_at;
  return {
    ready: Boolean(row.ready),
    peerConnected: Boolean(!row.closed_by && peerSeenAt && now - peerSeenAt <= peerTimeout),
    closedBy: row.closed_by,
    ack: row.guest_event_ack,
    lastSeq: row.guest_last_event,
    snapshotVersion: row.snapshot_version,
  };
}

function memberState(id, role, key, row, now) {
  return {
    id, role, key,
    options: JSON.parse(row.options),
    version: role === 'guest' ? row.guest_update_version : row.snapshot_version,
    ...roomState(row, role, now),
  };
}

async function createOnlineRoom(database, body, now) {
  if (!jsonObject(body.options)) return roomError(400, 'invalid_options', 'Choose both teams to create a room.');
  const options = JSON.stringify(body.options);
  if (options.length > optionsLimit) return roomError(400, 'invalid_options', 'The matchup options are too large.');
  const id = randomKey(12);
  const key = randomKey(24);
  const purged = database.prepare('DELETE FROM head_to_head_rooms WHERE id IN (SELECT id FROM head_to_head_rooms WHERE expires_at <= ? ORDER BY expires_at LIMIT 64)').bind(now);
  const insert = database.prepare('INSERT INTO head_to_head_rooms (id, options, host_key, host_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, options, await keyHash(key), now, now + roomLifetime);
  await database.batch([purged, insert]);
  return roomResponse({
    id, role: 'host', key, options: body.options, version: 0,
    ready: false, peerConnected: false, closedBy: null, ack: 0, lastSeq: 0, snapshotVersion: 0,
  }, 201);
}

async function joinOnlineRoom(database, request, id, now) {
  const supplied = await memberHash(request);
  const key = supplied ? null : randomKey(24);
  const hash = supplied ?? await keyHash(key);
  const row = await database.prepare(
    'UPDATE head_to_head_rooms SET guest_key = ?, guest_seen_at = ?, guest_input = NULL '
    + 'WHERE id = ? AND expires_at > ? AND closed_by IS NULL AND (guest_key IS NULL OR guest_key = ?) '
    + 'RETURNING ' + roomMemberFields,
  ).bind(hash, now, id, now, hash).first();
  if (row) return roomResponse(memberState(id, 'guest', key, row, now));
  const status = await database.prepare('SELECT closed_by FROM head_to_head_rooms WHERE id = ? AND expires_at > ?').bind(id, now).first();
  if (!status || status.closed_by) return roomError(404, 'room_unavailable', 'This invite expired or the room was closed.');
  return roomError(409, 'room_full', 'This room already has two players.');
}

function eventQueue(body) {
  if (!Array.isArray(body.events) || body.events.length > eventLimit) return null;
  let last = 0;
  for (const event of body.events) {
    if (!jsonObject(event) || !integer(event.seq) || event.seq <= last) return null;
    last = event.seq;
  }
  return { events: JSON.stringify(body.events), last };
}

async function hostExchange(database, id, key, body, now) {
  if (!integer(body.ack ?? 0) || !(body.snapshot == null || jsonObject(body.snapshot))) {
    return roomError(400, 'invalid_exchange', 'Invalid match update.');
  }
  const snapshot = body.snapshot == null ? null : JSON.stringify(body.snapshot);
  const row = await database.prepare(
    'UPDATE head_to_head_rooms SET host_seen_at = ?, '
    + 'snapshot = CASE WHEN ? IS NOT NULL AND ? > snapshot_version THEN ? ELSE snapshot END, '
    + 'snapshot_version = CASE WHEN ? IS NOT NULL THEN MAX(snapshot_version, ?) ELSE snapshot_version END, '
    + 'guest_event_ack = MAX(guest_event_ack, MIN(guest_last_event, ?)) '
    + 'WHERE id = ? AND host_key = ? AND expires_at > ? AND closed_by IS NULL '
    + 'RETURNING guest_input, guest_events, ' + roomStateFields,
  ).bind(now, snapshot, body.version, snapshot, snapshot, body.version, body.ack ?? 0, id, key, now).first();
  if (!row) return endedRoom(database, id, key, 'host', now);
  const state = roomState(row, 'host', now);
  return roomResponse({
    ...state,
    input: state.peerConnected && row.guest_input ? JSON.parse(row.guest_input) : null,
    events: state.peerConnected ? JSON.parse(row.guest_events).filter(event => event.seq > state.ack) : [],
  });
}

async function guestExchange(database, id, key, body, now) {
  const queue = eventQueue({ events: body.events ?? [] });
  if (!queue || !integer(body.snapshotVersion ?? 0) || !(body.input == null || jsonObject(body.input))) {
    return roomError(400, 'invalid_exchange', 'Invalid game controls.');
  }
  const input = body.input == null ? null : JSON.stringify(body.input);
  const row = await database.prepare(
    'UPDATE head_to_head_rooms SET guest_seen_at = ?, '
    + 'guest_input = CASE WHEN ? > guest_update_version THEN ? ELSE guest_input END, '
    + 'guest_events = CASE WHEN ? > guest_update_version THEN ? ELSE guest_events END, '
    + 'guest_last_event = MAX(guest_last_event, ?), guest_update_version = MAX(guest_update_version, ?) '
    + 'WHERE id = ? AND guest_key = ? AND expires_at > ? AND closed_by IS NULL '
    + 'RETURNING CASE WHEN snapshot_version > ? THEN snapshot ELSE NULL END AS snapshot, ' + roomStateFields,
  ).bind(now, body.version, input, body.version, queue.events, queue.last, body.version, id, key, now, body.snapshotVersion ?? 0).first();
  if (!row) return endedRoom(database, id, key, 'guest', now);
  return roomResponse({ ...roomState(row, 'guest', now), snapshot: row.snapshot ? JSON.parse(row.snapshot) : null });
}

async function endedRoom(database, id, key, role, now) {
  const sql = role === 'host' ? 'host_key' : 'guest_key';
  const row = await database.prepare(
    'SELECT ' + roomStateFields + ' FROM head_to_head_rooms WHERE id = ? AND ' + sql + ' = ? AND expires_at > ?',
  ).bind(id, key, now).first();
  if (row?.closed_by) return roomResponse(roomState(row, role, now));
  return roomError(404, 'room_unavailable', 'This room expired or is no longer available.');
}

async function closeOnlineRoom(database, id, key, role, now) {
  const sql = role === 'host' ? 'host_key' : 'guest_key';
  const row = await database.prepare(
    'UPDATE head_to_head_rooms SET closed_by = ?, snapshot = NULL, guest_events = ?, guest_input = NULL '
    + 'WHERE id = ? AND ' + sql + ' = ? AND expires_at > ? AND closed_by IS NULL '
    + 'RETURNING ' + roomStateFields,
  ).bind(role, '[]', id, key, now).first();
  if (!row) return endedRoom(database, id, key, role, now);
  return roomResponse(roomState(row, role, now));
}

async function serveOnlineRoom(request, database, pathname) {
  if (request.method !== 'POST') return roomError(405, 'method_not_allowed', 'Use POST for room requests.');
  if (!database) return roomError(503, 'room_service_unavailable', 'Online rooms are temporarily unavailable.');
  const now = Date.now();
  try {
    if (pathname === '/api/h2h/rooms') {
      const body = await readRoomBody(request);
      return body
        ? await createOnlineRoom(database, body, now)
        : roomError(400, 'invalid_request', 'Invalid room request.');
    }
    const parts = pathname.split('/');
    const id = parts[4];
    const action = parts[5];
    if (parts.length !== 6 || parts[3] !== 'rooms' || !invitePattern.test(id ?? '')) {
      return roomError(404, 'room_unavailable', 'This invite could not be found.');
    }
    if (action === 'join') return await joinOnlineRoom(database, request, id, now);
    const body = await readRoomBody(request);
    if (!body || !['host', 'guest'].includes(body.role)) return roomError(400, 'invalid_request', 'Invalid room request.');
    const key = await memberHash(request);
    if (!key) return roomError(401, 'invalid_key', 'Reopen the invite to connect to this room.');
    if (action === 'close') return await closeOnlineRoom(database, id, key, body.role, now);
    if (action !== 'exchange' || !integer(body.version)) return roomError(400, 'invalid_request', 'Invalid room request.');
    return body.role === 'host'
      ? await hostExchange(database, id, key, body, now)
      : await guestExchange(database, id, key, body, now);
  } catch (error) {
    console.error('Head-to-head room request failed:', error?.message);
    return roomError(503, 'room_service_unavailable', 'Online rooms are temporarily unavailable.');
  }
}
