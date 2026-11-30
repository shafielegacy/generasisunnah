# Generasi Sunnah V3: Pelan Pendaftaran Ibu Bapa (29 November 2026)

**Status: Fasa A selesai (30 Nov 2026); Fasa B–D belum dibina.** Keputusan owner direkod sehingga 30 Nov 2026, 12:23 MYT. Spesifikasi kerja penuh (boleh disunting dan dikomen) ada dalam dokumen Claude "Spesifikasi Pendaftaran Ibu Bapa V3"; fail ini salinan ringkas untuk repo.

Ibu bapa log masuk dengan akaun Google sendiri, isi borang bernombor, upload slip online banking dan terus dapat **No. Daftar**. Admin sahkan bayaran di halaman Pentadbir, sistem keluarkan **No. Resit**. Selepas program, peserta yang layak dapat **No. Sijil**.

- **Skop:** Batch 3 dan seterusnya (tarikh belum ditetapkan). Dibina dan diuji dengan batch [QA] dahulu.
- **Tidak disentuh:** GS26 Batch 2 (5–6 Dis 2026) kekal dengan Google Form, sheet, QR dan kaunter sedia ada.
- **Asas sedia ada:** backend V3 sudah ada tempahan kuota berkunci, pendaftaran idempoten, kesan pendua dan rekod penjaga ikut akaun Google; masih dikunci (`GSV3_FEATURES.parentPortal = false`).

## 1. Keputusan owner

| Perkara | Keputusan |
| --- | --- |
| Soalan borang | Soalan Google Form GS26 + 7 penambahbaikan (semua diterima) |
| Umur | Diganti **tarikh lahir**; umur dikira automatik |
| Nombor langkah | Wajib pada setiap borang ibu bapa dan admin (1, 2, 3 … termasuk langkah akhir) |
| Format nombor | Bermula semula setiap batch, pendek: `GS27-B03-D001`, `GS27-B03-R001`, `GS27-B03-S001` |
| Sijil | **Wajib dah bayar** (disahkan) dan hadir sekurang-kurangnya sehari |
| Tak hadir langsung | Tiada sijil, status **Tidak hadir**; admin boleh **Beri sijil (pengecualian)** dengan sebab bertulis dalam log audit |
| Bayaran balik | Yuran tidak dikembalikan jika tidak hadir; ayat dalam kebenaran penyertaan |
| Parent lama (Batch 1/2) | Keputusan 30 Nov: daftar baharu dengan Google Sign In seperti parent lain. Rekod Batch 1/2 kekal dalam GS26 dan **tidak dipadankan** (bukan ikut telefon, bukan ikut e-mel). Check-in Batch 2 tidak berubah |
| Masa mula Fasa B | Keputusan 30 Nov 12:29 MYT: borang dibina **selepas Batch 2 tamat** (selepas 6 Dis 2026), kerana pendaftaran Batch 2 masih dibuka melalui Google Form. Sistem tidak diusik sebelum itu |
| Check-in V3 | Sama seperti homepage sekarang: QR poster yang sama + butang bulat Check-in (ikon imbas QR); No. Daftar + 4 digit akhir telefon; tanpa login Google; urusetia boleh tanda hadir manual |

Soalan terbuka (cadangan lalai digunakan sehingga owner memutuskan): diskaun adik-beradik (tiada), siapa sahkan bayaran (Admin sahaja), tahan tempat selepas slip ditolak (48 jam), e-mel kepada ibu bapa (tiada dalam fasa pertama; hanya dengan GO owner).

## 2. Penambahbaikan borang (diterima)

1. Maklumat penjaga (nama, hubungan, WhatsApp) diisi sekali, disimpan pada akaun Google dan siap terisi kali seterusnya.
2. Umur → tarikh lahir.
3. Hubungan kecemasan dipecah: nama, hubungan, **nombor telefon**.
4. Kebenaran dipecah: penyertaan = kotak wajib; gambar/video = Ya/Tidak berasingan (Tidak tetap boleh daftar).
5. Alahan dan kesihatan: Ya/Tidak dahulu, butiran hanya jika Ya.
6. Yuran ikut tetapan batch, bukan tetap RM50.
7. Nombor rujukan transaksi pendua ditanda amaran kepada admin (tidak ditolak automatik).

Tidak ditanya lagi (sistem isi): masa, e-mel, pilihan batch (senarai batch Dibuka dengan baki tempat), No. Daftar/Resit/Sijil, semua lajur AutoCrat.

## 3. Aliran ibu bapa (langkah bernombor)

1. Log masuk Google · 2. Pilih batch (tempat ditahan 15 minit) · 3. Maklumat penjaga · 4. Maklumat peserta · 5. Kesihatan dan alahan · 6. Hubungan kecemasan · 7. Kebenaran · 8. Bayaran (upload slip + butiran transaksi) · 9. Semak dan hantar → **No. Daftar**, status *Menunggu pengesahan* · 10. Rekod anak saya (status, No. Resit, upload slip baharu).

## 4. Aliran admin: Semak bayaran

1. Pilih batch · 2. Buka pendaftaran (paling lama di atas, amaran pendua) · 3. Semak slip bersebelahan butiran · 4. **Sah** (No. Resit serta-merta) atau **Tolak** dengan sebab yang dipaparkan kepada ibu bapa · 5. Selesai, direkod dalam log audit berantai.

Tempat dipegang semasa *Menunggu pengesahan* dan *Bayaran ditolak* (48 jam); selepas itu *Dibatalkan* dan tempat dilepaskan.

## 5. Status pendaftaran

```
Ditahan ──Hantar──► Menunggu pengesahan ──Admin Sah──► Disahkan ──Tamat + hadir──► Layak sijil
   │15 min                 │ Admin tolak  ▲ slip baharu                 │ tak hadir langsung
   ▼                        ▼              │                            ▼
Dilepaskan            Bayaran ditolak ─────┘                       Tidak hadir (pengecualian admin → sijil)
                            │ 48 jam
                            ▼
                       Dibatalkan
```

## 6. Nombor kekal

| Nombor | Contoh | Dikeluarkan bila | Siapa dapat |
| --- | --- | --- | --- |
| No. Daftar | `GS27-B03-D001` | Ibu bapa tekan Hantar | Semua pendaftaran yang berjaya dihantar |
| No. Resit | `GS27-B03-R001` | Admin tekan Sah | Bayaran disahkan sahaja (ikut urutan pengesahan) |
| No. Sijil | `GS27-B03-S001` | Admin tekan *Keluarkan No. Sijil* selepas batch Tamat | Bayaran disahkan + hadir ≥ 1 hari, atau pengecualian admin |

Nilai tetap (bukan formula/nombor baris), kaunter per batch per jenis dalam kunci skrip, tidak pernah diguna semula. Had 3 digit = 999 setiap batch, jadi had kuota batch diturunkan dari 1000 ke 999.

## 7. Slip bayaran

JPG/PNG/PDF, ≤ 5 MB selepas pemampatan dalam telefon (sisi terpanjang 1600 px). Disimpan peribadi dalam Drive akaun shafielegacy, folder `V3 Slip Bayaran / <Batch_ID>`, nama fail = No. Daftar + nombor cubaan. Skrip V3 diberi skop `drive.file` sahaja (hanya fail yang ia cipta). Dipaparkan kepada ADMIN melalui skrip V3, tiada pautan awam. Slip lama disimpan untuk audit.

## 8. Keselamatan dan prasyarat

- App Google *Generasi Sunnah Pentadbir* **In production** sejak 30 Nov 2026. Notis privasi versi 2 live (PR #16) meliputi data peserta, kesihatan, hubungan kecemasan, slip bank, tempoh simpanan (kesihatan 12 bulan; bayaran/kehadiran/sijil 7 tahun; profil penjaga 3 tahun tanpa aktiviti) dan cara minta padam (PDPA).
- Ibu bapa hanya nampak anak yang didaftar dengan akaun Google mereka (dikunci pada ID Google). Semua semakan di pelayan.
- Tiada nombor kad pengenalan. Token sesi dalam memori tab sahaja. Had hantaran per akaun. Semua tindakan dalam log audit berantai hash.
- Data dalam sheet dan folder Drive V3 sahaja; GS26 tidak disentuh.

## 9. Fasa pembinaan

| Fasa | Kandungan | Siap bila |
| --- | --- | --- |
| A | Notis privasi dikemas kini dan dimerge, URL dalam Branding, Publish app | **Selesai 30 Nov** (PR #16, app In production; akaun tanpa geran ditolak pelayan) |
| B | Borang langkah 1–9, Rekod anak saya, upload slip ke Drive, No. Daftar | Pendaftaran [QA] dari telefon sampai ke sheet V3 dengan slip dan No. Daftar; klik dua kali, pendua dan batch penuh ditolak |
| C | Semak bayaran, Sah/Tolak dengan sebab, slip baharu, pelepasan 48 jam, No. Resit | Admin sebenar sahkan/tolak pendaftaran [QA]; ibu bapa nampak status dan sebab |
| D | Kehadiran V3 (check-in ibu bapa seperti homepage + kaunter urusetia), Tidak hadir, pengecualian, No. Sijil | No. Sijil hanya untuk yang layak; cetakan sijil PDF ialah kerja berasingan (perlu GO) |

Setiap fasa: ujian luar talian (logik + pelayar desktop dan telefon) dan semua suite sedia ada lulus, kemudian ujian live dengan batch [QA] dan akaun owner. Ibu bapa sebenar hanya selepas GO owner. Tiada dakwaan PASS berdasarkan mock sahaja.

Berkaitan: [Status terkini](GS_STATUS_TERKINI_2026-11-29.md) · [Seni bina V3](GS_V3_ARCHITECTURE_2026-11-29.md) · [Pintu pelepasan V3](GS_V3_RELEASE_GATE_2026-11-29.md)
