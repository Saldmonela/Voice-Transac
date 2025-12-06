'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, MicOff, Loader2, AlertCircle, CheckCircle2, Volume2 } from 'lucide-react';

// --- Types ---
type RecordingState = 'idle' | 'recording' | 'processing' | 'error';

interface ParsedTransaction {
  type: string;
  transactions: any[];
  debt: { debtor_name: string | null; amount: number | null };
  note: string | null;
  raw_text: string;
}

interface TranscriptEntry {
  id: string;
  text: string;
  parsed?: ParsedTransaction;
  timestamp: Date;
}

// --- Config ---
const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8080';
const SILENCE_TIMEOUT_MS = 700;
const CHUNK_INTERVAL_MS = 250;
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY_MS = 1000;

// --- Helpers ---
async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      // Extract base64 part after "data:audio/webm;base64,"
      const base64 = dataUrl.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function MicLiveTranscribe() {
  // --- State ---
  const [state, setState] = useState<RecordingState>('idle');
  const [interimText, setInterimText] = useState('');
  const [history, setHistory] = useState<TranscriptEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  // --- Refs ---
  const wsRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef(0);

  // --- WebSocket Connection ---
  const connectWebSocket = useCallback(() => {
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

    ws.onerror = (err) => {
      console.error('[WS] Error:', err);
      setError('WebSocket connection error');
    };

    ws.onclose = () => {
      console.log('[WS] Disconnected');
      setIsConnected(false);
      
      // Auto-reconnect with exponential backoff
      if (reconnectAttempts.current < MAX_RECONNECT_ATTEMPTS) {
        const delay = RECONNECT_DELAY_MS * Math.pow(2, reconnectAttempts.current);
        console.log(`[WS] Reconnecting in ${delay}ms...`);
        setTimeout(() => {
          reconnectAttempts.current++;
          connectWebSocket();
        }, delay);
      } else {
        setError('Connection lost. Please refresh the page.');
        setState('error');
      }
    };

    wsRef.current = ws;
  }, []);

  // --- Handle Server Messages ---
  const handleServerMessage = (data: any) => {
    switch (data.type) {
      case 'interim':
        setInterimText(data.text);
        break;
      case 'final':
        console.log('[STT final]', data.text);
        handleFinalTranscript(data.text);
        break;
      case 'error':
        setError(data.error);
        setState('error');
        break;
    }
  };

  // --- Handle Final Transcript ---
  const handleFinalTranscript = async (text: string) => {
    setInterimText('');
    setState('processing');

    try {
      // Call parse endpoint
      const res = await fetch('/api/parse-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw_text: text }),
      });

      if (!res.ok) throw new Error('Parse failed');

      const parsed: ParsedTransaction = await res.json();
      
      const entry: TranscriptEntry = {
        id: crypto.randomUUID(),
        text,
        parsed,
        timestamp: new Date(),
      };

      setHistory((prev) => [entry, ...prev]);
      setState('idle');
    } catch (err) {
      console.error('[Parse] Error:', err);
      setError('Failed to parse transcript');
      setState('error');
    }
  };

  // --- Start Recording ---
  const startRecording = async () => {
    try {
      setError(null);

      // Ensure WebSocket is connected
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        connectWebSocket();
        // Wait a bit for connection
        await new Promise((resolve) => setTimeout(resolve, 500));
      }

      // Get microphone access
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000,
        } 
      });
      streamRef.current = stream;

      // Create MediaRecorder
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') 
        ? 'audio/webm;codecs=opus' 
        : 'audio/webm';
      
      const mediaRecorder = new MediaRecorder(stream, { 
        mimeType,
        audioBitsPerSecond: 16000,
      });
      mediaRecorderRef.current = mediaRecorder;

      // Send start control message
      sendControl('start');
      setState('recording');

      // Handle audio chunks
      mediaRecorder.ondataavailable = async (event) => {
        if (event.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          const base64 = await blobToBase64(event.data);
          wsRef.current.send(JSON.stringify({ type: 'chunk', data: base64 }));
          
          // Reset silence timer
          resetSilenceTimer();
        }
      };

      mediaRecorder.onerror = (err) => {
        console.error('[MediaRecorder] Error:', err);
        setError('Microphone recording error');
        stopRecording();
      };

      // Start recording with interval (chunking)
      mediaRecorder.start(CHUNK_INTERVAL_MS);
      
      // Start silence detection timer
      resetSilenceTimer();

    } catch (err: any) {
      console.error('[Recording] Error:', err);
      if (err.name === 'NotAllowedError') {
        setError('Microphone access denied. Please enable microphone permissions.');
      } else {
        setError('Failed to start recording');
      }
      setState('error');
    }
  };

  // --- Stop Recording ---
  const stopRecording = () => {
    // Clear silence timer
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    // Stop MediaRecorder
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    // Stop all tracks
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    // Send stop control message
    sendControl('stop');
    setState('idle');
    setInterimText('');
  };

  // --- Silence Detection ---
  const resetSilenceTimer = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
    }

    silenceTimerRef.current = setTimeout(() => {
      console.log('[Silence] Detected, ending phrase');
      
      // Stop recording and send end_phrase
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      sendControl('end_phrase');
      setState('processing');
    }, SILENCE_TIMEOUT_MS);
  };

  // --- Send Control Message ---
  const sendControl = (action: 'start' | 'stop' | 'end_phrase') => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'control', action }));
    }
  };

  // --- Toggle Recording ---
  const toggleRecording = () => {
    if (state === 'recording') {
      stopRecording();
    } else if (state === 'idle' || state === 'error') {
      startRecording();
    }
  };

  // --- Connect on Mount ---
  useEffect(() => {
    connectWebSocket();
    return () => {
      wsRef.current?.close();
      stopRecording();
    };
  }, [connectWebSocket]);

  // --- UI ---
  const getButtonColor = () => {
    switch (state) {
      case 'recording': return 'bg-red-500 hover:bg-red-600 animate-pulse';
      case 'processing': return 'bg-yellow-500 cursor-not-allowed';
      case 'error': return 'bg-gray-400 hover:bg-gray-500';
      default: return 'bg-blue-600 hover:bg-blue-700';
    }
  };

  const getButtonIcon = () => {
    switch (state) {
      case 'recording': return <Volume2 className="w-8 h-8 text-white animate-pulse" />;
      case 'processing': return <Loader2 className="w-8 h-8 text-white animate-spin" />;
      case 'error': return <AlertCircle className="w-8 h-8 text-white" />;
      default: return <Mic className="w-8 h-8 text-white" />;
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Connection Status */}
      <div className={`text-xs px-3 py-1 rounded-full self-center mb-2 ${isConnected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
        {isConnected ? 'Connected' : 'Disconnected'}
      </div>

      {/* Error Toast */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg mb-4 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4" />
          {error}
        </div>
      )}

      {/* Interim Transcript */}
      {interimText && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4">
          <p className="text-sm text-blue-600 mb-1 font-medium">Mendengarkan...</p>
          <p className="text-lg text-gray-800 italic">{interimText}</p>
        </div>
      )}

      {/* History */}
      <div className="flex-1 overflow-y-auto space-y-3 pb-24">
        <h3 className="text-sm font-medium text-gray-500 uppercase tracking-wider">Riwayat Transkrip</h3>
        {history.length === 0 ? (
          <p className="text-gray-400 text-center py-8">Belum ada transkrip. Tekan tombol mikrofon untuk mulai.</p>
        ) : (
          history.map((entry) => (
            <div key={entry.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
              <div className="flex items-start justify-between">
                <p className="text-gray-900 font-medium">"{entry.text}"</p>
                <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
              </div>
              {entry.parsed && (
                <div className="mt-2 text-xs text-gray-500">
                  <span className={`inline-block px-2 py-0.5 rounded-full mr-2 ${
                    entry.parsed.type === 'sale' ? 'bg-green-100 text-green-700' : 
                    entry.parsed.type === 'purchase' ? 'bg-red-100 text-red-700' : 
                    'bg-yellow-100 text-yellow-700'
                  }`}>
                    {entry.parsed.type}
                  </span>
                  {entry.parsed.transactions.length > 0 && (
                    <span>{entry.parsed.transactions[0]?.item_name}</span>
                  )}
                </div>
              )}
              <p className="text-xs text-gray-400 mt-1">
                {entry.timestamp.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          ))
        )}
      </div>

      {/* Floating Mic Button */}
      <div className="fixed bottom-8 left-1/2 transform -translate-x-1/2">
        <button
          onClick={toggleRecording}
          disabled={state === 'processing'}
          className={`w-20 h-20 rounded-full shadow-2xl flex items-center justify-center transition-all duration-200 ${getButtonColor()}`}
          aria-label={state === 'recording' ? 'Stop recording' : 'Start recording'}
        >
          {getButtonIcon()}
        </button>
        <p className="text-center text-xs text-gray-500 mt-2">
          {state === 'recording' ? 'Tekan untuk berhenti' : 
           state === 'processing' ? 'Memproses...' : 
           'Tekan untuk bicara'}
        </p>
      </div>
    </div>
  );
}
