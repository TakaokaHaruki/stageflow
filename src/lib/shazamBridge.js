/**
 * ShazamKit ネイティブブリッジ
 *
 * iOSネイティブアプリのWKWebView内で動作し、window.webkit.messageHandlers.shazamKit
 * 経由でネイティブのShazamKit音声認識を制御する。
 *
 * ============================================================
 * iOSネイティブ側の実装参考（Swift / ShazamKit）
 * ============================================================
 *
 * 1) WKWebView にメッセージハンドラを登録:
 *
 *   import ShazamKit
 *
 *   class ShazamKitBridge: NSObject, WKScriptMessageHandler {
 *       private var session: SHSession?
 *
 *       func userContentController(_ controller: WKUserContentController,
 *                                   didReceive message: WKScriptMessage) {
 *           guard message.name == "shazamKit" else { return }
 *           guard let body = message.body as? [String: Any],
 *                 let action = body["action"] as? String else { return }
 *           switch action {
 *           case "start":  startRecognition(in: controller)
 *           case "stop":   stopRecognition()
 *           default: break
 *           }
 *       }
 *
 *       private func startRecognition(in controller: WKUserContentController) {
 *           // マイク権限要求 (Info.plist: NSMicrophoneUsageDescription)
 *           AVAudioSession.sharedInstance().requestRecordPermission { [weak self] granted in
 *               DispatchQueue.main.async {
 *                   guard let self = self else { return }
 *                   if !granted {
 *                       self.emit(controller, ["status": "permission_denied"])
 *                       return
 *                   }
 *                   let session = SHSession()
 *                   self.session = session
 *                   session.delegate = self
 *                   try? AVAudioSession.sharedInstance().setCategory(.record, mode: .default)
 *                   try? AVAudioSession.sharedInstance().setActive(true)
 *                   self.emit(controller, ["status": "started"])
 *                   self.startStreaming(to: session)
 *               }
 *           }
 *       }
 *
 *       private func stopRecognition() {
 *           session = nil
 *           try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
 *       }
 *
 *       private func startStreaming(to session: SHSession) {
 *           // AVAudioEngine でマイク入力を ShazamKit に流す実装
 *           // 省略: SHAudioFrameProcessor を用いて PCM バッファを生成し session.match(buffer) を呼ぶ
 *       }
 *
 *       private func emit(_ controller: WKUserContentController, _ payload: [String: Any]) {
 *           let data = try? JSONSerialization.data(withJSONObject: payload)
 *           let json = data.flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
 *           let js = "window.shazamKitOnResult && window.shazamKitOnResult(\(json))"
 *           controller.evaluateJavaScript(js)
 *       }
 *   }
 *
 *   extension ShazamKitBridge: SHSessionDelegate {
 *       func session(_ session: SHSession,
 *                     didRecognize match: SHMatch) {
 *           let media = match.mediaItems.first
 *           // SHMediaItem は title / artist プロパティを持つ
 *           emit(..., ["status": "matched",
 *                       "title": media?.title ?? "",
 *                       "artist": media?.artist ?? ""])
 *       }
 *       // タイムアウト時は何もしない（次のサイクルで再認識）
 *   }
 *
 * 2) WKWebView 設定で登録:
 *   webView.configuration.userContentController.add(shazamKitBridge, name: "shazamKit")
 *
 * ============================================================
 */

/** ネイティブブリッジが利用可能か（iOS WebView内かどうか） */
export function isShazamKitAvailable() {
  return typeof window !== "undefined" &&
    !!window.webkit &&
    !!window.webkit.messageHandlers &&
    !!window.webkit.messageHandlers.shazamKit;
}

/**
 * ShazamKit認識を開始する。
 * @returns {Promise<void>} ネイティブへ送信完了
 */
export function startShazamRecognition() {
  return new Promise((resolve, reject) => {
    if (!isShazamKitAvailable()) {
      reject(new Error("SHAZAMKIT_UNAVAILABLE"));
      return;
    }
    try {
      window.webkit.messageHandlers.shazamKit.postMessage({ action: "start" });
      resolve();
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * ShazamKit認識を停止する。
 * @returns {Promise<void>}
 */
export function stopShazamRecognition() {
  return new Promise((resolve, reject) => {
    if (!isShazamKitAvailable()) {
      reject(new Error("SHAZAMKIT_UNAVAILABLE"));
      return;
    }
    try {
      window.webkit.messageHandlers.shazamKit.postMessage({ action: "stop" });
      resolve();
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * ネイティブからの認識結果コールバックを登録する。
 * コールバックは以下の形状のオブジェクトを受け取る:
 *   { status: "started" }
 *   { status: "stopped" }
 *   { status: "matched", title: string, artist: string }
 *   { status: "notfound" }
 *   { status: "permission_denied" }
 *   { status: "error", message: string }
 *
 * @param {(result: {status: string, title?: string, artist?: string, message?: string}) => void} callback
 * @returns {() => void} コールバック解除関数
 */
export function onShazamResult(callback) {
  if (typeof window === "undefined") return () => {};
  window.shazamKitOnResult = callback;
  return () => {
    if (window.shazamKitOnResult === callback) {
      delete window.shazamKitOnResult;
    }
  };
}