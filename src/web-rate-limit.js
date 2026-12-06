// @ts-check
import net from 'node:net';

export function fixedWindow({ limit, interval, capacity = 512, clock = Date.now }) {
  const buckets = new Map();
  return (key) => {
    const at = clock();
    for (const [k, slot] of buckets) if (slot.until <= at) buckets.delete(k);
    let slot = buckets.get(key);
    if (!slot) {
      if (buckets.size >= capacity) return false;
      slot = { count: 0, until: at + interval };
      buckets.set(key, slot);
    }
    if (slot.count >= limit) return false;
    slot.count++;
    return true;
  };
}

// Only the immediate peer is trusted by default. A loopback reverse proxy can forward
// the last hop; a public client's arbitrary forwarded headers must not create buckets.
export function requestPeer(req) {
  const ip = req.socket.remoteAddress || 'unknown';
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip)) return ip;
  const last = String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim();
  return net.isIP(last) ? last : ip;
}
