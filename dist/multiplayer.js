const roomsPath = '/api/h2h/rooms';
const tokenStorageKey = id => 'gd.h2h.guest.' + id;
const newRoleToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)),
  byte => byte.toString(16).padStart(2, '0')).join('');

async function requestRoom(path, body = {}, key) {
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  const response = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(6500),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.message || 'The room server could not respond. Try again.');
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

function roomHandle(data, key) {
  const { id, role, options } = data;
  const path = roomsPath + '/' + id;
  const inviteUrl = new URL('/', location.href);
  inviteUrl.searchParams.set('room', id);
  let version = data.version;
  let snapshotVersion = 0;
  return {
    id, role, options, inviteUrl: inviteUrl.href,
    ready: data.ready, peerConnected: data.peerConnected,
    ack: data.ack, lastSeq: data.lastSeq,
    async exchange({ snapshot, input, events, ack } = {}) {
      const response = await requestRoom(path + '/exchange', {
        role, version: ++version, snapshotVersion, snapshot, input, events, ack,
      }, key);
      if (response.snapshot) snapshotVersion = Math.max(snapshotVersion, response.snapshotVersion);
      return response;
    },
    async close() {
      const result = await requestRoom(path + '/close', { role }, key);
      if (role === 'guest') {
        try { sessionStorage.removeItem(tokenStorageKey(id)); } catch {}
      }
      return result;
    },
  };
}

export async function createRoom(options) {
  const data = await requestRoom(roomsPath, { options });
  return roomHandle(data, data.key);
}

export async function joinRoom(inviteCode) {
  const id = String(inviteCode).trim().toLowerCase();
  if (!/^[0-9a-f]{24}$/.test(id)) throw new Error('This invite link is invalid.');
  let key;
  try { key = sessionStorage.getItem(tokenStorageKey(id)); } catch {}
  if (!key) {
    key = newRoleToken();
    try { sessionStorage.setItem(tokenStorageKey(id), key); } catch {}
  }
  const data = await requestRoom(roomsPath + '/' + id + '/join', {}, key);
  return roomHandle(data, key);
}
