import { useState, useRef, useCallback } from "react";
import { Mic, MicOff, Music2, Loader2, AlertCircle, CheckCircle2, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  isShazamKitAvailable,
  startShazamRecognition,
  stopShazamRecognition,
  onShazamResult,
} from "@/lib/shazamBridge";

/**
 * セットリスト曲追いトラッカー。
 * ブラウザのマイク音声認識で継続認識し、認識曲をセットリストと照合する。
 *
 * @param {Array} items - セットリスト項目配列
 * @param {Function} onMatch - 認識曲がセットリスト内項目に一致したとき呼ばれる (matchedItem) => void
 */
export default function SetlistTracker({ items = [], onMatch, onCurrentChange }) {
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | starting | listening | matched | notfound | permission_denied | error | unavailable
  const [recognizedTitle, setRecognizedTitle] = useState("");
  const [recognizedArtist, setRecognizedArtist] = useState("");
  const [currentItemId, setCurrentItemId] = useState(null);
  const [lastError, setLastError] = useState("");
  const [provider, setProvider] = useState("shazam");
  const [audioUrl, setAudioUrl] = useState(null);
  const unsubscribeRef = useRef(null);
  const matchedRef = useRef(null);

  // 曲名正規化: 小文字化・括弧内削除・前後空白削除
  const normalizeName = useCallback((s) => {
    if (!s) return "";
    return s
      .toLowerCase()
      .replace(/[（(].*?[）)]/g, "") // 全角・半角括弧内を削除
      .replace(/[''""]/g, "'")
      .trim();
  }, []);

  // 認識曲をセットリストと照合
  const matchAgainstSetlist = useCallback(
    (title) => {
      if (!title || !items.length) return null;
      const normTitle = normalizeName(title);
      if (!normTitle) return null;

      // 1) 曲名が完全一致する項目を探す
      let best = items.find((it) => {
        const songNorm = normalizeName(it.song_name);
        return songNorm && songNorm === normTitle;
      });

      // 2) 部分一致で探す
      if (!best) {
        best = items.find((it) => {
          const songNorm = normalizeName(it.song_name);
          return songNorm && (songNorm.includes(normTitle) || normTitle.includes(songNorm));
        });
      }

      return best || null;
    },
    [items, normalizeName]
  );

  // 認識結果ハンドラ
  const handleResult = useCallback(
    (result) => {
      if (!result || !result.status) return;
      switch (result.status) {
        case "started":
          setStatus("listening");
          setListening(true);
          setAudioUrl(null);
          break;
        case "recognizing":
          setStatus("recognizing");
          setListening(true);
          break;
        case "stopped":
          setStatus("idle");
          setListening(false);
          setCurrentItemId(null);
          break;
        case "matched":
          setRecognizedTitle(result.title || "");
          setRecognizedArtist(result.artist || "");
          setStatus("matched");
          setListening(false);
          setAudioUrl(result.audio_url || null);
          {
            const matched = matchAgainstSetlist(result.title);
            if (matched) {
              setCurrentItemId(matched.id);
              if (matchedRef.current !== matched.id) {
                matchedRef.current = matched.id;
                onMatch?.(matched);
              }
              onCurrentChange?.(matched.id);
            } else {
              setCurrentItemId(null);
              matchedRef.current = null;
              onCurrentChange?.(null);
            }
          }
          break;
        case "notfound":
          setStatus("notfound");
          setListening(false);
          setCurrentItemId(null);
          matchedRef.current = null;
          setAudioUrl(result.audio_url || null);
          break;
        case "permission_denied":
          setStatus("permission_denied");
          setListening(false);
          setCurrentItemId(null);
          break;
        case "error":
          setStatus("error");
          setLastError(result.message || "認識エラーが発生しました");
          setListening(false);
          setCurrentItemId(null);
          setAudioUrl(result.audio_url || null);
          break;
      }
    },
    [matchAgainstSetlist, onMatch, onCurrentChange]
  );

  // クリーンアップ
  const cleanup = useCallback(() => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    if (listening) {
      stopShazamRecognition().catch(() => {});
    }
    setListening(false);
    setStatus("idle");
    setCurrentItemId(null);
    matchedRef.current = null;
    onCurrentChange?.(null);
  }, [listening, onCurrentChange]);

  // コンポーネント用のクリーンアップは useEffect ではなく handleStop で明示的に行う
  // （useEffect importを避けるため、ブラウザ離脱時はネイティブ側で停止される前提）

  const handleStart = () => {
    if (!isShazamKitAvailable()) {
      setStatus("unavailable");
      return;
    }
    setStatus("starting");
    setLastError("");
    if (unsubscribeRef.current) unsubscribeRef.current();
    unsubscribeRef.current = onShazamResult(handleResult);
    startShazamRecognition({ provider })
      .then(() => {
        // 結果はコールバック経由で反映される（started → recognizing → matched/notfound/error）
      })
      .catch((e) => {
        if (e && e.name === "NotAllowedError") return;
        if (e && e.message === "SHAZAMKIT_UNAVAILABLE") return;
        setStatus("error");
        setLastError("認識の開始に失敗しました");
      });
  };

  const handleStop = () => {
    stopShazamRecognition()
      .catch(() => {})
      .finally(() => {
        cleanup();
      });
  };

  const isMatchedToSetlist = status === "matched" && currentItemId !== null;

  const statusMeta = {
    idle: { icon: Mic, label: "曲追いを開始", tone: "neutral" },
    starting: { icon: Loader2, label: "認識を開始中…", tone: "active" },
    listening: { icon: Radio, label: "認識中", tone: "active" },
    recognizing: { icon: Loader2, label: "判定中…", tone: "active" },
    matched: isMatchedToSetlist
      ? { icon: CheckCircle2, label: "現在曲を特定", tone: "success" }
      : { icon: Music2, label: "未照合（セットリスト外）", tone: "warn" },
    notfound: { icon: AlertCircle, label: "認識できません", tone: "warn" },
    permission_denied: { icon: AlertCircle, label: "マイク権限が必要", tone: "error" },
    error: { icon: AlertCircle, label: "エラー", tone: "error" },
    unavailable: { icon: AlertCircle, label: "マイク対応ブラウザが必要", tone: "error" },
  };

  const meta = statusMeta[status] || statusMeta.idle;
  const Icon = meta.icon;
  const isSpinning = status === "starting" || status === "recognizing" || (status === "listening" && !isMatchedToSetlist);

  const toneStyles = {
    neutral: "border-border bg-card text-muted-foreground",
    active: "border-primary/40 bg-primary/5 text-primary",
    success: "border-primary bg-primary/10 text-primary",
    warn: "border-amber-300 bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
    error: "border-destructive/40 bg-destructive/5 text-destructive",
  };

  return (
    <div className={`mb-3 rounded-xl border p-3 shadow-card transition-colors ${toneStyles[meta.tone]}`}>
      {/* ヘッダー: ステータス + 操作ボタン */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`w-5 h-5 shrink-0 ${isSpinning ? "animate-spin" : ""}`} />
          <span className="text-sm font-semibold truncate">{meta.label}</span>
        </div>
        <div className="shrink-0">
          {!listening && status !== "starting" ? (
            <Button size="sm" onClick={handleStart} className="h-9 gap-1.5 text-sm">
              <Mic className="w-4 h-4" />
              曲追い開始
            </Button>
          ) : (
            <Button size="sm" variant="destructive" onClick={handleStop} className="h-9 gap-1.5 text-sm">
              <MicOff className="w-4 h-4" />
              停止
            </Button>
          )}
        </div>
      </div>

      {/* 認識API切り替え */}
      {!listening && status !== "starting" && status !== "recognizing" && (
        <div className="mt-2 flex items-center gap-1">
          <span className="text-xs text-muted-foreground mr-1">API:</span>
          <button
            type="button"
            onClick={() => setProvider("shazam")}
            className={`h-8 px-3 text-xs font-semibold rounded-md border transition-colors ${
              provider === "shazam"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card text-muted-foreground border-border hover:bg-accent"
            }`}
          >
            ShazamAPI
          </button>
          <button
            type="button"
            onClick={() => setProvider("audd")}
            className={`h-8 px-3 text-xs font-semibold rounded-md border transition-colors ${
              provider === "audd"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card text-muted-foreground border-border hover:bg-accent"
            }`}
          >
            AudD
          </button>
        </div>
      )}

      {/* 録音中・判定中の表示 */}
      {(status === "listening" || status === "recognizing") && (
        <div className="mt-2 flex items-center gap-1.5">
          <div className="flex items-end gap-0.5 h-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="w-1 rounded-full bg-primary/70 animate-pulse"
                style={{
                  height: `${6 + (i % 3) * 4}px`,
                  animationDelay: `${i * 0.15}s`,
                  animationDuration: "0.8s",
                }}
              />
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            {status === "recognizing" ? "録音音声を判定中…" : "マイク音声を録音中…"}
          </span>
        </div>
      )}

      {/* 認識曲表示 */}
      {status === "matched" && (
        <div className="mt-2 rounded-lg bg-card/60 p-2.5 border border-border/60">
          <div className="flex items-center gap-2">
            <Music2 className="w-4 h-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-foreground">{recognizedTitle}</p>
              {recognizedArtist && (
                <p className="truncate text-xs text-muted-foreground">{recognizedArtist}</p>
              )}
            </div>
            {isMatchedToSetlist && (
              <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                セットリスト一致
              </span>
            )}
          </div>
          {isMatchedToSetlist && (
            <p className="mt-1.5 text-xs text-primary">
              セットリスト内の該当曲を自動チェックしました
            </p>
          )}
        </div>
      )}

      {/* 未照合 */}
      {status === "matched" && !isMatchedToSetlist && (
        <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
          セットリストに該当する曲が見つかりません。再度ボタンを押して認識してください。
        </p>
      )}

      {/* 認識不可 */}
      {status === "notfound" && (
        <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
          曲を特定できませんでした。再生中の音声に近づけてください。
        </p>
      )}

      {/* 権限エラー */}
      {status === "permission_denied" && (
        <p className="mt-1.5 text-xs text-destructive">
          マイクへのアクセスを許可してください。ブラウザの権限設定から許可できます。
        </p>
      )}

      {/* エラー */}
      {status === "error" && (
        <p className="mt-1.5 text-xs text-destructive">{lastError}</p>
      )}

      {/* 送出音声の再生 */}
      {audioUrl && (status === "matched" || status === "notfound" || status === "error") && (
        <div className="mt-2 rounded-lg bg-card/60 p-2 border border-border/60">
          <p className="text-xs text-muted-foreground mb-1">
            送出した音声（{provider === "audd" ? "AudD" : "ShazamAPI"}）
          </p>
          <audio controls src={audioUrl} className="w-full" style={{ height: 36 }} />
        </div>
      )}

      {/* 非対応 */}
      {status === "unavailable" && (
        <p className="mt-1.5 text-xs text-destructive">
          マイク対応のブラウザ（HTTPS接続）が必要です。この環境では曲追いを開始できません。
        </p>
      )}
    </div>
  );
}