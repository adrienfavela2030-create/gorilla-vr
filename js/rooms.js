// Two lobbies share a code. main/BIG and btm/BIG are different rooms with the same word.
export function normCode(raw) {
  const c = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  return c || 'public';
}

export function peerRoom(lobby, code) {
  const which = lobby === 'btm' ? 'btm' : 'main';
  return 'shush-' + which + '-' + normCode(code);
}

export function lobbyOfMap(mapId) {
  return mapId === 'btm' ? 'btm' : 'main';
}
