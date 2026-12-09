// Titik masuk server: Colyseus + endpoint HTTP kecil (daftar room publik, health check).
import { defineServer, defineRoom, matchMaker } from 'colyseus';
import { FarmRoom } from './FarmRoom';
import { sanitizeCode } from './sanitize';
import { worldExists } from './storage';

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
    // Daftar room publik yang sedang berjalan (room privat tidak pernah ikut).
    app.get('/rooms', async (_req, res) => {
      const rooms = await matchMaker.query({ name: 'farm' });
      res.json(
        rooms
          .filter((r) => !r.private && !r.unlisted && !r.locked)
          .map((r) => ({ roomId: r.roomId, clients: r.clients, maxClients: r.maxClients, name: r.metadata?.name ?? 'Room' })),
      );
    });
    // Cek apakah ada dunia tersimpan dengan kode ini (untuk melanjutkan room yang sudah tutup).
    app.get('/worlds/:code', async (req, res) => {
      const code = sanitizeCode(req.params.code);
      res.json({ exists: !!code && (await worldExists(code)) });
    });
  },
});

server.listen(port).then(() => console.log(`Server Ladang Mungil jalan di port ${port}`));
