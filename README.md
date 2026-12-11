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
| `npm test` | tes otomatis (Vitest) untuk masa panen, pencurian, tambang, dan tanaman liar |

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
| Peta | M | tombol **Peta** kanan atas |
| Naik / turun kendaraan | V | tombol hijau **NAIK/TURUN** (muncul kalau punya kendaraan) |
| Tampilkan FPS | F3 | menu jeda → Tampilkan FPS |

Semua input diterjemahkan ke *named actions* (`up`, `down`, `left`, `right`, `action`, `bag`, `menu`, `slot1`–`slot9`, `next`, `prev`) di `src/systems/InputSystem.ts`. Keyboard, mouse dan touch memakai logika game yang sama.

## Cara main singkat

1. Ambil **Cangkul** (slot 1), hadap tanah cokelat di dalam pagar, tekan aksi.
2. Pilih **Benih**, tanam di tanah yang sudah dicangkul.
3. Pilih **Penyiram**, siram. Isi ulang di kolam. Tanaman hanya tumbuh di malam hari kalau disiram.
4. Masuk ke pintu rumah lalu pilih **Tidur**: energi pulih, hari berganti, game tersimpan otomatis.
5. Tanaman matang: tekan aksi untuk panen, atau pakai **Keranjang** untuk panen 3×3.
6. Jual di **kotak kayu** dekat rumah (dibayar besok pagi) atau di **kios** (langsung). Beli benih di kios.
7. Ajak **Pak Rimba** ngobrol. Dialognya bercabang dan bisa memberi hadiah.

Jam 02:00 pemain pingsan dan bangun dengan energi setengah.

### Beternak

Di kios, tab **Ternak**: beli ayam, domba, sapi, pakan, dan upgrade kandang (4 → 8 → 12 hewan).
Isi palung di kandang dengan pakan setiap hari dan elus hewan supaya senang. Hewan yang senang menghasilkan
telur, wol, atau susu lebih sering, bahkan dobel. Data hewan ada di `src/data/animals.json`.

### Menambang

Gua ada di ujung kanan bawah peta (ikuti jalan ke selatan). Pilih **Beliung**, hadap batu, tekan aksi.
Setiap pukulan memakai 2 energi. Batu urat muncul lagi setiap pagi.

| Batu | Pukulan (beliung lv1) | Beliung minimal | Harga jual |
| --- | --- | --- | --- |
| Batu | 2 | 1 | 5G |
| Tembaga | 4 | 1 | 30G |
| Besi | 6 | 2 | 70G |
| Emas | 8 | 3 | 150G |
| Permata | 10 | 3 | 400G |

Upgrade beliung di kios, tab **Alat**: level 2 = 1000G + 10 tembaga, level 3 = 2500G + 10 besi,
level 4 = 5000G + 10 emas. Setiap level menambah kekuatan pukulan. Angka ada di `src/data/mining.json`.
Save lama otomatis mendapat beliung level 1.

### Tanaman liar

Di padang bunga (kanan atas), tepi kolam, dan lembah selatan tumbuh tanaman liar sesuai musim,
maksimal 4 per area, muncul lagi setiap pagi. Ambil dengan tekan aksi (alat apa pun).

| Musim | Tanaman |
| --- | --- |
| Semi | Bunga Liar (15G), Daun Herbal (25G) |
| Panas | Bunga Liar, Buah Beri (35G) |
| Gugur | Buah Beri, Jamur Hutan (60G) |
| Dingin | Jamur Hutan, Daun Herbal |

Daun Herbal bisa dimakan: pilih di hotbar lalu tekan aksi (+15 energi). Bijih dan tanaman liar dijual di kios
atau kotak kayu. Data ada di `src/data/forage.json`.

## Revisi terbaru

- **Peta** (M / tombol Peta): seluruh dunia dengan posisimu, posisi pemain lain (online, dengan nama), kebunmu,
  kebun pemain lain (nama pemiliknya), kios, papan permintaan, gua tambang, danau/laut, dan pos perjalanan
  (hijau = sudah dibeli). Posisi diperbarui 4x per detik.
- **Kebun semua pemain sama luas**: kebun 14x10 dan kandang 12x6 dengan lumbung, sama dengan ladang utama
  (peta v4, 70x112). Tanaman dan dekorasi halaman di dunia online lama ikut dipindah otomatis.
- **Gua tambang lebih luas**: 26x14 petak dengan 32 batu urat (dulu 12).
- **Memancing lebih mudah**: bilah tangkap lebih lebar, ikan bergerak lebih pelan, progres turun lebih lambat,
  waktu menekan saat ikan menggigit 2 detik (dulu 1,3), dan gigitan datang lebih cepat.
- **Tidur di room publik**: hari berganti saat **separuh** pemain yang ada sudah tidur (dibulatkan ke atas),
  dan pemain yang masih bangun tidak dihitung pingsan. Room privat tetap menunggu semua pemain tidur.
  Jam 02:00 hari tetap berganti otomatis.

## Fitur update ke-3

Semua angka ada di `src/data/*.json`, jadi bisa diatur tanpa mengubah kode. Semua aksi baru dicek ulang di
server saat online (jarak, uang, barang, batas harian), dan dibatasi kecepatannya (rate limit).

- **Rumah & kebun bersebelahan.** Setiap kavling punya rumah dan kotak kirim tepat di atas kebunnya. Save dan
  dunia online lama dipindahkan otomatis ke peta baru.
- **Memancing.** Pilih joran, hadap air (danau, sungai, laut), tekan aksi. Tunggu gigitan, tekan aksi lagi, lalu
  jaga ikan di dalam bilah. Jenis ikan tergantung tempat, musim, jam, dan cuaca. Laut dalam hanya bisa dipancing
  dari perahu. Ada umpan, pelampung, upgrade joran (`fishing.json`, `fish.json`) dan **Buku ikan** di menu jeda.
- **Rumah.** Di pintu rumah: Tidur, Dapur, Peti, Akuarium, Mesin pengolah, Meja kerja, Dekorasi. Upgrade
  Gubuk → Rumah Kayu → Rumah Batu → Rumah Besar memakai uang + kayu/batu/bijih (`house.json`). Perabot dibeli di
  kios tab **Perabot**, ditaruh di dalam rumah atau di halaman. Kayu didapat dari tunggul pohon pakai kapak.
  Online: rumahmu bisa dikunjungi kalau kamu mengizinkan.
- **Chat (online).** Tombol **Chat** atau T. Bisikan: pilih penerima, atau ketik `/w nama pesan`. Emote muncul
  sebagai balon di atas kepala. Ada riwayat, batas panjang, anti-spam, filter kata kasar, bisukan & blokir
  (menu jeda → Pemain di room). Pengumuman sistem masuk ke **Notifikasi & kejadian**, terpisah dari chat.
- **Kendaraan.** Sepeda, gerobak (bak penyimpanan), kuda, perahu (naik/turun di dermaga). Beli di kios tab
  **Alat**, ganti warna di menu jeda → Kendaraan. Kendaraan tidak bisa dipakai/dicuri orang lain. Turun dulu
  untuk memakai alat.
- **Pos perjalanan cepat.** Tiang pos di desa, danau, tiap kavling, pantai, dan sungai. Pos desa gratis; pos lain
  dibeli sekali di tiangnya. Hadap tiang, tekan aksi, pilih tujuan.
- **Masak & buff.** Dapur di Rumah Kayu. Masakan memulihkan energi; beberapa memberi buff (lebih cepat, hemat
  energi, hoki memancing) sampai tidur.
- **Mesin & meja kerja.** Penggiling, pembuat keju, mesin mayones, alat tenun, tungku lebur (bijih → batangan).
  Hasil olahan dijual lebih mahal, tapi ada **batas jual harian** untuk barang tertentu (`crafting.json`).
- **Upgrade alat berantai.** Cangkul, penyiram, kapak naik level memakai batangan dari tungku (kios tab Alat).
- **Skill & perk.** Bertani, memancing, menambang, beternak naik level dari kegiatan masing-masing. Level 5 dan 10
  membuka perk (hemat energi, harga jual +10%, dll.). Lihat di menu jeda → Skill & quest harian.
- **Quest harian & papan permintaan.** Papan di desa, kiri kios: 3 quest + 2 permintaan warga baru tiap pagi.
  Hadiah diambil di papan (`progress.json`).
- **Cuaca, festival, event.** Festival tiap hari ke-7 musim (Bunga, Ikan, Panen Raya, Tambang); event harian acak
  untuk seluruh room (Pedagang Keliling, Hari Belajar, ...). Efeknya harga jual atau XP. Nama event tampil di
  bawah HUD (`events.json`).
- **Pencapaian.** 11 pencapaian dengan hadiah sekali. Online: diumumkan di notifikasi room.
- **Papan peringkat (online).** Menu jeda → Papan peringkat: total penjualan, total level skill, pencapaian,
  ikan tertangkap. Hanya nama dan angka yang dikirim, tidak pernah kode pemulihan.
- **Tukar barang (online).** Menu jeda → Pemain di room → nama → *Ajak tukar barang*. Kedua pihak mengisi
  tawaran (barang dan/atau uang), lalu **Kunci**. Kalau tawaran berubah, kunci lepas lagi. Barang baru berpindah
  setelah keduanya memilih **Setuju tukar**, dan server menukar sekaligus (gagal tanpa mengubah apa pun kalau tas
  penuh atau barang hilang). Alat tidak bisa ditukar; maksimal 6 jenis barang dan 20.000G per tukar.
- **Hewan peliharaan.** Kucing, anjing, kelinci di kios tab **Ternak** (satu per pemain). Mengikuti kamu dan
  terlihat pemain lain. Elus sekali sehari (hadap peliharaan lalu tekan aksi, atau menu jeda → Peliharaan).
  Kalau sayang, kadang membawa hadiah di pagi hari.

## Mode online

Menu utama: **Single-player** (offline, slot save seperti biasa), **Server publik** (daftar room terbuka),
atau **Server privat** (room dengan kode, password opsional). Panduan deploy server dan cara tes 2 pemain ada di
[docs/ONLINE.md](docs/ONLINE.md).

**Kebun sendiri.** Setiap pemain di room mendapat kavling sendiri (ladang + kandang) dengan papan nama,
plus uang, tas, energi, ternak, dan beliung sendiri. Pembuat room mendapat ladang utama; pemain lain mendapat
kavling di selatan (maksimal 8 pemain per room). Kebun tetap berjalan saat pemiliknya offline.

**Tersimpan permanen.** Dunia room disimpan di server (setiap 60 detik, saat ganti hari, saat room kosong, dan
saat server dimatikan). Gabung lagi dengan kode yang sama untuk melanjutkan. Kalau room kosong lama, waktu
dikejar saat dibuka lagi: 1 hari game per 24 jam, maksimal 3 hari, dan kerusakannya dibatasi (ternak paling
lama lapar 1 hari, tanaman matang paling banyak turun kualitas sekali). Room publik yang aktif dalam 7 hari
terakhir tetap muncul di daftar.

**Kode pemulihan.** Akunmu tersimpan di browser. Lihat kodenya di menu utama → *Kode pemulihan akun* (atau menu
jeda saat online). Di HP/browser lain, buka menu yang sama dan tempel kodenya untuk memakai kebun yang sama.

**Masa panen dan mengambil hasil kebun orang.** Di mode online, tanaman matang berisi beberapa hasil (lobak 3,
tomat 2, jagung 2). Setelah satu malam tidak dipanen hasilnya turun (75%), setelah dua malam layu. Selama
*masa panen pemilik* (default 10 menit setelah matang) hanya pemilik yang boleh memanen. Setelah itu, kalau room
mengizinkan, pemain lain bisa mengambil 1 hasil dengan menekan aksi di tanaman itu:

- tidak pernah hasil terakhir, jeda 30 detik antar percobaan;
- maksimal 6 kali per hari dari kebun yang sama, dan kebun maksimal kehilangan 12 hasil per hari;
- kebun pemain baru dilindungi 1 jam pertama;
- kalau pemiliknya online dan berada dalam 6 petak, pencuri **tertangkap basah**: gagal dan membayar denda 50G ke pemilik;
- pertahanan kebun di kios, tab **Alat**: Orang-orangan sawah 250G (gagal 25%), Pagar kuat 800G (batas 6 per hari),
  Anjing penjaga 2000G (gagal 50%). Peluang gagal maksimal 75%.

Pemilik mendapat notifikasi langsung, dan ringkasan kejadian saat masuk lagi. Semua kejadian bisa dilihat di
menu jeda → *Catatan kejadian*. Semua aturan dicek di server. Angka bisa diubah di `src/data/online.json`.
Di mode single-player semuanya tetap seperti dulu (1 hasil per panen, tidak ada layu karena tidak dipanen).

**Tambang dan tanaman liar online.** Tambang **per pemain**: setiap pemain punya batu uratnya sendiri di gua.
Tanaman liar **bersama**: satu daftar untuk seluruh room, siapa cepat dia dapat. Hasil acak ditentukan server.

### Cara mengatur opsi room

- **Saat membuat room** (Server publik/privat → *Buat room*): isi *Boleh ambil hasil kebun orang lain?*
  (default **Ya** untuk room publik, **Tidak** untuk room privat) dan *Masa panen pemilik* (0 sampai 60 menit, default 10).
- **Setelah room jalan**, pembuat room membuka menu jeda → **Kelola room**:
  - *Izinkan pencurian*: Ya/Tidak (berlaku langsung untuk semua pemain);
  - *Masa panen pemilik*: ubah menitnya;
  - *Papan peringkat* (khusus room privat): Aktif/Mati. Di room publik papan peringkat selalu aktif;
  - khusus room privat, pilih nama pemain untuk **Kosongkan ladangnya**, **Keluarkan (10 menit)**, atau
    **Hapus pemain & datanya** (kavlingnya kosong lagi). Setiap pilihan minta konfirmasi sekali lagi.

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
    fish.json, fishing.json  ikan, joran, umpan, pelampung, minigame
    house.json, furniture.json, recipes.json  rumah, perabot, resep masakan
    chat.json          batas chat, emote, filter kata
    vehicles.json      kendaraan, warna, harga pos perjalanan
    crafting.json      mesin, meja kerja, buff, upgrade alat, batas jual harian
    progress.json      skill, perk, quest harian, permintaan warga
    events.json        festival, event harian, pencapaian
    pets.json          hewan peliharaan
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
    FishingSystem.ts, HouseSystem.ts, VehicleSystem.ts, CraftSystem.ts  fitur update ke-3
    ProgressSystem.ts  skill, quest, pencapaian;  EventSystem.ts festival & event
    TradeSystem.ts     tukar barang (atomik);  PetSystem.ts hewan peliharaan;  ChatFilter.ts filter chat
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
