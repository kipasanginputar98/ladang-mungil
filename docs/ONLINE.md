# Mode Online: deploy server & tes 2 pemain

Frontend tetap di GitHub Pages. Server online adalah aplikasi Node.js terpisah (Colyseus) di folder `server/`.
Server memegang dunia yang sebenarnya: client hanya mengirim aksi (gerak, cangkul, beli, tidur, chat),
server memeriksa jarak, uang, isi tas dan batas kecepatan, lalu mengirim hasilnya ke semua pemain.

## Aturan dunia online

- **Kavling per pemain**: ladang, kandang, ternak, uang, tas, energi, dan beliung milik masing-masing (lihat README, bagian Mode online).
- Kotak penjualan: uangnya masuk ke pemain yang memasukkan barang.
- Jam dunia sama untuk semua. Hari berganti saat **semua pemain tidur**, atau otomatis jam **02:00** (yang belum tidur pingsan).
- Room publik muncul di daftar. Room privat memakai kode 6 huruf, password opsional, dan tidak muncul di daftar.
- Dunia disimpan di server (setiap 60 detik, saat ganti hari, saat room tutup, dan saat server menerima SIGTERM). Gabung lagi dengan kode yang sama untuk melanjutkan. File dunia lama (versi 1, lahan bersama) dimigrasi otomatis: pemain pertama mendapat ladang utama beserta ternaknya.
- Kalau sinyal putus, game menyambung ulang otomatis (server menunggu 30 detik). Setelah reload halaman, pakai **Sambung lagi** di menu.
- Batas aksi per detik per pemain, nama/nama room/chat dibersihkan (huruf aneh, panjang, kata kasar).

## Jalankan di komputer sendiri

```bash
# terminal 1: server
cd server
npm install
npm run dev            # http://localhost:2567, data dunia di server/data/

# terminal 2: game
npm install
npm run dev            # http://localhost:5173
```

Saat dibuka dari `localhost` atau IP `192.168.x.x`, game otomatis memakai server di port 2567 pada alamat yang sama.

## Tes dengan 2 pemain

**Di satu komputer**
1. Jalankan server dan game seperti di atas.
2. Buka `http://localhost:5173` di jendela biasa **dan** di jendela penyamaran (incognito) atau browser lain.
   Tiap jendela harus punya penyimpanan sendiri, karena identitas pemain disimpan di browser.
3. Jendela 1: **Server privat → Buat room privat**, isi password kalau mau. Kode room tampil di bawah HUD (misalnya `Privat K7QX2M`).
4. Jendela 2: **Server privat → Gabung pakai kode**, masukkan kode dan password.
5. Yang dicek:
   - Pemain lain terlihat berjalan dengan nama di atas kepala.
   - Cangkul/tanam/siram di satu jendela langsung muncul di jendela lain.
   - Isi palung dan beli hewan terlihat di kedua jendela.
   - Chat (tombol **Chat** atau tombol **T**) sampai ke pemain lain.
   - Tidur di satu jendela menampilkan "Menunggu pemain lain (1/2)". Setelah yang kedua tidur, hari berganti di keduanya.
   - Tutup salah satu tab: pemain lain melihat "keluar". Buka lagi lalu pilih **Sambung lagi** atau gabung pakai kode: lahan masih sama.
6. Room publik: **Server publik → Buat room publik** di jendela 1, lalu **Server publik** di jendela 2 dan pilih room dari daftar.

**Komputer + HP (Wi-Fi sama)**
Buka alamat **Network** dari Vite (misalnya `http://192.168.1.23:5173`) di HP. Server otomatis dipakai di `192.168.1.23:2567`.
Izinkan Node.js di firewall kalau HP tidak bisa tersambung.

**Lewat internet**
Setelah server di-deploy (lihat bawah), buka game GitHub Pages di dua perangkat atau minta teman bergabung pakai kode.
Untuk mencoba server tanpa build ulang: `https://kipasanginputar98.github.io/ladang-mungil/?server=https://ALAMAT-SERVER`.

## Server yang sedang dipakai

Game di GitHub Pages memakai server **Railway**: `https://ladang-mungil-production.up.railway.app`
(cek: `/health`). Build memakai `server/Dockerfile`: Railway tidak membaca `railway.json` untuk service ini, jadi
variabel `RAILWAY_DOCKERFILE_PATH=server/Dockerfile` wajib ada (tanpa itu Railway membangun frontend, bukan server).
Paket gratis Railway: uji coba 30 hari / 5 dolar, lalu 1 dolar per bulan.

- **Penyimpanan permanen**: service punya Volume yang dipasang di `/data` (= `DATA_DIR`), jadi dunia tidak hilang
  saat redeploy/restart. Variabel `RAILWAY_RUN_UID=0` dibutuhkan supaya server boleh menulis ke volume.
- **Deploy ulang**: service dibuat dari URL repo publik tanpa GitHub App Railway, jadi push ke `main` **tidak**
  otomatis deploy. Setelah push, buka service di Railway → Deployments → titik tiga → *Redeploy* (atau Settings →
  *Check for updates*). Supaya otomatis lagi: pasang GitHub App Railway untuk repo ini, lalu sambungkan branch `main` di Settings → Source.
Alamat ini tertulis di `src/net/config.ts` (`DEFAULT_SERVER`).

## Deploy server

Pilih salah satu. Keduanya membangun image dari `server/Dockerfile` (konteks build = root repo, karena server
memakai logika game yang sama di `src/`).

| | Render (gratis) | Fly.io |
| --- | --- | --- |
| Biaya | Gratis | Ada paket murah, perlu kartu |
| Tidur saat sepi | Ya, setelah 15 menit. Bangun ±1 menit saat dibuka | Bisa diatur (default berhenti saat sepi, bangun dalam detik) |
| Simpan dunia | **Hilang saat server restart/tidur** (tidak ada disk tetap di paket gratis) | Tersimpan di volume |
| Cocok untuk | Coba-coba bareng teman | Dunia yang dilanjutkan berhari-hari |

### Opsi A: Render

1. Masuk ke https://render.com dengan akun GitHub.
2. **New → Blueprint**, pilih repo `ladang-mungil`. Render membaca `render.yaml` dan membuat service `ladang-mungil-server`.
3. Tunggu build selesai, lalu salin alamatnya, misalnya `https://ladang-mungil-server.onrender.com`.
4. Cek di browser: `https://ladang-mungil-server.onrender.com/health` harus menampilkan `{"ok":true}`.

### Opsi B: Fly.io

1. Pasang flyctl: https://fly.io/docs/flyctl/install/ lalu `fly auth login`.
2. Dari root repo, ganti `app` di `fly.toml` dengan nama unik, lalu:
   ```bash
   fly launch --no-deploy --copy-config      # pakai fly.toml yang sudah ada
   fly volumes create ladang_data --size 1 --region sin
   fly deploy
   ```
3. Alamatnya `https://NAMA-APP.fly.dev`. Cek `https://NAMA-APP.fly.dev/health`.

### Sambungkan game di GitHub Pages ke server

1. Di GitHub: repo → **Settings → Secrets and variables → Actions → tab Variables → New repository variable**.
2. Name: `VITE_SERVER_URL`, Value: alamat server (misalnya `https://ladang-mungil-server.onrender.com`, tanpa `/` di akhir).
3. **Actions → Deploy ke GitHub Pages → Run workflow** (atau push apa saja ke `main`). Setelah selesai, menu online di web langsung memakai server itu.

### Variabel lingkungan server

| Nama | Default | Fungsi |
| --- | --- | --- |
| `PORT` | `2567` | Port HTTP/WebSocket (Render & Fly mengisinya otomatis) |
| `DATA_DIR` | `server/data` | Folder file dunia (`<KODE>.json`) |
| `ALLOWED_ORIGINS` | `*` | Asal web yang boleh memanggil endpoint HTTP, pisahkan dengan koma |

### Endpoint HTTP

- `GET /health` → `{"ok":true}`
- `GET /rooms` → daftar room publik yang sedang jalan, ditambah room publik tersimpan yang aktif dalam 7 hari (`sleeping: true`)
- `GET /worlds/:code` → apakah dunia dengan kode itu tersimpan

## Cara kerja singkat (untuk pengembang)

- `server/src/FarmRoom.ts`: room Colyseus. Memakai ulang sistem game di `src/systems` (ActionSystem, FarmSystem, AnimalSystem, EconomySystem, DialogSystem) pada "pandangan" dunia bersama + data pemain.
- `src/net/NetSession.ts`: client. Aksi sendiri diprediksi dan langsung ditampilkan, lalu dikoreksi oleh jawaban server (`outcome`, `me`, `plots`, `herd`).
- Gerak: client mengirim posisi ~12x/detik, server menolak lompatan terlalu jauh atau masuk tembok (`correct`). Pemain lain digambar 120 ms di belakang dan diinterpolasi (`src/entities/RemotePlayer.ts`).
