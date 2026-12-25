# Video ucapan perkahwinan (QR di meja)

Tiada iPad. Satu QR per event dicetak dan diletak di setiap meja. Tetamu imbas dengan telefon sendiri, rakam ucapan, video terus masuk Google Drive anda, dan pengantin dapat semuanya.

| Peranan | Buat apa | Halaman |
|---|---|---|
| **Admin** (awak) | Jana QR per event, cetak kad meja, ambil pautan pengantin | `/admin` |
| **Tetamu** | Imbas QR, rakam, hantar kepada pengantin, simpan video dalam telefon sendiri | `/record?event=…&k=…` (dari QR) |
| **Pengantin** | Tengok dan muat turun semua ucapan selepas majlis | `/gallery?event=…&key=…` |

Dwibahasa **BM / EN**: butang BM | EN di setiap halaman. Bahasa asal ikut `defaultLang` dalam template event, dan pilihan tetamu diingati.

```
telefon tetamu ──rakam──▶ Google Drive (folder event awak)
      │                         ▲
      └─ simpan ke telefon      └── galeri pengantin ──▶ muat turun semua
                                    + video compile (tools/compile.sh)
```

QR **sama untuk setiap meja** dalam satu event. Setiap event ada kunci sendiri, dijana daripada satu rahsia (`EVENT_SECRET`), jadi tiada kunci untuk disalin.

## Setup sekali sahaja

### 1. Google Drive (~10 minit)
Apl guna Drive **awak**, jadi video guna kuota Drive awak dan masuk ke `My Drive / Wish Booth / <event>/`.

1. [Google Cloud Console](https://console.cloud.google.com/) → projek baru → hidupkan **Google Drive API**.
2. OAuth consent screen → External → tambah Gmail awak sebagai test user → **Publish app** (supaya refresh token tak luput selepas 7 hari; skop `drive.file` tak perlukan pengesahan Google).
3. Credentials → **OAuth client ID** (Web application) → tambah redirect URI `https://developers.google.com/oauthplayground`.
4. [OAuth Playground](https://developers.google.com/oauthplayground) → ikon gear → tick **Use your own OAuth credentials** → tampal client ID/secret → authorize skop `https://www.googleapis.com/auth/drive.file` → **Exchange authorization code** → salin **refresh token**.

### 2. Vercel
1. **Fail `api/`, `public/` dan `vercel.json` mesti di ROOT repo GitHub**, bukan di dalam sub-folder. (Zip ini sudah dibungkus begitu. Kalau repo awak ada folder `wish-booth/`, sama ada keluarkan fail ke root atau set **Settings → General → Root Directory** kepada `wish-booth`.)
2. Settings → Environment Variables (lihat `.env.example`):

| Nama | Nilai |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | dari langkah Google |
| `EVENT_SECRET` | rentetan rawak panjang, contoh `openssl rand -hex 32`. **Jangan tukar selepas QR dicetak**, semua QR akan mati |
| `ADMIN_KEY` | kata laluan admin awak (sekurang-kurangnya 8 aksara) |
| `DRIVE_ROOT_NAME` | `Wish Booth` (nama folder induk di Drive) |
| `CLOSED_EVENTS` | (pilihan) slug event yang tak lagi terima upload |

3. **Redeploy** (env var hanya terpakai pada deployment baru). Buka `https://<projek>.vercel.app/admin` untuk sahkan.

## Event baru

1. Salin `public/events/demo.json` → `public/events/<slug>.json` (slug: huruf kecil, nombor, sengkang). Ubah nama pengantin, tarikh, warna, soalan galakan, tempoh (`maxSeconds`).
2. Tambah event dalam `public/events/index.json` (supaya muncul dalam senarai admin).
3. `git push`. Vercel deploy semula sendiri.
4. Buka `/admin` → pilih event → **QR** dan **kad meja** sudah siap. Tetapkan bilangan kad (bilangan meja), **Cetak**: A4, skala 100%, tanpa margin, hidupkan "background graphics". Setiap A4 ada 4 kad A6.
5. **Sebelum majlis: uji sendiri.** Imbas kad cetak dengan telefon, rakam, hantar, semak video muncul dalam Drive.

Template boleh dwibahasa: mana-mana teks boleh jadi `"teks"` atau `{ "ms": "…", "en": "…" }`.

## Hari majlis
Letak kad di setiap meja. Tiada apa lagi untuk dijaga. Tetamu tak perlu pasang apa-apa. Kalau kamera dalam halaman tak boleh dibuka (contoh dalam sesetengah apl), tetamu boleh guna kamera telefon sendiri melalui pautan "Atau pilih video dari telefon".

## Selepas majlis
1. **Pengantin dapat semua video:** `/admin` → pautan galeri pengantin (rahsia, jangan letak di meja). Mereka boleh tengok, muat turun satu-satu atau semua. Anda juga boleh kongsi terus folder Drive kepada mereka.
2. **Video compile:** muat turun folder event dari Drive (klik kanan → Download), nyahzip, kemudian:
   ```bash
   brew install ffmpeg      # sekali sahaja
   bash tools/compile.sh -t "Aiman & Sofea" -s "23 November 2026" -n ~/Downloads/demo moments.mp4
   ```
   `-t/-s` = kad tajuk, `-n` = nama tetamu di bawah klip, tambah `1280x720` di hujung untuk landskap. Semua klip diseragamkan (saiz, bunyi, format) jadi video webm dari Android dan mov dari iPhone boleh digabung.
3. **Tutup upload:** letak slug dalam `CLOSED_EVENTS` dan redeploy.

## Apa yang sudah diuji, dan apa yang belum
Diuji secara automatik (57 semakan, termasuk browser sebenar dengan kamera palsu): kunci dan kebenaran, QR boleh diimbas, kad cetak (2 halaman A4 untuk 6 kad), flow rakam → hantar → simpan, fallback tanpa kamera, hantar semula tanpa pendua, galeri pengantin, BM/EN, `compile.sh` dengan klip pelbagai format.

**Belum diuji, sila uji sebelum majlis** (persekitaran saya tiada Google dan tiada telefon sebenar):
1. **Upload terus ke Google Drive dari pelayar** (bergantung pada CORS). Kalau hantar gagal walaupun ada internet, beritahu saya dan saya tukar kepada upload berkeping melalui `/api`.
2. **iPhone Safari dan Android Chrome sebenar:** kamera, rakaman, butang "Simpan video ke telefon" (iPhone: pilih "Save Video").
3. **Pengantin guna iPhone:** video yang dirakam telefon Android mungkin format WebM yang tak dimainkan Safari. Muat turun masih boleh, dan `compile.sh` menukarnya kepada MP4.
4. **Cetak sebenar:** semak saiz QR dan imbas kad yang dicetak.

## Had yang perlu tahu
- **Sesiapa yang ada QR boleh upload.** Setiap event ada kunci sendiri dan ada `CLOSED_EVENTS` sebagai suis tutup, tapi tiada had kadar. Jangan siar gambar QR di media sosial.
- **Privasi:** video disimpan dalam Drive awak dan hanya dilihat pengantin melalui pautan rahsia. Skrin tetamu sudah nyatakan video dihantar kepada pengantin. Beritahu pengantin bahawa awak menyimpan salinan, dan padam selepas diserahkan.
- **Saiz:** ucapan 15 saat ≈ 5 MB. 200 tetamu ≈ 1 GB, dalam kuota Drive percuma 15 GB. Had satu video 150 MB.
- Setiap tontonan video di galeri melalui Vercel (bandwidth). Mencukupi untuk satu majlis.
- Belum ada padam/moderasi video dalam galeri (padam terus di Drive).
- Compile automatik di pelayan perlukan worker ffmpeg berasingan (Vercel tak sesuai). Buat di laptop dulu.
