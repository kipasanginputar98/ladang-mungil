# Ladang Mungil: GDD satu halaman

**Genre**: farming sim santai, 2D top-down pixel art · **Platform**: browser (laptop & HP) · **Engine**: Phaser 4 + TypeScript + Vite · **Sesi main**: 5–15 menit per hari dalam game

## Konsep
Kamu mewarisi ladang kecil di lembah yang tenang. Cangkul, tanam, siram, panen, jual, lalu kembangkan ladangmu dari hari ke hari mengikuti empat musim. Fokus pada ritme harian yang menenangkan dan keputusan kecil: tanam apa, kapan, dan berapa energi yang tersisa.

## Pilar desain
1. **Ritme harian yang jelas**: bangun, rawat ladang, jual, tidur. Satu hari ≈ 14 menit nyata.
2. **Keputusan sederhana tapi berarti**: tanaman cepat vs mahal, sekali panen vs berbuah ulang, musim yang tepat.
3. **Nyaman di mana saja**: kontrol keyboard/mouse dan touch setara, sesi pendek, simpan otomatis.

## Core loop
Cangkul (−2 energi) → tanam benih → siram (−1 energi, air terbatas, isi di kolam) → tidur → tanaman yang disiram naik tahap → panen → jual (kotak: dibayar besok, kios: langsung) → beli benih → ulangi.

## Sistem MVP
| Sistem | Isi |
| --- | --- |
| Dunia | 1 peta 40×30 tile: rumah, ladang berpagar (140 petak), jalan, kolam, kios, kotak jual |
| Waktu | 06:00–02:00, 0,7 dtk nyata = 1 menit game, siang–senja–malam, pingsan jam 02:00 |
| Musim | Semi, Panas, Gugur, Dingin; 10 hari per musim; tanaman salah musim layu |
| Tanaman | Lobak (Semi/Gugur, 4 hari, 45G), Tomat (Semi/Panas, 7 hari, berbuah ulang tiap 3 hari, 30G), Jagung (Panas/Gugur, 10 hari, 120G) |
| Energi | 100 maks, pulih penuh saat tidur, setengah kalau pingsan |
| Inventory | Hotbar 9 slot + tas 18 slot, tumpukan maks 99 |
| Alat | Cangkul, Penyiram (20 air), Keranjang (panen 3×3), Benih |
| Ekonomi | Uang awal 150G, kios hanya menjual benih musim ini |
| NPC | Pak Rimba: berjalan berkeliling, dialog bercabang, memberi benih |
| Save | 3 slot localStorage, berversi dengan migrasi (v1→v2), simpan otomatis |
| Ternak | Ayam (telur, tiap hari), Domba (wol, 3 hari), Sapi (susu, 2 hari); kandang 4/8/12; pakan harian di palung; rasa senang 0–255 menentukan produksi (tidak ada di bawah 60, dobel di atas 200) |
| Online | Server Colyseus authoritative; room publik (daftar) dan privat (kode + password, 2–8 pemain); lahan & kandang bersama, uang/tas/energi per pemain; ganti hari saat semua tidur atau jam 02:00; chat; reconnect otomatis |

## Kontrol
Laptop: WASD/panah, Spasi atau klik untuk aksi, 1–9 ganti item, I tas, Esc menu. HP: joystick mengambang di kiri, tombol AKSI dan TAS di kanan, tap hotbar, tombol menu kanan atas. Semua lewat named actions yang sama.

## Gaya visual & audio
Pixel art 16×16, palet hangat dan lembut (hijau rumput, cokelat tanah, atap merah bata, UI ungu tua dengan bingkai krem), garis tepi gelap di semua sprite. Semua sprite digenerate dari kode (`src/art`). Suara chiptune sintetis: cangkul, siram, tanam, panen, koin, dialog. Game feel: tanaman "pop" saat tumbuh, partikel tanah/air/panen, ikon terbang ke pemain, teks melayang.

## Target teknis
60 fps di HP kelas menengah: satu atlas tekstur, tilemap, physics arcade dengan delta time, canvas seukuran pixel layar asli (tajam di semua ukuran) dengan zoom kelipatan bulat, kamera halus yang dibulatkan ke grid pixel, kualitas turun otomatis kalau FPS di bawah 50. Joystick analog.

## Ditunda (setelah MVP)
Interior rumah, upgrade alat, cuaca/hujan, lebih banyak NPC + hubungan/hadiah, kalender & festival, memancing, tambang, crafting, musik latar, peta tambahan, achievement, PWA offline.

## Ukuran sukses MVP
Pemain baru paham loop dalam 2 menit tanpa tutorial panjang, bisa menyelesaikan satu musim penuh, dan game berjalan mulus di laptop dan HP.
