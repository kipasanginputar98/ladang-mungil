// Titik masuk server: Colyseus + endpoint HTTP kecil (daftar room publik, health check).
import { defineServer, defineRoom, matchMaker } from 'colyseus';
import { FarmRoom } from './FarmRoom';
import { sanitizeCode } from './sanitize';
import { listWorlds, worldExists } from './storage';

const port = Number(process.env.PORT) || 2567;
// Asal (origin) frontend yang diizinkan memanggil endpoint HTTP. "*" = semua.
const ALLOWED = (process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim());

const server = defineServer({
  greet: false,
  rooms: {
    farm: defineRoom(FarmRoom),
  },
  express: (app) => {
    app.use((req, res, next) => {
      const origin = req.headers.origin ?? '';
      if (ALLOWED.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
      else if (ALLOWED.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
    app.get('/health', (_req, res) => res.json({ ok: true }));
    // Daftar room publik: yang sedang berjalan + yang tersimpan dan aktif dalam 7 hari terakhir.
    // Room privat tidak pernah ikut.
    app.get('/rooms', async (_req, res) => {
      const rooms = await matchMaker.query({ name: 'farm' });
      const live = rooms
        .filter((r) => !r.private && !r.unlisted && !r.locked)
        .map((r) => ({ roomId: r.roomId, clients: r.clients, maxClients: r.maxClients, name: r.metadata?.name ?? 'Room' }));
      const running = new Set(rooms.map((r) => r.roomId));
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const saved = (await listWorlds())
        .filter((w) => !w.isPrivate && !running.has(w.code) && w.savedAt >= weekAgo)
        .sort((a, b) => b.savedAt - a.savedAt)
        .slice(0, 20)
        .map((w) => ({ roomId: w.code, clients: 0, maxClients: w.maxClients, name: w.name, sleeping: true }));
      res.json([...live, ...saved]);
    });
    // Cek apakah ada dunia tersimpan dengan kode ini (untuk melanjutkan room yang sudah tutup).
    app.get('/worlds/:code', async (req, res) => {
      const code = sanitizeCode(req.params.code);
      res.json({ exists: !!code && (await worldExists(code)) });
    });
  },
});

server.listen(port).then(() => console.log(`Server Ladang Mungil jalan di port ${port}`));
