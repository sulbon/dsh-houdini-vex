/**
 * Host half of the offline Houdini VEX reference.
 *
 * The scraped data lives in data/functions.json. This plugin only reads it and
 * exposes two same-origin JSON routes for the browser half:
 *   GET /houdini-vex/api/index              slim search index
 *   GET /houdini-vex/api/function?id=<id>   full detail for one function
 *
 * Everything stays on disk in plain JSON, so the page also works with no
 * network connection once the bundle is installed.
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-houdini-vex';

const root = fileURLToPath(new URL('.', import.meta.url));
const DATA_FILE = join(root, 'data', 'functions.json');

let cache = { mtimeMs: -1, payload: null, slim: null };

function buildSlim(payload) {
  const functions = Array.isArray(payload.functions) ? payload.functions : [];
  const items = functions.map(fn => {
    const examples = Array.isArray(fn.examples) ? fn.examples.length : 0;
    return {
      id: fn.id,
      name: fn.name,
      category: fn.category,
      category_zh: fn.category_zh ?? fn.category,
      summary_zh: fn.summary?.zh ?? '',
      summary_en: fn.summary?.en ?? '',
      signature: (fn.signatures && fn.signatures[0]) || '',
      tags: Array.isArray(fn.tags) ? fn.tags : [],
      examples,
      official_examples: Array.isArray(fn.examples)
        ? fn.examples.filter(item => item.source === 'official').length
        : 0,
    };
  });
  return {
    meta: { ...(payload.meta ?? {}), count: items.length },
    categories: payload.categories ?? [],
    items,
  };
}

function loadData() {
  let stat;
  try {
    stat = statSync(DATA_FILE);
  } catch {
    const error = new Error(`missing data file: ${DATA_FILE}`);
    error.code = 'ENOENT';
    throw error;
  }
  if (cache.payload && cache.mtimeMs === stat.mtimeMs) return cache;
  const payload = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
  cache = { mtimeMs: stat.mtimeMs, payload, slim: buildSlim(payload) };
  return cache;
}

function sendJson(res, status, value, { cacheable = false } = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': cacheable ? 'private, max-age=300' : 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function methodNotAllowed(res) {
  res.writeHead(405, { allow: 'GET' });
  res.end();
}

/**
 * Admit a request through the host's browser-auth layer. These routes expose
 * only local read-only reference data, but they still belong to the Web UI and
 * must not become an unauthenticated side channel. Fail closed when the
 * connection service is unavailable, exactly as the plugin market expects.
 */
function rejectUnauthenticated(req, res, host) {
  let rejection;
  try {
    const connection = host.get('connection');
    rejection = connection && typeof connection.requestRejection === 'function'
      ? connection.requestRejection(req)
      : 403;
  } catch {
    rejection = 403;
  }
  if (rejection === undefined) return false;
  const message = rejection === 401 ? 'authentication required' : 'forbidden';
  res.writeHead(rejection, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(message),
  });
  res.end(message);
  return true;
}

export function apply(ctx) {
  ctx.inject(['webServer'], host => {
    const webServer = host.webServer;

    host.effect(() => webServer.register({
      kind: 'exact',
      path: '/houdini-vex/api/index',
      handler: (req, res) => {
        if (rejectUnauthenticated(req, res, host)) return;
        if (req.method !== 'GET') return methodNotAllowed(res);
        try {
          sendJson(res, 200, loadData().slim);
        } catch (error) {
          sendJson(res, 500, { error: String(error?.message ?? error) });
        }
      },
    }), 'houdini-vex: index route');

    host.effect(() => webServer.register({
      kind: 'exact',
      path: '/houdini-vex/api/function',
      handler: (req, res) => {
        if (rejectUnauthenticated(req, res, host)) return;
        if (req.method !== 'GET') return methodNotAllowed(res);
        try {
          const url = new URL(req.url ?? '/', 'http://localhost');
          const id = url.searchParams.get('id') ?? '';
          const data = loadData();
          const fn = (data.payload.functions ?? []).find(
            item => item.id === id || item.name === id,
          );
          if (!fn) return sendJson(res, 404, { error: `unknown function: ${id}` });
          sendJson(res, 200, fn);
        } catch (error) {
          sendJson(res, 500, { error: String(error?.message ?? error) });
        }
      },
    }), 'houdini-vex: function route');

    host.effect(() => webServer.register({
      kind: 'exact',
      path: '/houdini-vex/api/health',
      handler: (req, res) => {
        if (rejectUnauthenticated(req, res, host)) return;
        if (req.method !== 'GET') return methodNotAllowed(res);
        try {
          const data = loadData();
          sendJson(res, 200, {
            ok: true,
            count: data.slim.items.length,
            generated_at: data.payload.meta?.generated_at ?? null,
          });
        } catch (error) {
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) });
        }
      },
    }), 'houdini-vex: health route');
  });
}
