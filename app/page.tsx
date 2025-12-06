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
    let activeDebt = 0;
    let debtors = new Set();

    data.forEach((tx) => {
      if (isToday(tx.createdAt)) {
        if (tx.type === 'SALE') sales += tx.amount;
        if (tx.type === 'PURCHASE') purchases += tx.amount;
        if (tx.type === 'DEBT_ADD') {
          activeDebt += tx.amount;
          if (tx.debt?.debtorName) debtors.add(tx.debt.debtorName);
        }
        if (tx.type === 'DEBT_PAYMENT') activeDebt -= tx.amount;
      }
    });

    setStats({
      sales,
      purchases,
      profit: sales - purchases,
      activeDebt,
      activeDebtors: debtors.size,
    });
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleVoiceSuccess = () => {
    fetchData();
  };

  const today = new Date();
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  return (
    <main className="min-h-screen bg-gradient-to-b from-blue-50 to-white pb-40">
      {/* Header */}
      <header className="bg-gradient-to-br from-blue-600 to-blue-700 p-4 pb-10 rounded-b-[2rem] shadow-lg">
        <div className="flex justify-between items-start mb-4">
          <div className="flex items-center gap-2 text-white">
            <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm">
              <Store size={24} />
            </div>
            <div>
              <h1 className="text-lg font-bold">Kasir Suara</h1>
              <p className="text-blue-100 text-xs">Asisten UMKM Cerdas</p>
            </div>
          </div>
          <div className="text-right text-white">
            <p className="text-blue-100 text-xs">Hari ini</p>
            <p className="text-lg font-bold">{dayNames[today.getDay()]}, {today.getDate()} {monthNames[today.getMonth()]}</p>
          </div>
        </div>

        {/* Summary Cards - using stats object */}
        <SummaryCard stats={stats} />
      </header>

      {/* Content */}
      <div className="p-4 -mt-6 space-y-3">
        <TransactionList 
          transactions={transactions} 
          loading={loading} 
          onDelete={() => fetchData()} 
          onDeleteAll={() => fetchData()}
        />
      </div>

      {/* Mic Button */}
      <MicButton onSuccess={handleVoiceSuccess} />
    </main>
  );
}
