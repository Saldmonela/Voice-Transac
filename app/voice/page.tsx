'use client';

import { MicLiveTranscribe } from '@/components/MicLiveTranscribe';

export default function VoicePage() {
  return (
    <main className="min-h-screen bg-gray-50 max-w-md mx-auto shadow-2xl overflow-hidden">
      {/* Header */}
      <header className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-6">
        <h1 className="text-xl font-bold">🎤 Voice Live</h1>
        <p className="text-blue-100 text-sm">Bicara untuk mencatat transaksi secara real-time</p>
      </header>

      {/* Content */}
      <div className="p-4 h-[calc(100vh-120px)]">
        <MicLiveTranscribe />
      </div>
    </main>
  );
}
