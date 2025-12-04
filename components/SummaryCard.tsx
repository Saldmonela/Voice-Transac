import { TrendingUp, TrendingDown, Wallet, Users } from 'lucide-react';

interface SummaryStats {
  sales: number;
  purchases: number;
  profit: number;
  activeDebt?: number;
  activeDebtors?: number;
}

export function SummaryCard({ stats }: { stats: SummaryStats }) {
  return (
    <div className="grid grid-cols-2 gap-3 mb-6">
      <div className="bg-green-50 p-3 rounded-xl border border-green-100">
        <div className="flex items-center gap-1 text-green-600 mb-1">
          <TrendingUp size={16} />
          <span className="text-xs font-medium">Penjualan hari ini</span>
        </div>
        <p className="font-bold text-gray-900 text-sm sm:text-base">
          Rp {stats.sales.toLocaleString('id-ID')}
        </p>
      </div>
      
      <div className="bg-red-50 p-3 rounded-xl border border-red-100">
        <div className="flex items-center gap-1 text-red-600 mb-1">
          <TrendingDown size={16} />
          <span className="text-xs font-medium">Pembelian hari ini</span>
        </div>
        <p className="font-bold text-gray-900 text-sm sm:text-base">
          Rp {stats.purchases.toLocaleString('id-ID')}
        </p>
      </div>

      <div className="bg-blue-50 p-3 rounded-xl border border-blue-100">
        <div className="flex items-center gap-1 text-blue-600 mb-1">
          <Wallet size={16} />
          <span className="text-xs font-medium">Estimasi keuntungan</span>
        </div>
        <p className="font-bold text-gray-900 text-sm sm:text-base">
          Rp {stats.profit.toLocaleString('id-ID')}
        </p>
      </div>

      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
        <div className="flex items-center gap-1 text-slate-600 mb-1">
          <Users size={16} />
          <span className="text-xs font-medium">Utang aktif</span>
        </div>
        <p className="font-bold text-gray-900 text-sm sm:text-base">
          Rp {(stats.activeDebt || 0).toLocaleString('id-ID')}
        </p>
        <p className="text-[11px] text-slate-500 mt-0.5">
          {(stats.activeDebtors || 0)} pelanggan
        </p>
      </div>
    </div>
  );
}
