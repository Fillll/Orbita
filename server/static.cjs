'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {pipeline} = require('node:stream/promises');

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg', '.gz': 'application/gzip', '.md': 'text/markdown; charset=utf-8'
};

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || !size) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end && start < size ? {start, end} : null;
}

async function serveFile(req, res, url, webroot) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow: 'GET, HEAD'}).end();
    return;
  }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400).end(); return; }
  if (pathname.split('/').some(part => part.startsWith('.')) || /[\\\u0000-\u001f]/.test(pathname)) {
    res.writeHead(404).end();
    return;
  }
  const inside = filename => filename === webroot || filename.startsWith(webroot + path.sep);
  let file;
  try {
    let filename = await fs.realpath(path.join(webroot, pathname));
    if (!inside(filename)) { res.writeHead(404).end(); return; }
    if ((await fs.stat(filename)).isDirectory()) {
      if (!url.pathname.endsWith('/')) {
        // Use a same-origin relative redirect even if the path contains redundant slashes.
        res.writeHead(301, {Location: '/' + url.pathname.replace(/^\/+/, '') + '/' + url.search}).end();
        return;
      }
      filename = await fs.realpath(path.join(filename, 'index.html'));
      if (!inside(filename)) { res.writeHead(404).end(); return; }
    }
    file = await fs.open(filename, 'r');
    const stat = await file.stat();
    if (!stat.isFile()) { res.writeHead(404).end(); return; }
    const etag = '"' + stat.size.toString(16) + '-' + Math.trunc(stat.mtimeMs).toString(16) + '"';
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', types[path.extname(filename)] || 'application/octet-stream');
    const matches = req.headers['if-none-match']?.split(',').some(value => {
      value = value.trim().replace(/^W\//, '');
      return value === '*' || value === etag;
    });
    if (matches || (!req.headers['if-none-match'] &&
        Math.floor(stat.mtimeMs / 1000) * 1000 <= Date.parse(req.headers['if-modified-since']))) {
      res.writeHead(304).end();
      return;
    }
    let range;
    const validator = req.headers['if-range'];
    if (req.headers.range && (!validator || validator === etag || validator === stat.mtime.toUTCString())) {
      range = byteRange(req.headers.range, stat.size);
      if (!range) { res.writeHead(416, {'Content-Range': 'bytes */' + stat.size}).end(); return; }
      res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + stat.size);
    }
    res.writeHead(range ? 206 : 200, {'Content-Length': range ? range.end - range.start + 1 : stat.size});
    if (req.method === 'HEAD' || !stat.size) res.end();
    else await pipeline(file.createReadStream(range), res);
  } catch (error) {
    if (res.destroyed) return;
    if (res.headersSent) res.destroy();
    else res.writeHead(['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP'].includes(error.code) ? 404 : 500).end();
  } finally {
    if (file) await file.close();
  }
}
module.exports = {serveFile};
