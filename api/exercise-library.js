import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

const privateHeaders = {
  'Cache-Control': 'private, no-store, no-transform',
  'Vary': 'Cookie',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff'
};

// The optional catalog belongs to this installation. Never serve its directory
// as static files. Only named media in a valid index can be requested.
function loadIndex(root) {
  const file = path.join(root, 'index.json');
  if (!fs.existsSync(file)) return { catalog: { version: 1, exercises: [] }, files: new Set() };
  const { version, label, exercises } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (version !== 1 || !Array.isArray(exercises) || typeof label !== 'string' || !label.trim()) {
    throw new Error('Invalid exercise library');
  }
  const files = new Set();
  const ids = new Set();
  for (const ex of exercises) {
    if (typeof ex.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(ex.id) ||
        Object.hasOwn(Object.prototype, ex.id) || ids.has(ex.id) || typeof ex.name !== 'string' || !ex.name.trim()) {
      throw new Error('Invalid or repeated exercise id or name');
    }
    ids.add(ex.id);
    for (const [field, ext] of [['video', '.mp4'], ['poster', '.jpg']]) {
      const name = ex[field];
      if (name == null) continue;
      if (typeof name !== 'string' || !/^[a-zA-Z0-9_-]{1,96}\.(mp4|jpg)$/.test(name) || !name.endsWith(ext)) {
        throw new Error('Invalid exercise media name');
      }
      files.add(name);
    }
  }
  return { catalog: { version, label, exercises }, files };
}

// Native players issue single closed, open-ended and suffix byte requests.
function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

export function exerciseRoutes(data, readSession, json) {
  const root = path.join(data, 'exercise-library');
  let library;
  try {
    library = loadIndex(root);
  } catch (err) {
    // A broken optional catalog must never prevent login or workout sync.
    console.error('Exercise library unavailable:', err.message);
  }

  const protect = handler => async (req, res) => {
    if (!readSession(req)) return json(res, 401, { error: 'not signed in' }, privateHeaders);
    if (!library) return json(res, 503, { error: 'library unavailable' }, privateHeaders);
    return handler(req, res);
  };

  const media = protect(async (req, res) => {
    const name = new URL(req.url, 'http://localhost').searchParams.get('file');
    const missing = () => json(res, 404, { error: 'not found' }, privateHeaders);
    if (!library.files.has(name)) return missing();

    let file;
    try {
      file = await fs.promises.open(path.join(root, 'media', name),
        fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stat = await file.stat();
      if (!stat.isFile() || !stat.size) return missing();

      const headers = {
        ...privateHeaders,
        'Content-Type': name.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
        'Accept-Ranges': 'bytes'
      };
      const { size } = stat;
      const partial = req.method === 'GET' && req.headers.range != null && !req.headers['if-range'];
      const range = partial ? byteRange(req.headers.range, size) : { start: 0, end: size - 1 };
      if (!range) {
        res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + size, 'Content-Length': 0 });
        return res.end();
      }
      const { start, end } = range;
      if (partial) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
      res.writeHead(partial ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
      if (req.method === 'HEAD') return res.end();
      await pipeline(file.createReadStream({ start, end }), res);
    } catch (err) {
      if (!res.headersSent && ['ENOENT', 'ELOOP', 'ENOTDIR'].includes(err.code)) return missing();
      // Seeking or closing a player normally cancels a pending read.
      if (!res.destroyed || !['ECONNRESET', 'ERR_STREAM_PREMATURE_CLOSE', 'EPIPE'].includes(err.code)) throw err;
    } finally {
      await file?.close();
    }
  });

  return {
    'GET /api/exercise-library': protect((req, res) => json(res, 200, library.catalog, privateHeaders)),
    'GET /api/exercise-media': media,
    'HEAD /api/exercise-media': media
  };
}
