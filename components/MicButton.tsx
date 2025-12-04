'use client';

import { useState, useRef } from 'react';
import { Mic, Square, Loader2 } from 'lucide-react';
import { clsx } from 'clsx';

interface MicButtonProps {
  onSuccess: (data: any) => void;
  onParsedText?: (text: string) => void;
}

export function MicButton({ onSuccess, onParsedText }: MicButtonProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      chunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorderRef.current.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' }); // or audio/mp4
        await processAudio(blob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Error accessing microphone:', err);
      alert('Gagal mengakses mikrofon. Pastikan izin diberikan.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setIsProcessing(true);
    }
  };

  const processAudio = async (blob: Blob) => {
    const formData = new FormData();
    // Append file with a filename, e.g., "recording.webm"
    formData.append('file', blob, 'recording.webm');

    try {
      const res = await fetch('/api/voice', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        onParsedText?.(data.parsed_text || '');
        throw new Error(data.error || 'Something went wrong');
      }

      onParsedText?.(data.parsed_text || '');
      onSuccess(data);
    } catch (error) {
      console.error('Error processing audio:', error);
      alert((error as Error).message || 'Gagal memproses suara. Coba lagi.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50">
      <button
        onClick={isRecording ? stopRecording : startRecording}
        disabled={isProcessing}
        className={clsx(
          "w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-all transform hover:scale-105 active:scale-95",
          isRecording ? "bg-red-500 animate-pulse" : "bg-blue-600",
          isProcessing ? "bg-gray-400 cursor-not-allowed" : ""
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
      {isRecording && (
        <p className="text-center mt-2 text-sm font-medium text-red-600 bg-white/80 px-2 py-1 rounded-md shadow-sm">
          Sedang merekam...
        </p>
      )}
    </div>
  );
}
