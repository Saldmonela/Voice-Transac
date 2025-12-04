# Kasir Suara (Voice-First AI Assistant)

**Inovasi AI: Mendorong Usaha Lokal dengan AI Inklusif**

Kasir Suara adalah asisten keuangan berbasis suara untuk UMKM (Warung, Pedagang Pasar) yang memungkinkan pencatatan transaksi hanya dengan berbicara.

## 🌟 Fitur Utama

- **Voice-First Recording**: Cukup tekan tombol dan bicara ("Jual beras 5 kilo", "Bu Tejo ngutang 50 ribu").
- **AI Parsing (GPT-4o)**: Mengubah ucapan natural (termasuk slang/bahasa daerah) menjadi data transaksi terstruktur.
- **Pencatatan Otomatis**: Transaksi Penjualan, Pembelian, dan Utang tercatat otomatis di database.
- **Ringkasan Harian**: Dashboard sederhana menampilkan total pemasukan, pengeluaran, dan keuntungan hari ini.
- **Desain Inklusif**: Tombol besar, UI sederhana, cocok untuk pengguna yang tidak terbiasa teknologi rumit.

## 🛠️ Tech Stack

- **Frontend**: Next.js 14+ (App Router), Tailwind CSS, Lucide React.
- **Backend**: Next.js API Routes.
- **Database**: SQLite (via Prisma) - Mudah dideploy dan dipindahkan ke Postgres.
- **AI**: OpenAI Whisper (Speech-to-Text) & GPT-4o (Parsing).

## 🚀 Cara Menjalankan (Local)

1.  **Clone & Install**

    ```bash
    git clone <repo-url>
    cd kasir-suara
    npm install
    ```

2.  **Setup Environment**
    Buat file `.env` di root folder dan isi:

    ```env
    DATABASE_URL="file:./dev.db"
    OPENAI_API_KEY="sk-..." # Masukkan API Key OpenAI Anda
    ```

3.  **Setup Database**

    ```bash
    npx prisma generate
    npx prisma migrate dev --name init
    ```

4.  **Jalankan Aplikasi**
    ```bash
    npm run dev
    ```
    Buka [http://localhost:3000](http://localhost:3000) di browser.

## 📱 Cara Penggunaan

1.  **Mencatat Transaksi**:

    - Klik tombol **Mikrofon** di bawah layar.
    - Ucapkan transaksi, contoh: _"Jual telur 2 kilo, 32 ribu per kilo"_.
    - Tunggu sebentar, transaksi akan muncul di daftar.

2.  **Mencatat Utang**:

    - Ucapkan: _"Bu Tejo ngutang gula 2 kilo sama minyak, total 45 ribu"_.
    - Sistem akan mencatatnya sebagai **DEBT_ADD**.

3.  **Pelunasan Utang**:

    - Ucapkan: _"Bu Tejo bayar utang 20 ribu"_.
    - Sistem akan mencatatnya sebagai **DEBT_PAYMENT**.

4.  **Melihat Ringkasan**:
    - Lihat kartu di bagian atas untuk total Penjualan, Pembelian, dan Keuntungan hari ini.

## ⚠️ Catatan Penting

- Pastikan Anda memiliki koneksi internet untuk fitur AI (OpenAI API).
- Jika mengalami error pada database, coba hapus folder `prisma/migrations` dan file `dev.db`, lalu jalankan `npx prisma migrate dev` lagi.

---

**Hackathon Project - 7 Days Challenge**
