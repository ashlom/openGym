import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exerciseRoutes } from './exercise-library.js';

const demo = { version: 1, label: 'Examples', exercises: [
  { id: 'demo-1', name: 'Sample', video: 'clip.mp4', poster: 'still.jpg' },
  { id: 'demo-2', name: 'Variation', video: 'clip.mp4' },
  { id: 'demo-3', name: 'Without media' }
] };

async function fixture(t, index = demo) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-library-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'exercise-library');
  if (index) {
    fs.mkdirSync(path.join(root, 'media'), { recursive: true });
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(index));
    fs.writeFileSync(path.join(root, 'media/clip.mp4'), '0123456789');
    fs.writeFileSync(path.join(root, 'media/still.jpg'), 'poster');
    fs.writeFileSync(path.join(root, 'media/other.mp4'), 'unlisted');
  }
  const routes = exerciseRoutes(dir, req => req.headers.cookie === 'fixture=1', (res, code, body, headers) => {
    res.writeHead(code, { ...headers, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  const server = http.createServer(async (req, res) => {
    const key = req.method + ' ' + req.url.split('?')[0];
    await routes[key](req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/exercise-';
  return (endpoint, { auth = true, method = 'GET', range } = {}) => fetch(url + endpoint, {
    method, headers: { ...(auth && { Cookie: 'fixture=1' }), ...(range && { Range: range }) }
  });
}

test('both metadata and media require a session, including byte ranges and HEAD', async t => {
  const request = await fixture(t);
  for (const endpoint of ['library', 'media?file=clip.mp4', 'media?file=still.jpg']) {
    const response = await request(endpoint, { auth: false, range: 'bytes=0-1' });
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
  }
  assert.equal((await request('media?file=clip.mp4', { auth: false, method: 'HEAD' })).status, 401);
  const library = await request('library');
  assert.deepEqual(await library.json(), demo);
  assert.equal(library.headers.get('vary'), 'Cookie');
});

test('serves only listed files; posters and video keep their content types', async t => {
  const request = await fixture(t);
  for (const name of ['', 'other.mp4', 'index.json', '../index.json', 'absent.jpg']) {
    assert.equal((await request('media?file=' + encodeURIComponent(name))).status, 404);
  }
  const head = await request('media?file=clip.mp4', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('accept-ranges'), 'bytes');
  assert.equal(head.headers.get('content-length'), '10');
  assert.equal(head.headers.get('content-type'), 'video/mp4');
  assert.equal(await head.text(), '');
  const image = await request('media?file=still.jpg');
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.equal(await image.text(), 'poster');
  assert.equal(await (await request('media?file=clip.mp4')).text(), '0123456789');
});

test('supports mobile seeking, suffix reads, clamping and unsatisfiable ranges', async t => {
  const request = await fixture(t);
  for (const [range, value, contentRange] of [
    ['bytes=0-1', '01', '0-1'], ['bytes=2-5', '2345', '2-5'], ['bytes=6-', '6789', '6-9'],
    ['bytes=-3', '789', '7-9'], ['bytes=9-999', '9', '9-9'], ['bytes=-30', '0123456789', '0-9']
  ]) {
    const r = await request('media?file=clip.mp4', { range });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get('content-range'), 'bytes ' + contentRange + '/10');
    assert.equal(Number(r.headers.get('content-length')), value.length);
    assert.equal(await r.text(), value);
  }
  for (const range of ['bytes=10-', 'bytes=2-1', 'bytes=-', 'bytes=-0', 'bytes=0-1,4-5']) {
    const r = await request('media?file=clip.mp4', { range });
    assert.equal(r.status, 416);
    assert.equal(r.headers.get('content-range'), 'bytes */10');
  }
});

test('an installation without a library remains usable', async t => {
  const request = await fixture(t, null);
  assert.deepEqual((await (await request('library')).json()).exercises, []);
  assert.equal((await request('media?file=clip.mp4')).status, 404);
});
