/**
 * 曲認識ブラウザブリッジ
 *
 * ブラウザのWeb Audio APIでマイク音声を録音し、Crewlyバックエンド関数
 * recognizeSong 経由でAudD APIによる曲認識を行う。
 * ネイティブアプリ不要でHTTPS環境のブラウザ上で動作する。
 *
 * 認識結果は onShazamResult で登録したコールバックへ以下の形状で渡される:
 *   { status: "started" }
 *   { status: "stopped" }
 *   { status: "matched", title: string, artist: string }
 *   { status: "notfound" }
 *   { status: "permission_denied" }
 *   { status: "error", message: string }
 */

import { base44 } from "@/api/base44Client";

const CLIP_DURATION_MS = 15000;
const RECOGNITION_INTERVAL_MS = 8000;

let mediaStream = null;
let isRunning = false;
let resultCallback = null;
let stopTimeoutId = null;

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
    const chunks = [];
    const mimeType = MediaRecorder.isTypeSupported("audio/webm")
      ? "audio/webm"
      : "";
    const recorder = mimeType
      ? new MediaRecorder(mediaStream, { mimeType })
      : new MediaRecorder(mediaStream);
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
    };
    recorder.onerror = () => reject(new Error("RECORDING_ERROR"));
    recorder.start();
    stopTimeoutId = setTimeout(() => {
      if (recorder.state !== "inactive") recorder.stop();
    }, durationMs);
  });
}

/** 録音した音声をアップロードし、バックエンド関数で認識する */
async function recognizeClip(blob) {
  const file = new File([blob], "clip.webm", { type: blob.type || "audio/webm" });
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  const res = await base44.functions.invoke("recognizeSong", { file_uri });
  return res.data;
}

/** 録音→認識のループ */
async function recognitionLoop() {
  while (isRunning) {
    try {
      const blob = await recordClip(CLIP_DURATION_MS);
      if (!isRunning) break;
      const result = await recognizeClip(blob);
      if (!isRunning) break;
      if (resultCallback) resultCallback(result);
      // 認識成功後に待機してリクエスト間隔を空ける
      await new Promise((r) => setTimeout(r, RECOGNITION_INTERVAL_MS));
    } catch (e) {
      if (!isRunning) break;
      const msg = e.message || "認識エラーが発生しました";
      if (resultCallback) {
        resultCallback({ status: "error", message: msg });
      }
      // 上限到達・認証失敗など再試行不可能なエラーはループを停止（error状態を保持）
      if (/limit|authorization|quota|auth/i.test(msg)) {
        isRunning = false;
        if (mediaStream) {
          mediaStream.getTracks().forEach((t) => t.stop());
          mediaStream = null;
        }
        break;
      }
      // それ以外のエラーは少し待ってから再試行
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

/**
 * 曲認識を開始する。
 * @returns {Promise<void>}
 */
export function startShazamRecognition() {
  return new Promise(async (resolve, reject) => {
    if (!isShazamKitAvailable()) {
      reject(new Error("SHAZAMKIT_UNAVAILABLE"));
      return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      isRunning = true;
      if (resultCallback) resultCallback({ status: "started" });
      recognitionLoop();
      resolve();
    } catch (e) {
      if (e && e.name === "NotAllowedError") {
        if (resultCallback) resultCallback({ status: "permission_denied" });
      }
      reject(e);
    }
  });
}

/**
 * 曲認識を停止する。
 * @returns {Promise<void>}
 */
export function stopShazamRecognition() {
  return new Promise((resolve) => {
    isRunning = false;
    if (stopTimeoutId) {
      clearTimeout(stopTimeoutId);
      stopTimeoutId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (resultCallback) resultCallback({ status: "stopped" });
    resolve();
  });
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