/**
 * 曲認識ブラウザブリッジ（手動1ショット方式）
 *
 * ブラウザのWeb Audio APIでマイク音声を一定時間録音し、Crewlyバックエンド関数
 * recognizeSong 経由でAudD APIによる曲認識を1回だけ行う。
 * 自動ループは行わず、1回の録音→判定で終了する。再認識は呼び出し元で再度開始する。
 *
 * 認識結果は onShazamResult で登録したコールバックへ以下の形状で渡される:
 *   { status: "started" }              録音開始
 *   { status: "recognizing" }           録音終了・判定送信中
 *   { status: "matched", title, artist } 認識成功
 *   { status: "notfound" }              認識できず
 *   { status: "stopped" }               ユーザーによる停止
 *   { status: "permission_denied" }     マイク権限拒否
 *   { status: "error", message }        エラー
 */

import { base44 } from "@/api/base44Client";

const CLIP_DURATION_MS = 15000;

let mediaStream = null;
let isRunning = false;
let resultCallback = null;
let stopTimeoutId = null;
let activeRecorder = null;
let lastRecordingUrl = null;

/** ブラウザベースの曲認識が利用可能か（HTTPS + マイクAPI対応） */
export function isShazamKitAvailable() {
  if (typeof window === "undefined" || !navigator.mediaDevices) return false;
  if (typeof navigator.mediaDevices.getUserMedia !== "function") return false;
  return window.location.protocol === "https:" || window.location.hostname === "localhost";
}

/** 指定ミリ秒の音声を録音してBlobを返す */
function recordClip(durationMs) {
  return new Promise((resolve, reject) => {
    if (!mediaStream) {
      reject(new Error("NO_STREAM"));
      return;
    }
    // Androidで確実に再生可能な録音を得るため、対応コーデックを優先順位付きで選択
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus",
      "audio/mp4",
      "",
    ];
    const mimeType =
      candidates.find((c) => c === "" || MediaRecorder.isTypeSupported(c)) || "";
    const chunks = [];
    const recorder = mimeType
      ? new MediaRecorder(mediaStream, { mimeType })
      : new MediaRecorder(mediaStream);
    activeRecorder = recorder;
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      activeRecorder = null;
      const type = recorder.mimeType || mimeType || "audio/webm";
      const blob = new Blob(chunks, { type });
      if (blob.size === 0) {
        reject(new Error("EMPTY_RECORDING"));
        return;
      }
      resolve(blob);
    };
    recorder.onerror = () => {
      activeRecorder = null;
      reject(new Error("RECORDING_ERROR"));
    };
    // timesliceを指定して定期的にチャンクを蓄積し、空録音を防ぐ
    recorder.start(250);
    stopTimeoutId = setTimeout(() => {
      if (recorder.state !== "inactive") {
        try {
          recorder.requestData();
        } catch (e) {
          // noop
        }
        recorder.stop();
      }
    }, durationMs);
  });
}

/** WebM/Opus録音をWAV(16bit PCM モノラル)に変換する（認識APIの対応フォーマット） */
async function convertToWav(blob) {
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return blob;
    const ctx = new AudioCtx();
    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const samples = audioBuffer.getChannelData(0);
      const sampleRate = audioBuffer.sampleRate;
      const numChannels = 1;
      const bitDepth = 16;
      const dataLength = samples.length * numChannels * (bitDepth / 8);
      const buffer = new ArrayBuffer(44 + dataLength);
      const view = new DataView(buffer);
      const writeStr = (offset, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
      };
      writeStr(0, "RIFF");
      view.setUint32(4, 36 + dataLength, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, numChannels, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * numChannels * (bitDepth / 8), true);
      view.setUint16(32, numChannels * (bitDepth / 8), true);
      view.setUint16(34, bitDepth, true);
      writeStr(36, "data");
      view.setUint32(40, dataLength, true);
      let offset = 44;
      for (let i = 0; i < samples.length; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
      return new Blob([view], { type: "audio/wav" });
    } finally {
      ctx.close();
    }
  } catch (e) {
    return blob;
  }
}

/** 録音した音声をWAVに変換し、base64エンコードしてバックエンド関数で認識する */
async function recognizeClip(blob, provider) {
  const wavBlob = await convertToWav(blob);
  const isWav = wavBlob.type === "audio/wav";
  const filename = isWav ? "clip.wav" : "clip.webm";
  const audioBuffer = await wavBlob.arrayBuffer();
  const bytes = new Uint8Array(audioBuffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  const audio_base64 = btoa(binary);
  const fnName = provider === "audd" ? "recognizeSongAudd" : "recognizeSong";
  const res = await base44.functions.invoke(fnName, { audio_base64, filename });
  return res.data;
}

/** マイクストリームとレコーダーを解放する（isRunningには触らない） */
function releaseStream() {
  if (stopTimeoutId) {
    clearTimeout(stopTimeoutId);
    stopTimeoutId = null;
  }
  if (activeRecorder && activeRecorder.state !== "inactive") {
    try {
      activeRecorder.stop();
    } catch (e) {
      // noop
    }
  }
  activeRecorder = null;
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
}

/**
 * 曲認識を1回だけ実行する（録音→判定→終了）。
 * 完了後は自動で停止し、再認識には再度呼び出す必要がある。
 * @returns {Promise<void>}
 */
export function startShazamRecognition(options = {}) {
  return new Promise(async (resolve, reject) => {
    const provider = options.provider === "audd" ? "audd" : "shazam";
    if (!isShazamKitAvailable()) {
      reject(new Error("SHAZAMKIT_UNAVAILABLE"));
      return;
    }
    if (isRunning) {
      resolve();
      return;
    }
    try {
      // 認識向けにエフェクトなしの生音声を要求
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      isRunning = true;
      if (resultCallback) resultCallback({ status: "started" });

      // 1回だけ録音
      const blob = await recordClip(CLIP_DURATION_MS);
      // 録音完了後すぐマイクを解放
      releaseStream();
      // 録音中に停止された場合はここで終了
      if (!isRunning) {
        resolve();
        return;
      }
      // 送出音声を再生可能なURLとして保持
      if (lastRecordingUrl) URL.revokeObjectURL(lastRecordingUrl);
      lastRecordingUrl = URL.createObjectURL(blob);
      if (resultCallback) resultCallback({ status: "recognizing" });

      // 1回だけ判定
      const result = await recognizeClip(blob, provider);
      const aborted = !isRunning;
      isRunning = false;
      if (!aborted && resultCallback) resultCallback({ ...result, audio_url: lastRecordingUrl });
      resolve();
    } catch (e) {
      releaseStream();
      isRunning = false;
      if (e && e.name === "NotAllowedError") {
        if (resultCallback) resultCallback({ status: "permission_denied" });
      } else if (e && e.message === "EMPTY_RECORDING") {
        if (resultCallback) resultCallback({ status: "error", message: "録音データが空でした。マイクに近づいて再度お試しください。" });
      } else {
        if (resultCallback) {
          resultCallback({ status: "error", message: e.message || "認識エラーが発生しました", audio_url: lastRecordingUrl });
        }
      }
      reject(e);
    }
  });
}

/**
 * 認識を停止する（録音中・判定中にユーザーが中断した場合）。
 * @returns {Promise<void>}
 */
export function stopShazamRecognition() {
  return new Promise((resolve) => {
    isRunning = false;
    releaseStream();
    if (resultCallback) resultCallback({ status: "stopped" });
    resolve();
  });
}

/**
 * 最後に録音した音声の再生用URLを取得する（再生確認用）。
 * @returns {string|null}
 */
export function getLastRecordingUrl() {
  return lastRecordingUrl;
}

/**
 * 認識結果コールバックを登録する。
 * @param {(result: {status: string, title?: string, artist?: string, message?: string}) => void} callback
 * @returns {() => void} コールバック解除関数
 */
export function onShazamResult(callback) {
  resultCallback = callback;
  return () => {
    if (resultCallback === callback) resultCallback = null;
  };
}