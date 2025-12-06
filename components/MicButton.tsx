'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, Square, Loader2, Volume2, AlertCircle, Wifi, WifiOff, Check, X, Edit2, Trash2 } from 'lucide-react';
import { clsx } from 'clsx';

// --- Config ---
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8080';
const SILENCE_TIMEOUT_MS = 1500;
const CHUNK_INTERVAL_MS = 500;
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY_MS = 1000;

interface MicButtonProps {
  onSuccess: (data: any) => void;
  onParsedText?: (text: string) => void;
  useLiveMode?: boolean;
}

interface ParsedTransaction {
  type: string;
  transactions: Array<{
    item_name: string | null;
    quantity: number | null;
    unit: string | null;
    price_per_unit: number | null;
    total_amount: number | null;
  }>;
  debt: { debtor_name: string | null; amount: number | null };
  note: string | null;
  raw_text: string;
}

// --- Helper ---
async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function MicButton({ onSuccess, onParsedText, useLiveMode = true }: MicButtonProps) {
  // --- State ---
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Confirmation modal state
  const [showConfirm, setShowConfirm] = useState(false);
  const [pendingData, setPendingData] = useState<{ text: string; parsed: ParsedTransaction } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // --- Refs ---
  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef(0);
  const isEndingRef = useRef(false);
  const startTimeRef = useRef<number>(0);

  // --- WebSocket Connection ---
  const connectWebSocket = useCallback(() => {
    if (!useLiveMode) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    console.log('[WS] Connecting to', WS_URL);
    const ws = new WebSocket(WS_URL);

    ws.onopen = () => {
      console.log('[WS] Connected');
      setIsConnected(true);
      setError(null);
      reconnectAttempts.current = 0;
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleServerMessage(data);
      } catch (err) {
        console.error('[WS] Failed to parse message:', err);
      }
    };

    ws.onerror = () => {
      console.error('[WS] Connection error');
    };

    ws.onclose = () => {
      console.log('[WS] Disconnected');
      setIsConnected(false);

      if (reconnectAttempts.current < MAX_RECONNECT_ATTEMPTS) {
        const delay = RECONNECT_DELAY_MS * Math.pow(2, reconnectAttempts.current);
        setTimeout(() => {
          reconnectAttempts.current++;
          connectWebSocket();
        }, delay);
      }
    };

    wsRef.current = ws;
  }, [useLiveMode]);

  // --- Handle Server Messages ---
  const handleServerMessage = async (data: any) => {
    switch (data.type) {
      case 'interim':
        setInterimText(data.text);
        onParsedText?.(data.text);
        break;
      case 'final':
        setInterimText('');
        setIsProcessing(false);
        setIsRecording(false);
        
        // Show confirmation modal with parsed data
        if (data.parsed) {
          setPendingData({ text: data.text, parsed: data.parsed });
          setShowConfirm(true);
          onParsedText?.(data.text);
        }
        break;
      case 'error':
        setError(data.error);
        setIsRecording(false);
        setIsProcessing(false);
        break;
    }
  };

  // --- Confirm and Save ---
  const handleConfirm = async () => {
    if (!pendingData) return;
    
    setIsSaving(true);
    try {
      const res = await fetch('/api/save-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingData.parsed),
      });

      if (!res.ok) throw new Error('Save failed');

      const result = await res.json();
      onSuccess({ 
        status: 'success', 
        text: pendingData.text, 
        parsed_text: pendingData.text,
        data: result.transaction 
      });
      
      setShowConfirm(false);
      setPendingData(null);
    } catch (err) {
      console.error('[Save] Error:', err);
      setError('Gagal menyimpan transaksi');
    } finally {
      setIsSaving(false);
    }
  };

  // --- Cancel ---
  const handleCancel = () => {
    setShowConfirm(false);
    setPendingData(null);
  };

  // --- Silence Detection ---
  const resetSilenceTimer = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
    }

    silenceTimerRef.current = setTimeout(() => {
      console.log('[Silence] Detected, ending phrase');
      endRecording();
    }, SILENCE_TIMEOUT_MS);
  };

  // --- Start Recording ---
  const startRecording = async () => {
    setError(null);
    setInterimText('');
    isEndingRef.current = false;
    startTimeRef.current = Date.now();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, sampleRate: 16000 },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;

      if (useLiveMode) {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          connectWebSocket();
          await new Promise((resolve) => setTimeout(resolve, 500));
        }

        sendControl('start');

        mediaRecorder.ondataavailable = (event) => {
          if (event.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(event.data);
            resetSilenceTimer();
          }
        };

        mediaRecorder.start(CHUNK_INTERVAL_MS);
        resetSilenceTimer();
      } else {
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        mediaRecorder.onstop = async () => {
          const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
          await processAudioUpload(blob);
          stream.getTracks().forEach((track) => track.stop());
        };
        mediaRecorder.start();
      }

      setIsRecording(true);
    } catch (err: any) {
      console.error('[Recording] Error:', err);
      setError(err.name === 'NotAllowedError' ? 'Izin mikrofon ditolak' : 'Gagal memulai rekaman');
    }
  };

  // --- Stop Recording ---
  const stopRecording = () => {
    if (useLiveMode) {
      endRecording();
    } else {
      if (mediaRecorderRef.current && isRecording) {
        mediaRecorderRef.current.stop();
        setIsRecording(false);
        setIsProcessing(true);
      }
    }
  };

  // --- End Recording (Live Mode) ---
  const endRecording = () => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;

    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    // Check duration - if less than 1s, cancel instead of processing
    const duration = Date.now() - startTimeRef.current;
    if (duration < 1000) {
      console.log('[Recording] Too short (< 1s), cancelling');
      sendControl('stop');
      setIsRecording(false);
      return;
    }

    sendControl('end_phrase');
    setIsProcessing(true);
    setIsRecording(false);
  };

  // --- Send Control Message ---
  const sendControl = (action: 'start' | 'stop' | 'end_phrase') => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'control', action }));
    }
  };

  // --- Upload Mode: Process Audio ---
  const processAudioUpload = async (blob: Blob) => {
    const formData = new FormData();
    formData.append('file', blob, 'recording.webm');

    try {
      const res = await fetch('/api/voice', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');
      onParsedText?.(data.parsed_text || data.text || '');
      onSuccess(data);
    } catch (error) {
      console.error('Error processing audio:', error);
      setError((error as Error).message || 'Gagal memproses suara');
    } finally {
      setIsProcessing(false);
    }
  };

  // --- Connect on Mount ---
  useEffect(() => {
    if (useLiveMode) connectWebSocket();
    return () => {
      wsRef.current?.close();
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    };
  }, [connectWebSocket, useLiveMode]);

  // --- Format Type ---
  const formatType = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'sale': return { label: 'Penjualan', color: 'text-green-600 bg-green-100' };
      case 'purchase': return { label: 'Pembelian', color: 'text-red-600 bg-red-100' };
      case 'debt_add': return { label: 'Utang Baru', color: 'text-yellow-600 bg-yellow-100' };
      case 'debt_payment': return { label: 'Bayar Utang', color: 'text-blue-600 bg-blue-100' };
      default: return { label: type, color: 'text-gray-600 bg-gray-100' };
    }
  };

  // --- UI ---
  const handleAbort = (e: React.MouseEvent) => {
    e.stopPropagation();
    console.log('[Aborting] User cancelled');
    
    // Stop recording if active
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
    }
    
    // Stop stream
    if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
    }
    
    // Send abort to server
    if (useLiveMode && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'control', action: 'stop' }));
    }
    
    // Reset state immediately
    setIsRecording(false);
    setIsProcessing(false);
    setInterimText('');
    // Don't set error here, just silent cancel
    setError(null);
    isEndingRef.current = false;
    // Prevent the too-short check from triggering essentially manually
    startTimeRef.current = 0; 
  };

  return (
    <>
      {/* Confirmation Modal - ... existing code ... */}
      {showConfirm && pendingData && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-white rounded-t-3xl shadow-2xl animate-slide-up">
            <div className="p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">Konfirmasi Transaksi</h3>
              
              {/* Raw Text */}
              <div className="bg-gray-50 rounded-xl p-3 mb-4">
                <p className="text-xs text-gray-500 mb-1">Teks yang diucapkan:</p>
                <p className="text-sm text-gray-800 italic">"{pendingData.text}"</p>
              </div>
              
              {/* Parsed Data */}
              <div className="space-y-3">
                {/* Type */}
                <div className="flex items-center justify-between">
                  <span className="text-sm text-gray-600">Jenis:</span>
                  <span className={clsx('px-3 py-1 rounded-full text-sm font-medium', formatType(pendingData.parsed.type).color)}>
                    {formatType(pendingData.parsed.type).label}
                  </span>
                </div>
                
                {/* Items */}
                {pendingData.parsed.transactions?.length > 0 && (
                  <div className="bg-gray-50 rounded-xl p-3">
                    <p className="text-xs text-gray-500 mb-2">Item:</p>
                    {pendingData.parsed.transactions.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-sm">
                        <span>{item.item_name || 'Barang'} x{item.quantity || 1} {item.unit || ''}</span>
                        <span className="font-medium">Rp {(item.total_amount || 0).toLocaleString('id-ID')}</span>
                      </div>
                    ))}
                  </div>
                )}
                
                {/* Debt Info */}
                {pendingData.parsed.debt?.debtor_name && (
                  <div className="bg-yellow-50 rounded-xl p-3">
                    <p className="text-xs text-yellow-600 mb-1">Info Utang:</p>
                    <div className="flex justify-between text-sm">
                      <span>{pendingData.parsed.debt.debtor_name}</span>
                      <span className="font-medium">Rp {(pendingData.parsed.debt.amount || 0).toLocaleString('id-ID')}</span>
                    </div>
                  </div>
                )}
                
                {/* Total */}
                <div className="border-t pt-3 flex justify-between items-center">
                  <span className="text-gray-600">Total:</span>
                  <span className="text-xl font-bold text-gray-900">
                    Rp {(() => {
                      const type = pendingData.parsed.type?.toLowerCase();
                      // For debt transactions, only use debt amount
                      if (type === 'debt_add' || type === 'debt_payment') {
                        return (pendingData.parsed.debt?.amount || 0).toLocaleString('id-ID');
                      }
                      // For sale/purchase, use transactions total
                      return (pendingData.parsed.transactions?.reduce((sum, t) => sum + (t.total_amount || 0), 0) || 0).toLocaleString('id-ID');
                    })()}
                  </span>
                </div>
              </div>
              
              {/* Actions */}
              <div className="flex gap-3 mt-6">
                <button
                  onClick={handleCancel}
                  disabled={isSaving}
                  className="flex-1 py-3 px-4 rounded-xl border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors disabled:opacity-50"
                >
                  <X className="inline-block w-4 h-4 mr-1" />
                  Batal
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={isSaving}
                  className="flex-1 py-3 px-4 rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center"
                >
                  {isSaving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-1" />
                      Simpan
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main UI */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center">
        {/* Connection Status */}
        {useLiveMode && (
          <div className={clsx(
            "flex items-center gap-1 text-[10px] mb-2 px-2 py-0.5 rounded-full",
            isConnected ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
          )}>
            {isConnected ? <Wifi size={10} /> : <WifiOff size={10} />}
            {isConnected ? 'Live' : 'Offline'}
          </div>
        )}

        {/* Error Toast */}
        {error && (
          <div className="bg-red-500 text-white text-xs px-3 py-1.5 rounded-lg mb-2 flex items-center gap-1 max-w-xs">
            <AlertCircle size={12} />
            {error}
          </div>
        )}

        {/* Interim Text Bubble */}
        {interimText && (
          <div className="bg-white border border-blue-200 rounded-xl px-4 py-2 mb-3 shadow-lg max-w-xs">
            <p className="text-xs text-blue-500 font-medium">Mendengarkan...</p>
            <p className="text-sm text-gray-800 italic">{interimText}</p>
          </div>
        )}

        {/* Recording indicator */}
        {isRecording && !interimText && (
          <div className="bg-white/90 border border-red-200 rounded-xl px-4 py-2 mb-3 shadow-lg flex items-center gap-2">
            <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
            <p className="text-sm text-red-600 font-medium">Merekam...</p>
          </div>
        )}

        {/* Mic Button & Trash Button Container */}
        <div className="relative flex items-center justify-center">
            {/* Trash Button - Only visible when recording/processing */}
            {(isRecording || isProcessing) && !showConfirm && (
                <button
                    onClick={handleAbort}
                    className="absolute right-[-4rem] p-3 bg-white text-gray-400 rounded-full shadow-lg border border-gray-100 hover:bg-red-50 hover:text-red-500 hover:border-red-100 transition-all animate-scale-up z-10"
                    title="Batalkan (Buang)"
                >
                    <Trash2 size={24} />
                </button>
            )}

            <button
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isProcessing || showConfirm}
            className={clsx(
                "w-20 h-20 rounded-full flex items-center justify-center shadow-2xl transition-all transform hover:scale-105 active:scale-95 z-20",
                isRecording ? "bg-red-500 animate-pulse" : "bg-blue-600 hover:bg-blue-700",
                (isProcessing || showConfirm) && !isRecording && "bg-yellow-500 cursor-not-allowed" // Only disable if processing and NOT recording (to allow stopping)
            )}
            >
            {isProcessing ? (
                <Loader2 className="w-10 h-10 text-white animate-spin" />
            ) : isRecording ? (
                <Square className="w-8 h-8 text-white fill-current" />
            ) : (
                <Mic className="w-10 h-10 text-white" />
            )}
            </button>
        </div>

        <p className="text-center text-xs text-gray-500 mt-2">
          {isProcessing ? 'Memproses...' : isRecording ? 'Tekan untuk berhenti' : 'Tekan untuk bicara'}
        </p>
      </div>

      <style jsx>{`
        @keyframes slide-up {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        .animate-slide-up {
          animation: slide-up 0.3s ease-out;
        }
      `}</style>
    </>
  );
}
