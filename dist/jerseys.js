const positionRanges = {
  QB:[1,19], K:[1,19], P:[1,19], RB:[20,49], WR:[10,19], TE:[80,89],
  OL:[50,79], DL:[90,99], LB:[40,59], CB:[20,39], S:[20,39],
};

export function jerseyNumber(value) {
  if (!['string','number'].includes(typeof value) || !/^\d{1,2}$/.test(String(value).trim())) return undefined;
  return Number(value);
}

export function availableJersey(preferred, used, range = [0,99]) {
  if (preferred !== undefined && !used.has(preferred)) return preferred;
  for (const [first,last] of [range,[0,99]]) {
    for (let n=first; n<=last; n++) if (!used.has(n)) return n;
  }
  return preferred ?? 0;
}

export function rosterJerseys(team, reserved) {
  const used = new Set(reserved === undefined ? [] : [reserved]);
  const result = new Map();
  const roster = Array.isArray(team) ? team : team?.players || [];
  const ordered = [...roster].sort((a,b) => (a.depthSlot ?? Infinity) - (b.depthSlot ?? Infinity)
    || String(a.id ?? a.name).localeCompare(String(b.id ?? b.name)));
  for (const player of ordered) {
    const number = jerseyNumber(player.number ?? player.jerseyNumber);
    if (number === undefined || used.has(number)) continue;
    result.set(player,number);
    used.add(number);
  }
  for (const player of ordered) {
    if (result.has(player)) continue;
    const range = positionRanges[player.position ?? player.role] ?? [0,99];
    const number = availableJersey(undefined,used,range);
    result.set(player,number);
    used.add(number);
  }
  return result;
}
