// A static server that behaves like GitHub Pages for the PWA tests (spec §13.2): the site lives
// under /learning/, unknown paths get 404.html with status 404, every file has max-age=600.
import { readFile, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.map': 'application/json',
};

export interface PagesServer {
  /** e.g. http://127.0.0.1:PORT/learning/ */
  url: string;
  close(): Promise<void>;
}

export async function startPagesServer(root: string, base = '/learning/'): Promise<PagesServer> {
  async function file(path: string): Promise<Buffer | null> {
    try {
      const full = join(root, normalize(path).replace(/^([/\\])+/, ''));
      if (!full.startsWith(root)) return null;
      const info = await stat(full);
      return await readFile(info.isDirectory() ? join(full, 'index.html') : full);
    } catch {
      return null;
    }
  }

  const server: Server = createServer((req, res) => {
    void (async () => {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      const inBase = pathname.startsWith(base) ? pathname.slice(base.length) : null;
      const body = inBase === null ? null : await file(inBase === '' ? 'index.html' : inBase);
      const headers = { 'Cache-Control': 'max-age=600' };
      if (body) {
        const type = TYPES[extname(inBase ?? '') || '.html'] ?? 'application/octet-stream';
        res.writeHead(200, { ...headers, 'Content-Type': type });
        res.end(body);
        return;
      }
      res.writeHead(404, { ...headers, 'Content-Type': TYPES['.html'] });
      res.end((await file('404.html')) ?? 'Not found');
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}${base}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
