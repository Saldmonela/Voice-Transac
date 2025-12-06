/**
 * WebSocket Server for Realtime STT Streaming with Transcoding
 * 
 * Supports:
 * - OpenAI Realtime API (Beta) (WebM -> FFmpeg -> PCM16 -> OpenAI)
 * - Whisper (Batch) as legacy/fallback
 */

import WebSocket, { WebSocketServer, RawData } from 'ws';
import { PrismaClient } from '@prisma/client';
import OpenAI from 'openai';
import dotenv from 'dotenv';
import { Buffer } from 'buffer';
import ffmpeg from 'fluent-ffmpeg';
import { PassThrough } from 'stream';

dotenv.config();

// --- Configuration ---
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const USE_REALTIME_API = true;
const PORT = 8080;
const REALTIME_MODEL = 'gpt-4o-realtime-preview-2024-10-01';
const TRANSCRIBE_MODEL = 'whisper-1'; // use Whisper for stricter, non-hallucinatory transcription
const AUTO_COMMIT_MS = 900; // flush slightly slower to give Whisper more context
const LOG_VERBOSE = false;
const LOG_BYTES_STEP = 150000; // log every ~150KB to keep console clean
const TRANSCRIBE_PROMPT = ''; // no prompt to avoid inserting instructions into transcript
const MIN_COMMIT_PCM_BYTES = 6400; // ~0.133s of 24kHz pcm16; avoid empty commits
const SILENCE_RMS_THRESHOLD = 0.008; // skip frames quieter than ~-42dB to reduce hallucinations

// --- Initialize ---
const prisma = new PrismaClient();
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

const wss = new WebSocketServer({ port: PORT });
console.log('=== STT Server Configuration ===');
console.log(`Mode: ${USE_REALTIME_API ? 'REALTIME (GPT-4o Streaming)' : 'WHISPER_BATCH'}`);
console.log(`Transcoding: ENABLED (WebM -> PCM16 24kHz)`);
console.log('================================');
console.log(`🎤 WebSocket STT Server running on ws://localhost:${PORT}`);

// --- Types ---
interface ClientState {
  isRecording: boolean;
  audioChunks: Buffer[]; // Keep for legacy fallback
  chunksReceived: number;
  totalBytes: number;
  // Transcript buffers
  committedTranscript: string; // finalized segments
  activeTranscript: string; // current response delta text
  lastTranscriptAt?: number;
  pcmSinceCommit: number;
  lastCompletedSegment?: string;
  lastAudioAt?: number;
  
  // Realtime Streaming
  openaiWs?: WebSocket;
  audioInputStream?: PassThrough;
  ffmpegCommand?: ffmpeg.FfmpegCommand;
  hasUncommittedAudio?: boolean;
  commitTimer?: NodeJS.Timeout;
  inFlightResponse?: boolean;
  pendingFlush?: boolean;
  pendingFinal?: WebSocket;
  finalDelivered?: boolean;
}

const clients = new Map<WebSocket, ClientState>();
const mergedTranscript = (state: ClientState) => {
  const combined = `${state.committedTranscript} ${state.activeTranscript}`.trim();
  return combined.replace(/\s+/g, ' ');
};

wss.on('connection', (ws: WebSocket) => {
  console.log('[WS] Client connected');
  
  const state: ClientState = {
    isRecording: false,
    audioChunks: [],
    chunksReceived: 0,
    totalBytes: 0,
    committedTranscript: '',
    activeTranscript: '',
    pcmSinceCommit: 0,
    hasUncommittedAudio: false,
    inFlightResponse: false,
    pendingFlush: false,
    finalDelivered: false
  };
  
  clients.set(ws, state);

  ws.on('message', async (message: RawData) => {
    try {
      const msgBuffer = Array.isArray(message)
        ? Buffer.concat(message)
        : Buffer.from(message as any);

      const msgStr = msgBuffer.toString('utf8').trim();

      // JSON message (control or base64 chunk)
      if (msgStr.startsWith('{')) {
        try {
          const data = JSON.parse(msgStr);

          // Audio chunk sent as JSON {type:"chunk", data:"<base64>"}
          if (data.type === 'chunk' && typeof data.data === 'string') {
            const audioBuf = Buffer.from(data.data, 'base64');
            handleAudioChunk(ws, state, audioBuf);
            return;
          }

          // Control messages
          if (data.type) {
            console.log('[WS] Control Message:', data.type, data.action || '');
            await handleControlMessage(ws, state, data);
            return;
          }
        } catch (e) {
          // Not JSON, fall through and treat as binary audio
        }
      }

      // Binary audio fallback
      handleAudioChunk(ws, state, msgBuffer);
    } catch (err) {
      console.error('[WS] Error handling message:', err);
    }
  });

  ws.on('close', () => {
    console.log('[WS] Client disconnected');
    stopRecording(ws, state); // Cleanup
    clients.delete(ws);
  });
});

// --- Control Logic ---

async function handleControlMessage(ws: WebSocket, state: ClientState, data: any) {
  switch (data.type) {
    case 'control':
      if (data.action === 'start') {
        startRecording(ws, state);
      } else if (data.action === 'stop') {
        stopRecording(ws, state);
      } else if (data.action === 'end_phrase') {
        await handleEndPhrase(ws, state);
      }
      break;
  }
}

function startRecording(ws: WebSocket, state: ClientState) {
  console.log('[STT] Recording started');
  state.isRecording = true;
  state.audioChunks = [];
  state.chunksReceived = 0;
  state.totalBytes = 0;
  state.committedTranscript = '';
  state.activeTranscript = '';
  state.pcmSinceCommit = 0;
  state.lastCompletedSegment = undefined;
  state.lastAudioAt = undefined;
  state.lastTranscriptAt = undefined;
  state.hasUncommittedAudio = false;
  state.inFlightResponse = false;
  state.pendingFlush = false;
  state.pendingFinal = undefined;
  state.finalDelivered = false;
  
  if (USE_REALTIME_API) {
    setupRealtimePipeline(ws, state);
  }
}

function stopRecording(ws: WebSocket, state: ClientState) {
  console.log('[STT] Recording stopped/cancelled');
  state.isRecording = false;
  state.audioChunks = [];
  state.hasUncommittedAudio = false;
  state.pendingFinal = undefined;
  state.finalDelivered = false;
  state.committedTranscript = '';
  state.activeTranscript = '';
  state.pcmSinceCommit = 0;
  state.lastCompletedSegment = undefined;
  state.lastAudioAt = undefined;
  if (state.commitTimer) {
    clearTimeout(state.commitTimer);
    state.commitTimer = undefined;
  }
  cleanupRealtime(state);
}

async function handleEndPhrase(ws: WebSocket, state: ClientState) {
  console.log(`[STT] End phrase - ${state.chunksReceived} chunks`);
  state.isRecording = false;
  
  if (state.chunksReceived === 0 || state.totalBytes < 5000) {
    console.log('[STT] Transcoding aborted (too short)');
    sendError(ws, 'Suara terlalu pendek');
    cleanupRealtime(state);
    return;
  }

  if (USE_REALTIME_API) {
    // End FFmpeg input stream to flush remaining data
    if (state.audioInputStream) {
        console.log('[STT] Ending audio input stream...');
        state.audioInputStream.end();
    }
    
    const havePendingAudio = state.hasUncommittedAudio;
    if (havePendingAudio) {
        // Final flush will be handled on response.done
        setTimeout(() => {
            flushToOpenAI(ws, state, { force: true, final: true });
        }, 200);
    } else {
        // No pending audio: finalize immediately with what we have
        const text = mergedTranscript(state);
        if (text) {
            await processFinalText(ws, text);
        } else {
            sendError(ws, 'Tidak ada suara terdeteksi');
        }
        state.finalDelivered = true;
        cleanupRealtime(state);
        return;
    }

    // Safety timeout: if upstream never responds, fall back to current transcript
    setTimeout(async () => {
        if (state.finalDelivered) return; // already resolved
        state.pendingFinal = undefined;
        const text = mergedTranscript(state);
        console.log('[Realtime] Final Text (timeout fallback):', text);
        
        if (!text) {
            sendError(ws, 'Tidak ada suara terdeteksi');
        } else {
            await processFinalText(ws, text);
        }
        state.finalDelivered = true;
        cleanupRealtime(state);
    }, 2500);
  } else {
    // Legacy Whisper
    // ... (omitted)
  }
}

// --- Audio Handling ---

function handleAudioChunk(ws: WebSocket, state: ClientState, chunk: Buffer) {
  if (!state.isRecording) return;
  
  state.chunksReceived++;
  state.totalBytes += chunk.length;
  state.audioChunks.push(chunk); // Keep backup for legacy
  
  // Feed FFmpeg stream
  if (USE_REALTIME_API && state.audioInputStream) {
    state.audioInputStream.write(chunk);
  }
}

function scheduleAutoCommit(clientWs: WebSocket, state: ClientState) {
  if (state.commitTimer) return;
  state.commitTimer = setTimeout(() => {
    state.commitTimer = undefined;
    flushToOpenAI(clientWs, state);
  }, AUTO_COMMIT_MS);
}

function flushToOpenAI(clientWs: WebSocket, state: ClientState, opts: { force?: boolean; final?: boolean } = {}) {
  const openaiWs = state.openaiWs;
  const shouldForce = (opts.force ?? false) && state.hasUncommittedAudio;

  if (!state.hasUncommittedAudio && !shouldForce) return;
  if (!shouldForce && state.pcmSinceCommit < MIN_COMMIT_PCM_BYTES) {
    // Not enough audio buffered to commit yet
    return;
  }

  if (!openaiWs || openaiWs.readyState !== WebSocket.OPEN) {
    // Retry shortly if the upstream socket is still connecting
    if (!state.commitTimer) {
      state.commitTimer = setTimeout(() => {
        state.commitTimer = undefined;
        flushToOpenAI(clientWs, state, opts);
      }, 200);
    }
    return;
  }

  if (state.inFlightResponse) {
    state.pendingFlush = true;
    if (opts.final) state.pendingFinal = clientWs;
    return;
  }

  state.hasUncommittedAudio = false;
  state.inFlightResponse = true;
  state.pendingFlush = false;
  state.pcmSinceCommit = 0;
  if (opts.final) state.pendingFinal = clientWs;

  openaiWs.send(JSON.stringify({ type: 'input_audio_buffer.commit' }));
  openaiWs.send(JSON.stringify({ type: 'response.create' }));
}

// --- Realtime Pipeline ---

function setupRealtimePipeline(clientWs: WebSocket, state: ClientState) {
  cleanupRealtime(state);

  // 1. Connect to OpenAI
  const url = `wss://api.openai.com/v1/realtime?model=${REALTIME_MODEL}`;
  const openaiWs = new WebSocket(url, {
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'OpenAI-Beta': 'realtime=v1',
    },
  });
  state.openaiWs = openaiWs;

  // 2. Setup FFmpeg Transcoding
  const input = new PassThrough();
  state.audioInputStream = input;
  
  const ffmpegCmd = ffmpeg(input)
    .inputFormat('webm') 
    .audioCodec('pcm_s16le')
    .audioChannels(1)
    .audioFrequency(24000) // GPT-4o likes 24kHz
    .format('s16le')
    .on('error', (err) => console.error('[FFmpeg] Error:', err.message));
    
  state.ffmpegCommand = ffmpegCmd;

  const ffmpegStream = ffmpegCmd.pipe(); // Output stream

  // 3. Pipe FFmpeg -> OpenAI
  let pcmBytesSent = 0;
  let pcmHasData = false;
  let lastLogBytes = 0;
  ffmpegStream.on('data', (chunk: Buffer) => {
    if (openaiWs.readyState === WebSocket.OPEN) {
        // Basic silence gate using RMS on PCM16 mono
        const view = new Int16Array(chunk.buffer, chunk.byteOffset, chunk.length / 2);
        let sumSq = 0;
        for (let i = 0; i < view.length; i++) {
            const s = view[i] / 32768;
            sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / view.length);
        if (rms < SILENCE_RMS_THRESHOLD) {
            if (LOG_VERBOSE) console.log('[FFmpeg] Skip silent frame RMS=', rms.toFixed(4));
            return; // don't send silent frames to OpenAI
        }

        pcmBytesSent += chunk.length;
        pcmHasData = true;
        state.lastAudioAt = Date.now();
        if (LOG_VERBOSE || pcmBytesSent - lastLogBytes >= LOG_BYTES_STEP) {
            console.log(`[FFmpeg] Sent ${pcmBytesSent} bytes to OpenAI`);
            lastLogBytes = pcmBytesSent;
        }
        openaiWs.send(JSON.stringify({
            type: 'input_audio_buffer.append',
            audio: chunk.toString('base64')
        }));
        state.pcmSinceCommit += chunk.length;
        state.hasUncommittedAudio = true;
        scheduleAutoCommit(clientWs, state);
    }
  });
  
  ffmpegStream.on('end', () => {
    console.log(`[FFmpeg] Transcoding complete. Total: ${pcmBytesSent} bytes`);
  });

  // 4. Handle OpenAI Events
  openaiWs.on('open', () => {
    console.log('[OpenAI] Connected');
    openaiWs.send(JSON.stringify({
        type: 'session.update',
        session: {
            modalities: ['text'], // Text response only
            instructions: TRANSCRIBE_PROMPT,
            input_audio_format: 'pcm16',
            input_audio_transcription: {
                model: TRANSCRIBE_MODEL,
                language: 'id'
            },
            turn_detection: null
        }
    }));
  });

  openaiWs.on('message', async (data) => {
    try {
        const event = JSON.parse(data.toString());
        const sendInterimCombined = () => sendInterim(clientWs, mergedTranscript(state));

        if (LOG_VERBOSE) {
            console.log('[OpenAI] Event:', event.type);
        }
        
        // Session events - check if config accepted
        if (event.type === 'session.updated') {
            console.log('[OpenAI] Session config:', JSON.stringify(event.session?.input_audio_transcription || 'NOT SET', null, 2));
        }
        
        // Input audio transcription
        if (event.type === 'conversation.item.input_audio_transcription.delta') {
            state.activeTranscript = `${state.activeTranscript}${event.delta || ''}`;
            state.lastTranscriptAt = Date.now();
            sendInterimCombined();
        }
        else if (event.type === 'conversation.item.input_audio_transcription.completed') {
            const segment = (event.transcript || state.activeTranscript || '').trim();
            if (!segment) return;

            const now = Date.now();
            const elapsedSinceAudio = state.lastAudioAt ? now - state.lastAudioAt : Infinity;
            // If transcription arrives long after last audio, likely hallucination on silence -> drop
            if (elapsedSinceAudio > 1200) {
                state.activeTranscript = '';
                return;
            }

            // Dedupe identical repeats (e.g., "Terima kasih." over silence)
            if (state.lastCompletedSegment && state.lastCompletedSegment === segment) {
                state.activeTranscript = '';
                return;
            }

            state.lastCompletedSegment = segment;
            console.log('[OpenAI] *** INPUT TRANSCRIPT ***:', segment);
            state.activeTranscript = segment;
            state.committedTranscript = mergedTranscript(state);
            state.activeTranscript = '';
            state.lastTranscriptAt = Date.now();
            sendInterim(clientWs, state.committedTranscript);
        }
        // Response lifecycle (used for flow control only, not for text)
        else if (event.type === 'response.done') {
            console.log('[OpenAI] Response completed');
            // Log response content if any
            if (event.response?.output) {
                console.log('[OpenAI] Response output:', JSON.stringify(event.response.output, null, 2));
            }

            state.inFlightResponse = false;
            const pendingFinal = state.pendingFinal;
            state.pendingFinal = undefined;

            // Deliver final transcript if we were asked to end phrase
            if (pendingFinal && !state.finalDelivered) {
                const text = mergedTranscript(state);
                if (!text) {
                    sendError(clientWs, 'Tidak ada suara terdeteksi');
                } else {
                    await processFinalText(clientWs, text);
                }
                state.finalDelivered = true;
                cleanupRealtime(state);
                return;
            }

            // If more audio arrived while we were waiting, flush again
            if (state.pendingFlush) {
                state.pendingFlush = false;
                flushToOpenAI(clientWs, state);
            }
        }
        else if (event.type === 'error') {
            console.error('[OpenAI] ERROR:', JSON.stringify(event.error, null, 2));
        }
    } catch (e) {
        console.error('[OpenAI] Json Error', e);
    }
  });
}

function cleanupRealtime(state: ClientState) {
    if (state.commitTimer) {
        clearTimeout(state.commitTimer);
        state.commitTimer = undefined;
    }
    if (state.audioInputStream) {
        state.audioInputStream.end(); // Stop ffmpeg input
        state.audioInputStream = undefined;
    }
    if (state.ffmpegCommand) {
        // state.ffmpegCommand.kill(''); // Kill process
        state.ffmpegCommand = undefined;
    }
    if (state.openaiWs) {
        if (state.openaiWs.readyState === WebSocket.OPEN) {
            state.openaiWs.close();
        }
        state.openaiWs = undefined;
    }
    state.hasUncommittedAudio = false;
    state.inFlightResponse = false;
    state.pendingFlush = false;
    state.pendingFinal = undefined;
    state.finalDelivered = false;
    state.activeTranscript = '';
    state.committedTranscript = '';
    state.pcmSinceCommit = 0;
    state.lastCompletedSegment = undefined;
    state.lastAudioAt = undefined;
}

// --- Logic Helpers ---

async function processFinalText(ws: WebSocket, text: string) {
    console.log('[Process] Parsing:', text);
    try {
        const completion = await openai.chat.completions.create({
            model: "gpt-4o",
            messages: [
                { role: "system", content: "Parse this transaction into JSON: {type, transactions:[{item_name, quantity, unit, total_amount}], debt:{debtor_name, amount}}" },
                { role: "user", content: text }
            ],
            response_format: { type: "json_object" }
        });
        const parsed = JSON.parse(completion.choices[0].message.content || '{}');
        
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'final', text, parsed }));
        }
    } catch (e) {
        console.error(e);
        sendError(ws, 'Gagal memproses data');
    }
}

function sendInterim(ws: WebSocket, text: string) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'interim', text }));
    }
}

function sendError(ws: WebSocket, error: string) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', error }));
    }
}
