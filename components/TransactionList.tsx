'use client';

import { ArrowUpRight, ArrowDownLeft, Clock } from 'lucide-react';

interface Transaction {
  id: string;
  type: string;
  amount: number;
  createdAt: string;
  rawText: string;
  items: any[];
}

export function TransactionList({ transactions, loading }: { transactions: Transaction[], loading: boolean }) {
  if (loading) return <div className="p-4 text-center text-gray-500">Memuat transaksi...</div>;

  if (transactions.length === 0) {
    return (
      <div className="p-8 text-center text-gray-400 bg-gray-50 rounded-xl border border-dashed border-gray-200">
        <p>Belum ada transaksi hari ini.</p>
        <p className="text-sm">Tekan tombol mikrofon untuk mulai.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24">
      <h2 className="text-lg font-bold text-gray-800 px-1">Riwayat Transaksi</h2>
      {transactions.map((t) => (
        <div key={t.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex items-start justify-between">
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-full ${t.type === 'SALE' ? 'bg-green-100 text-green-600' : t.type === 'PURCHASE' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-600'}`}>
              {t.type === 'SALE' ? <ArrowUpRight size={20} /> : t.type === 'PURCHASE' ? <ArrowDownLeft size={20} /> : <Clock size={20} />}
            </div>
            <div>
              <p className="font-medium text-gray-900 capitalize">{t.type.replace('_', ' ').toLowerCase()}</p>
              <p className="text-xs text-gray-500 line-clamp-1">"{t.rawText}"</p>
              <p className="text-xs text-gray-400 mt-1">{new Date(t.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          </div>
          <div className="text-right">
            <p className={`font-bold ${t.type === 'SALE' ? 'text-green-600' : 'text-gray-900'}`}>
              {t.type === 'SALE' ? '+' : '-'} Rp {t.amount.toLocaleString('id-ID')}
            </p>
            <p className="text-xs text-gray-500">{t.items.length} item</p>
          </div>
        </div>
      ))}
    </div>
  );
}
