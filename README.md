# Ladang Mungil

Game farming sim 2D top-down pixel art (MVP), dibuat dengan **Phaser 4 + TypeScript + Vite**.
**Main langsung:** https://kipasanginputar98.github.io/ladang-mungil/

Bisa dimainkan di browser laptop (keyboard + mouse) dan HP (touch, portrait maupun landscape).
Semua grafis digambar lewat kode dan semua suara disintesis dengan Web Audio, jadi tidak ada aset dari game lain.

## Menjalankan

Butuh Node.js 20 atau lebih baru.

```bash
npm install
npm run dev        # buka http://localhost:5173
```

Perintah lain:

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | server pengembangan dengan hot reload, juga terbuka di jaringan lokal |
| `npm run typecheck` | cek tipe TypeScript |
| `npm run build` | build produksi ke folder `dist/` |
| `npm run preview` | jalankan hasil build (`dist/`) untuk dites |

## Tes di HP

**Lewat Wi-Fi yang sama (paling cepat)**
1. Jalankan `npm run dev`. Vite menampilkan dua alamat, misalnya `Local: http://localhost:5173` dan `Network: http://192.168.1.23:5173`.
2. Di HP yang tersambung ke Wi-Fi yang sama, buka alamat **Network** itu di Chrome/Safari.
3. Kalau tidak terbuka: izinkan Node.js di firewall (Windows akan bertanya saat pertama kali), dan pastikan Wi-Fi bukan jaringan "tamu" yang memisahkan perangkat.
4. Putar HP untuk mencoba portrait dan landscape. Untuk layar penuh di Android: menu Chrome → *Add to Home screen*.

**Lewat deploy**
Upload hasil build ke itch.io sebagai draft (lihat bawah), lalu buka link-nya di HP. Cara ini juga bagus untuk membagikan ke teman penguji.

**Debug di HP**: Android Chrome bisa diinspeksi dari laptop lewat `chrome://inspect` (USB debugging aktif). Di console tersedia `game` dan `ctx` (state game) untuk eksperimen, misalnya `ctx.state.gold = 9999`.

## Kontrol

| Aksi | Laptop | HP |
| --- | --- | --- |
| Jalan | WASD / panah | joystick virtual (sentuh sisi kiri bawah) |
| Pakai alat / bicara / interaksi | Spasi, Enter, E, J, atau klik kiri pada petak di sekitar pemain | tombol **AKSI**, atau tap petak di sebelah pemain |
| Ganti item | angka 1–9, scroll mouse, Q / R | tap slot di hotbar |
| Tas | I, Tab, B | tombol **TAS** |
| Menu jeda | Esc, P | tombol ≡ kanan atas |
| Chat (online) | T | tombol **Chat** kanan atas |
| Tampilkan FPS | F3 | menu jeda → Tampilkan FPS |

Semua input diterjemahkan ke *named actions* (`up`, `down`, `left`, `right`, `action`, `bag`, `menu`, `slot1`–`slot9`, `next`, `prev`) di `src/systems/InputSystem.ts`. Keyboard, mouse dan touch memakai logika game yang sama.

## Cara main singkat

1. Ambil **Cangkul** (slot 1), hadap tanah cokelat di dalam pagar, tekan aksi.
2. Pilih **Benih**, tanam di tanah yang sudah dicangkul.
3. Pilih **Penyiram**, siram. Isi ulang di kolam. Tanaman hanya tumbuh di malam hari kalau disiram.
4. Masuk ke pintu rumah untuk **tidur**: energi pulih, hari berganti, game tersimpan otomatis.
5. Tanaman matang: tekan aksi untuk panen, atau pakai **Keranjang** untuk panen 3×3.
6. Jual di **kotak kayu** dekat rumah (dibayar besok pagi) atau di **kios** (langsung). Beli benih di kios.
7. Ajak **Pak Rimba** ngobrol. Dialognya bercabang dan bisa memberi hadiah.

Jam 02:00 pemain pingsan dan bangun dengan energi setengah.

### Beternak

Di kios, tab **Ternak**: beli ayam, domba, sapi, pakan, dan upgrade kandang (4 → 8 → 12 hewan).
Isi palung di kandang dengan pakan setiap hari dan elus hewan supaya senang. Hewan yang senang menghasilkan
telur, wol, atau susu lebih sering, bahkan dobel. Data hewan ada di `src/data/animals.json`.

## Mode online

Menu utama: **Single-player** (offline, slot save seperti biasa), **Server publik** (daftar room terbuka),
atau **Server privat** (room dengan kode, password opsional). Lahan dan kandang dipakai bersama; uang, tas,
dan energi milik masing-masing. Panduan deploy server dan cara tes 2 pemain ada di [docs/ONLINE.md](docs/ONLINE.md).

## Struktur kode

```
src/
  main.ts              konfigurasi Phaser (pixelArt, canvas seukuran pixel layar, arcade physics)
  config.ts            konstanta (ukuran tile, indeks tile, versi save)
  core/
    state.ts           bentuk data GameState (yang disimpan)
    ctx.ts             konteks global: state aktif + sistem bersama
    events.ts          event bus antar scene/sistem
  data/                semua data game, terpisah dari logika
    crops.json         tanaman: musim, lama tumbuh, harga, warna sprite
    items.json         alat
    balance.json       angka keseimbangan (jam, energi, uang awal, isi tas awal, ...)
    npc.json           pohon dialog NPC
    animals.json       hewan ternak, pakan, level kandang, aturan rasa senang
    map.json           peta (string per baris) + posisi objek
    index.ts           loader + tipe + database item (benih/hasil panen dibuat dari crops.json)
  systems/             logika murni, tanpa grafis
    InputSystem.ts     named actions + keyboard
    TimeSystem.ts      jam, hari, musim, warna siang-malam
    FarmSystem.ts      cangkul, siram, tanam, tumbuh, panen
    InventorySystem.ts hotbar + tas
    EconomySystem.ts   kios & kotak penjualan
    DaySystem.ts       akhir hari (tidur/pingsan)
    ActionSystem.ts    aturan aksi pemain (dipakai offline & oleh server)
    AnimalSystem.ts    ternak: beli, pakan, senang, produk, upgrade kandang
    DialogSystem.ts    menjalankan dialog dari JSON
    SaveSystem.ts      localStorage, slot, versi & migrasi
    AudioSystem.ts     efek suara sintetis
  scenes/
    BootScene.ts       generate tekstur, pasang input
    MenuScene.ts       menu utama: single-player (slot save), server publik, server privat
    FarmScene.ts       dunia, pemain, NPC, tanaman, interaksi
    UIScene.ts         HUD, hotbar, kontrol sentuh, modal
  net/                 mode online: NetSession (koneksi Colyseus), config (alamat server, id pemain)
  entities/            Player, Npc, Animal, RemotePlayer
  ui/                  komponen UI (hotbar, joystick, dialog, toko, tas, menu)
  art/                 generator pixel art + palet (style guide)
server/                server online Colyseus (lihat docs/ONLINE.md)
```

### Menambah tanaman baru

Cukup tambah satu entri di `src/data/crops.json`, tanpa mengubah kode:

```json
{
  "id": "labu",
  "name": "Labu",
  "seasons": ["gugur"],
  "growDays": [2, 3, 3, 3],
  "regrowDays": 0,
  "seedPrice": 80,
  "sellPrice": 220,
  "art": { "type": "root", "leaf": "#4f9a3a", "fruit": "#e08a2a", "accent": "#ffd08a" }
}
```

Benih, hasil panen, ikon, sprite tumbuh, dan stok kios dibuat otomatis. `art.type` bisa `root`, `vine`, atau `stalk`.

### Save data

- Disimpan di `localStorage` dengan key `ladang-mungil:slot:0..2`.
- Format: `{ version, savedAt, meta, state }`. `version` diambil dari `SAVE_VERSION` di `config.ts`.
- Kalau bentuk data berubah: naikkan `SAVE_VERSION` dan tambahkan fungsi di `MIGRATIONS` (`SaveSystem.ts`). Field yang hilang otomatis diisi nilai default.
- Simpan otomatis: saat tidur/pingsan, saat tab disembunyikan atau HP dikunci, dan saat keluar ke menu. Bisa juga manual dari menu jeda.

## Build & upload ke itch.io

1. `npm run build`. Hasilnya di folder `dist/` (berisi `index.html` dan folder `assets/`). `vite.config.ts` sudah memakai `base: './'` supaya jalan dari subfolder.
2. Cek dulu: `npm run preview`, buka di browser.
3. Zip **isi** folder `dist` (bukan folder `dist`-nya), sehingga `index.html` ada di akar zip.
   - Windows: buka `dist`, pilih semua → klik kanan → *Send to → Compressed (zipped) folder*.
   - macOS: buka `dist`, pilih semua → klik kanan → *Compress*.
   - Linux/macOS terminal: `cd dist && zip -r ../ladang-mungil.zip . && cd ..`
4. Di itch.io: **Dashboard → Create new project**.
   - *Kind of project*: **HTML**.
   - Upload zip, centang **This file will be played in the browser**.
   - *Embed options*: ukuran misalnya 960 × 600, centang **Mobile friendly** (orientasi *Default*), **Fullscreen button**, dan **Automatically start on page load** kalau mau.
   - *Visibility*: **Draft** untuk tes pribadi, atau **Restricted** dengan password untuk penguji. Ganti ke **Public** kalau sudah siap.
5. Simpan, buka halaman game, dan tes juga dari HP.

Alternatif tanpa zip manual: pakai [butler](https://itch.io/docs/butler/) → `butler push dist <user-itch>/ladang-mungil:html5`.
