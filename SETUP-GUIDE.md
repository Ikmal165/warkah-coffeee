# Panduan: borang → quotation automatik → deposit → invois

## Aliran sekarang

| # | Siapa | Apa berlaku |
|---|---|---|
| 1 | Pelanggan | Isi borang di landing page, termasuk **berapa hari event** |
| 2 | Automatik | Maklumat masuk Sheet. Transport dikira **RM 50 × bilangan hari** (2 hari = RM 100) |
| 3 | Automatik | Quotation PDF dijana dan **terus dihantar ke email pelanggan** |
| 4 | Automatik | **Anda dapat salinan (BCC) dengan PDF**, dan satu email ringkasan (nama, cup, jumlah, deposit) |
| 5 | Pelanggan | Bayar deposit 50%, hantar resit kepada anda |
| 6 | Anda | Taip jumlah deposit dan tarikh bayaran dalam Sheet, klik **Warkah > Invoice: create PDF**, semak |
| 7 | Anda | Klik **Warkah > Invoice: send to customer** |

Invois masih anda semak dahulu sebelum dihantar. Hanya quotation yang automatik.

---

## Tukar kepada jenama Warkah (buat sekali)

Fail yang berubah: `Code.gs`, `index.html`, `warkah-quotation-template.pptx`, `warkah-invoice-template.pptx`.

1. **Templat baru:** upload kedua-dua fail `.pptx` ke Google Drive, klik kanan > **Open with > Google Slides**, kemudian **File > Save as Google Slides**. Salin ID dalam URL (antara `/d/` dan `/edit`) dan tampal ke `QUOTATION_TEMPLATE_ID` dan `INVOICE_TEMPLATE_ID` dalam `Code.gs`. Jika langkah ini dilangkau, PDF masih guna templat 3BYTREE yang lama.
2. **Code.gs** dan **laman web:** ikut langkah "Cara kemas kini" di bawah. URL web app kekal sama, jadi `ENDPOINT` dalam `index.html` tidak perlu diubah.
3. Menu Sheet kini bernama **Warkah** dan folder PDF baharu bernama **Warkah Quotations**. PDF lama kekal dalam folder **3BYTREE Quotations**.
4. Dalam templat, semak nombor pendaftaran `(AS0517232-K)`, nombor telefon dan maklumat bank. Saya tidak ubah semua itu.
5. `OWNER_EMAIL` (dalam `Code.gs`) dan email di bahagian hubungi `index.html` masih alamat Gmail lama. Tukar bila email Warkah sudah sedia.

---

## Cara kemas kini (kod baru)

Fail yang berubah: `Code.gs`, `index.html`. ID templat anda sudah ada dalam `Code.gs` yang baru ini.

**1. Apps Script**
1. Buka Sheet, **Extensions > Apps Script**.
2. Dalam `Code.gs`, **Ctrl+A**, kemudian tampal seluruh isi `Code.gs` yang baru. **Ctrl+S** untuk Save.
3. Semak bahagian atas: kedua-dua `QUOTATION_TEMPLATE_ID` dan `INVOICE_TEMPLATE_ID` ada ID.
4. Klik **Deploy > Manage deployments > ikon pensil > Version: New version > Deploy**. **Wajib**, kalau tidak laman web masih guna kod lama. URL kekal sama.

**2. Sheet**
Klik **Warkah > Set up the sheet (run once)** sekali lagi. Ia menambah lajur **Event days** (lajur paling hujung). Data sedia ada tidak dipadam.

**3. Laman web**
Di GitHub, upload `index.html` baru (nama sama, **Add file > Upload files > Commit changes**). Vercel akan deploy semula dalam kira-kira satu minit. Tekan **Ctrl+F5** bila uji.

---

## Ujian (guna email anda sendiri, tarikh event beberapa bulan ke hadapan)

1. Isi borang, pilih **2 hari**. Anggaran di borang patut tunjuk transport **RM 100.00**.
2. Dalam masa kira-kira 10 saat, **peti email anda** terima:
   - email quotation dengan PDF (sebagai pelanggan),
   - satu salinan BCC,
   - email ringkasan "Quotation A000xx sent".
3. Buka PDF: baris Transportation patut tulis **Quantity 2, Unit Price RM 50.00, Total RM 100.00**.
4. Sheet: status **Quotation sent**, lajur Transport **100**, Event days **2**.
5. Padam baris ujian selepas selesai.

## Kalau yuran transport perlu diubah (contoh venue jauh)

Quotation sudah sampai kepada pelanggan, tapi anda boleh betulkan:
1. Dalam Sheet, tukar nilai dalam lajur **Transport fee (RM)** (contoh 120).
2. Klik sel pada baris itu, **Warkah > Quotation: re-create PDF**.
3. **Warkah > Quotation: send to customer**, klik **Yes** (ia akan tanya kerana sudah pernah dihantar).

Jika jumlah transport bukan RM 50 × hari, PDF akan tunjuk satu baris Transportation dengan jumlah yang anda taip.

---

## Tetapan dalam `CONFIG` (bahagian atas Code.gs)

| Tetapan | Maksud |
|---|---|
| `TRANSPORT_PER_DAY: 50` | Caj transport sehari (RM) |
| `AUTO_SEND_QUOTATION: true` | `true` = terus hantar kepada pelanggan. Tukar kepada `false` jika mahu semak dahulu sebelum hantar |
| `MAX_AUTO_PER_EMAIL: 3` | Had email automatik kepada alamat yang sama dalam 6 jam |
| `MIN_MAIL_QUOTA_LEFT: 20` | Berhenti auto-hantar bila baki kuota email harian di bawah angka ini |
| `OWNER_EMAIL` | Penerima BCC dan ringkasan |

Jika ubah `TRANSPORT_PER_DAY`, ubah juga `TRANSPORT_PER_DAY = 50` dalam skrip `index.html` dan ayat "RM 50" pada laman.

## Perkara penting

- **Quotation dihantar tanpa anda semak.** Pastikan harga, maklumat bank dan terma dalam templat Slides betul. Salinan BCC membolehkan anda lihat apa yang pelanggan terima.
- **Transport tetap RM 50 sehari untuk semua lokasi.** Untuk venue jauh, betulkan melalui langkah di atas selepas anda terima email ringkasan.
- **Perlindungan spam:** borang ini awam dan menghantar email daripada akaun anda. Ia ada perangkap bot, had 3 email setiap alamat dalam 6 jam, dan berhenti auto-hantar jika kuota hampir habis. Jika itu berlaku, email ringkasan akan beritahu bahawa quotation **belum dihantar** dan anda boleh hantar sendiri melalui menu.
- **Had email Gmail:** kira-kira 100 email sehari untuk akaun biasa (setiap quotation guna satu untuk pelanggan dan satu ringkasan untuk anda).
- **Tarikh event lepas** ditolak oleh borang. Jika tarikh akhir deposit (dua bulan sebelum event) sudah lepas, email pelanggan akan tulis "as soon as possible".
- **Privasi:** hanya anda patut ada akses kepada Sheet dan folder **Warkah Quotations** dalam Drive. Jika repository GitHub anda Public, jangan letak fail templat dan `Code.gs` di dalamnya.
- **Sebelum URL web app disambung:** jika `ENDPOINT` kosong, butang borang akan buka WhatsApp dengan mesej siap diisi.
