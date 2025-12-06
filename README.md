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

## 🎙️ Realtime STT (Speech-to-Text) - WebSocket Mode

Fitur baru yang in-development: **Live Transcription** dengan streaming real-time via WebSocket.

### Arsitektur

```
[Browser Mic] --> [WebSocket Client] --> [WS Server :8080] --> [STT Provider]
                                                  |
                                                  v
                                        [interim/final transcripts]
                                                  |
                                                  v
                                         [/api/parse-text]
```

### Setup Realtime STT

1. **Install Dependencies**

   ```bash
   npm install
   ```

2. **Start WebSocket Server** (Terminal 1)

   ```bash
   npm run ws:dev
   ```

   Server akan berjalan di `ws://localhost:8080`

3. **Start Next.js App** (Terminal 2)

   ```bash
   npm run dev
   ```

4. **Environment Variable (opsional)**
   Tambahkan di `.env`:
   ```env
   NEXT_PUBLIC_WS_URL="ws://localhost:8080"
   ```

### Cara Menggunakan

Gunakan komponen `<MicLiveTranscribe />` di halaman:

```tsx
import { MicLiveTranscribe } from "@/components/MicLiveTranscribe";

export default function VoicePage() {
  return (
    <div className="p-4 h-screen">
      <MicLiveTranscribe />
    </div>
  );
}
```

### WebSocket Messages

**Client to Server:**

```json
// Start recording
{ "type": "control", "action": "start" }

// Send audio chunk
{ "type": "chunk", "data": "<base64 audio>" }

// End phrase (silence detected)
{ "type": "control", "action": "end_phrase" }

// Stop recording
{ "type": "control", "action": "stop" }
```

**Server to Client:**

```json
// Interim transcript (while speaking)
{ "type": "interim", "text": "jual mie instan" }

// Final transcript (phrase complete)
{ "type": "final", "text": "jual mie instan 2 bungkus 3500" }

// Error
{ "type": "error", "error": "Connection failed" }
```

### TODO: Real STT Integration

Cari komentar `// TODO` di `server/ws-server.ts` untuk integrasi:

- OpenAI Realtime API
- Google Cloud Speech-to-Text
- Whisper Streaming
- Deepgram

---

**Hackathon Project - 7 Days Challenge**
