'use client';

import { ArrowUpRight, ArrowDownLeft, Clock, Wallet, Trash2, AlertTriangle, Info, X } from 'lucide-react';
import { useState } from 'react';

interface Transaction {
  id: string;
  type: string;
  amount: number;
  createdAt: string;
  rawText: string;
  items: any[];
}

interface TransactionListProps {
  transactions: Transaction[];
  loading: boolean;
  onDelete?: (id: string) => void;
  onDeleteAll?: () => void;
}

export function TransactionList({ transactions, loading, onDelete, onDeleteAll }: TransactionListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  
  // Single delete confirmation
  const [showDeleteOneModal, setShowDeleteOneModal] = useState(false);
  const [pendingDeleteTx, setPendingDeleteTx] = useState<Transaction | null>(null);
  
  // Info modal
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [infoTx, setInfoTx] = useState<Transaction | null>(null);

  if (loading) return <div className="p-4 text-center text-gray-500">Memuat transaksi...</div>;

  if (transactions.length === 0) {
    return (
      <div className="p-8 text-center text-gray-400 bg-gray-50 rounded-xl border border-dashed border-gray-200">
        <p>Belum ada transaksi hari ini.</p>
        <p className="text-sm">Tekan tombol mikrofon untuk mulai.</p>
      </div>
    );
  }

  // Helper to determine if transaction is income or expense
  const isIncome = (type: string) => type === 'SALE' || type === 'DEBT_PAYMENT';
  const isDebt = (type: string) => type === 'DEBT_ADD' || type === 'DEBT_PAYMENT';

  // Get icon and colors based on type
  const getTypeStyles = (type: string) => {
    switch (type) {
      case 'SALE':
        return { bg: 'bg-green-100', text: 'text-green-600', icon: <ArrowUpRight size={20} /> };
      case 'PURCHASE':
        return { bg: 'bg-red-100', text: 'text-red-600', icon: <ArrowDownLeft size={20} /> };
      case 'DEBT_PAYMENT':
        return { bg: 'bg-blue-100', text: 'text-blue-600', icon: <Wallet size={20} /> };
      case 'DEBT_ADD':
        return { bg: 'bg-yellow-100', text: 'text-yellow-600', icon: <Clock size={20} /> };
      default:
        return { bg: 'bg-gray-100', text: 'text-gray-600', icon: <Clock size={20} /> };
    }
  };

  // Format type for display
  const formatType = (type: string) => {
    switch (type) {
      case 'SALE': return 'Penjualan';
      case 'PURCHASE': return 'Pembelian';
      case 'DEBT_ADD': return 'Utang Baru';
      case 'DEBT_PAYMENT': return 'Bayar Utang';
      default: return type.replace('_', ' ').toLowerCase();
    }
  };

  // Generate short summary from items or raw text
  const getShortSummary = (tx: Transaction) => {
    // If has items, use item names
    if (tx.items && tx.items.length > 0) {
      const itemNames = tx.items.map(i => `${i.name} x${i.quantity}`).join(', ');
      return itemNames.length > 30 ? itemNames.slice(0, 30) + '...' : itemNames;
    }
    // Otherwise truncate raw text
    if (tx.rawText && tx.rawText.length > 25) {
      return tx.rawText.slice(0, 25) + '...';
    }
    return tx.rawText || '-';
  };

  // Open delete one modal
  const openDeleteOneModal = (tx: Transaction) => {
    setPendingDeleteTx(tx);
    setShowDeleteOneModal(true);
  };

  // Open info modal
  const openInfoModal = (tx: Transaction) => {
    setInfoTx(tx);
    setShowInfoModal(true);
  };

  // Confirm delete one
  const handleDeleteOne = async () => {
    if (!pendingDeleteTx) return;
    
    setDeletingId(pendingDeleteTx.id);
    try {
      const res = await fetch(`/api/transactions/${pendingDeleteTx.id}`, { method: 'DELETE' });
      if (res.ok && onDelete) {
        onDelete(pendingDeleteTx.id);
      } else {
        alert('Gagal menghapus transaksi');
      }
    } catch (err) {
      console.error('Delete error:', err);
      alert('Gagal menghapus transaksi');
    } finally {
      setDeletingId(null);
      setShowDeleteOneModal(false);
      setPendingDeleteTx(null);
    }
  };

  const handleDeleteAll = async () => {
    setDeletingAll(true);
    try {
      const res = await fetch('/api/transactions/delete-today', { method: 'DELETE' });
      const data = await res.json();
      
      if (res.ok) {
        setShowDeleteAllModal(false);
        if (onDeleteAll) onDeleteAll();
      } else {
        alert('Gagal menghapus transaksi');
      }
    } catch (err) {
      console.error('Delete all error:', err);
      alert('Gagal menghapus transaksi');
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <>
      {/* Info Modal */}
      {showInfoModal && infoTx && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-5 animate-scale-up max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">Detail Transaksi</h3>
              <button 
                onClick={() => setShowInfoModal(false)}
                className="p-1.5 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X size={20} className="text-gray-500" />
              </button>
            </div>
            
            {/* Type Badge */}
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-600">Jenis</span>
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${getTypeStyles(infoTx.type).bg} ${getTypeStyles(infoTx.type).text}`}>
                {formatType(infoTx.type)}
              </span>
            </div>
            
            {/* Amount */}
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-gray-600">Jumlah</span>
              <span className={`text-lg font-bold ${isIncome(infoTx.type) ? 'text-green-600' : 'text-red-600'}`}>
                {isIncome(infoTx.type) ? '+' : '-'} Rp {infoTx.amount.toLocaleString('id-ID')}
              </span>
            </div>
            
            {/* Time */}
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm text-gray-600">Waktu</span>
              <span className="text-sm text-gray-800">
                {new Date(infoTx.createdAt).toLocaleString('id-ID', { 
                  hour: '2-digit', 
                  minute: '2-digit',
                  day: 'numeric',
                  month: 'short'
                })}
              </span>
            </div>
            
            {/* Items */}
            {infoTx.items && infoTx.items.length > 0 && (
              <div className="mb-4">
                <p className="text-sm text-gray-600 mb-2">Item:</p>
                <div className="bg-gray-50 rounded-xl p-3 space-y-2">
                  {infoTx.items.map((item, idx) => (
                    <div key={idx} className="flex justify-between text-sm">
                      <span className="text-gray-800">{item.name} x{item.quantity} {item.unit || ''}</span>
                      <span className="font-medium text-gray-900">Rp {(item.totalPrice || 0).toLocaleString('id-ID')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Full Raw Text */}
            <div>
              <p className="text-sm text-gray-600 mb-2">Teks Lengkap:</p>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                <p className="text-sm text-gray-800 italic whitespace-pre-wrap">"{infoTx.rawText}"</p>
              </div>
            </div>
            
            {/* Close Button */}
            <button
              onClick={() => setShowInfoModal(false)}
              className="w-full mt-4 py-2.5 px-4 rounded-xl bg-gray-100 text-gray-700 font-medium hover:bg-gray-200 transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Delete One Confirmation Modal */}
      {showDeleteOneModal && pendingDeleteTx && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 animate-scale-up">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-100 rounded-full">
                <Trash2 className="w-6 h-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Hapus Transaksi?</h3>
                <p className="text-sm text-gray-500">Tindakan ini tidak bisa dibatalkan</p>
              </div>
            </div>
            
            {/* Transaction Info */}
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-gray-900">{formatType(pendingDeleteTx.type)}</span>
                <span className={`text-sm font-bold ${isIncome(pendingDeleteTx.type) ? 'text-green-600' : 'text-red-600'}`}>
                  {isIncome(pendingDeleteTx.type) ? '+' : '-'} Rp {pendingDeleteTx.amount.toLocaleString('id-ID')}
                </span>
              </div>
              <p className="text-xs text-gray-500 line-clamp-2">"{pendingDeleteTx.rawText}"</p>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowDeleteOneModal(false);
                  setPendingDeleteTx(null);
                }}
                disabled={deletingId !== null}
                className="flex-1 py-2.5 px-4 rounded-xl border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                onClick={handleDeleteOne}
                disabled={deletingId !== null}
                className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 text-white font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deletingId ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                ) : (
                  <>
                    <Trash2 size={16} />
                    Hapus
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Confirmation Modal */}
      {showDeleteAllModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 animate-scale-up">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-100 rounded-full">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Hapus Semua?</h3>
                <p className="text-sm text-gray-500">Tindakan ini tidak bisa dibatalkan</p>
              </div>
            </div>
            
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
              <p className="text-sm text-red-700">
                <strong>{transactions.length} transaksi</strong> hari ini akan dihapus secara permanen.
              </p>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteAllModal(false)}
                disabled={deletingAll}
                className="flex-1 py-2.5 px-4 rounded-xl border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                onClick={handleDeleteAll}
                disabled={deletingAll}
                className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 text-white font-medium hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deletingAll ? (
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                ) : (
                  <>
                    <Trash2 size={16} />
                    Hapus Semua
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-3 pb-32">
        {/* Header with Delete All Button */}
        <div className="flex items-center justify-between px-1">
          <h2 className="text-lg font-bold text-gray-800">Riwayat Transaksi</h2>
          <button
            onClick={() => setShowDeleteAllModal(true)}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
          >
            <Trash2 size={14} />
            Hapus Semua
          </button>
        </div>
        
        {transactions.map((t) => {
          const styles = getTypeStyles(t.type);
          const income = isIncome(t.type);
          
          return (
            <div key={t.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex items-start justify-between group">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <div className={`p-2 rounded-full flex-shrink-0 ${styles.bg} ${styles.text}`}>
                  {styles.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900">{formatType(t.type)}</p>
                  {/* Short summary */}
                  <p className="text-xs text-gray-500 truncate">{getShortSummary(t)}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <p className="text-xs text-gray-400">
                      {new Date(t.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {/* Info Button */}
                    <button
                      onClick={() => openInfoModal(t)}
                      className="text-blue-500 hover:text-blue-600 hover:bg-blue-50 p-0.5 rounded transition-colors"
                      title="Lihat detail"
                    >
                      <Info size={14} />
                    </button>
                  </div>
                </div>
              </div>
              <div className="text-right flex items-start gap-2 flex-shrink-0">
                <div>
                  <p className={`font-bold ${income ? 'text-green-600' : 'text-red-600'}`}>
                    {income ? '+' : '-'} Rp {t.amount.toLocaleString('id-ID')}
                  </p>
                  <p className="text-xs text-gray-500">
                    {isDebt(t.type) ? 'utang' : `${t.items.length} item`}
                  </p>
                </div>
                {/* Delete Button */}
                <button
                  onClick={() => openDeleteOneModal(t)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                  title="Hapus transaksi"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <style jsx>{`
        @keyframes scale-up {
          from { transform: scale(0.9); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        .animate-scale-up {
          animation: scale-up 0.2s ease-out;
        }
      `}</style>
    </>
  );
}
