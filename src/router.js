// API routes: every module registers its handlers here and the web server looks them up.
// Split out of web.js (6.12.2026) so route files need no import of the server.

const routes = [];

/**
 * Registers a handler. `:name` parts of the pattern become `p.name`; `schema` holds zod schemas for
 * `p`, `body` and `query`, checked before the handler runs.
 * @param {string} method
 * @param {string} pattern
 * @param {(ctx: any) => any} handler
 * @param {Record<string, any> | null} [schema]
 */
export const route = (method, pattern, handler, schema = null) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ method, re, keys, handler, schema });
};

/** The first route for this method and path, with its decoded parameters, or null. */
export function findRoute(method, pathname) {
  const r = routes.find((x) => x.method === method && x.re.test(pathname));
  if (!r) return null;
  const m = pathname.match(r.re);
  return { ...r, p: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
}
