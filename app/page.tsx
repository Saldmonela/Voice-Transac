'use client';

import { useState, useEffect } from 'react';
import { MicButton } from '@/components/MicButton';
import { TransactionList } from '@/components/TransactionList';
import { SummaryCard } from '@/components/SummaryCard';
import { Store } from 'lucide-react';

export default function Home() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ sales: 0, purchases: 0, profit: 0, activeDebt: 0, activeDebtors: 0 });
  const [lastTranscript, setLastTranscript] = useState<string>("");

  const fetchData = async () => {
    setLoading(true);
    try {
      const [txRes, summaryRes] = await Promise.all([
        fetch('/api/transactions'),
        fetch('/api/summary'),
      ]);

      if (txRes.ok) {
        const data = await txRes.json();
        setTransactions(data);

        if (summaryRes.ok) {
          const summary = await summaryRes.json();
          setStats({
            sales: summary.sales || 0,
            purchases: summary.purchases || 0,
            profit: summary.profit || 0,
            activeDebt: summary.activeDebt || 0,
            activeDebtors: summary.activeDebtors || 0,
          });
        } else {
          // Fallback to client-side calculation when summary API fails
          calculateStats(data);
        }
      }
    } catch (error) {
      console.error('Failed to fetch data', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateStats = (data: any[]) => {
    const today = new Date();
    const isToday = (dateString: string | Date) => {
      const d = new Date(dateString);
      return (
        d.getFullYear() === today.getFullYear() &&
        d.getMonth() === today.getMonth() &&
        d.getDate() === today.getDate()
      );
    };

    let sales = 0;
    let purchases = 0;

    data.forEach((t) => {
      if (!isToday(t.createdAt)) return;
      if (t.type === 'SALE') sales += Number(t.amount) || 0;
      if (t.type === 'PURCHASE') purchases += Number(t.amount) || 0;
    });

    setStats((prev) => ({
      ...prev,
      sales,
      purchases,
      profit: sales - purchases,
    }));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleVoiceSuccess = (result: any) => {
    if (result?.parsed_text) setLastTranscript(result.parsed_text);
    // Optimistically update or re-fetch
    // alert(result.message); // Optional feedback
    fetchData();
  };

  const handleParsed = (text: string) => {
    setLastTranscript(text || "");
  };

  return (
    <main className="min-h-screen bg-gray-50 max-w-md mx-auto shadow-2xl relative">
      {/* Header */}
      <header className="bg-blue-600 text-white p-6 rounded-b-3xl shadow-md">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="bg-white/20 p-2 rounded-lg">
              <Store className="text-white" size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold">Kasir Suara</h1>
              <p className="text-blue-100 text-xs">Asisten UMKM Cerdas</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-blue-100">Hari ini</p>
            <p className="font-bold text-lg">{new Date().toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
          </div>
        </div>

        {/* Summary Card */}
        <div className="mt-4">
           <SummaryCard stats={stats} />
        </div>
      </header>

      {/* Content */}
      <div className="p-4 -mt-6 space-y-3">
        {lastTranscript ? (
          <div className="rounded-2xl border border-blue-100 bg-white p-3 text-xs text-slate-700 shadow-sm">
            <div className="font-semibold text-blue-700">Teks terakhir (voice/OCR/ketik)</div>
            <div className="whitespace-pre-wrap break-words text-slate-800">{lastTranscript}</div>
          </div>
        ) : null}
        <TransactionList transactions={transactions} loading={loading} />
      </div>

      {/* Mic Button */}
      <MicButton onSuccess={handleVoiceSuccess} onParsedText={handleParsed} />
      {lastTranscript ? (
        <div className="fixed bottom-28 left-1/2 z-50 -translate-x-1/2 max-w-xs rounded-2xl bg-slate-900/90 px-4 py-3 text-[11px] text-white shadow-2xl border border-blue-200">
          <div className="text-[10px] font-semibold text-blue-200 uppercase tracking-wide">Teks terakhir</div>
          <div className="whitespace-pre-wrap break-words text-slate-50">{lastTranscript}</div>
        </div>
      ) : null}
    </main>
  );
}
