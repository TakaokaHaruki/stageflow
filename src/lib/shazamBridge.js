/**
 * 曲認識ネイティブブリッジ（Android WebView向け）
 *
 * AndroidネイティブアプリのWebView内で動作し、window.AndroidBridge
 * 経由でネイティブ側の曲認識（ShazamKit代替のAndroid曲認識ライブラリ）を制御する。
 *
 * ============================================================
 * Androidネイティブ側の実装参考（Kotlin）
 * ============================================================
 *
 * 1) WebView に JavaScript Interface を登録:
 *
 *   class ShazamBridge(private val webView: WebView) {
 *       private var recognizer: SongRecognizer? = null
 *
 *       @JavascriptInterface
 *       fun startRecognition() {
 *           // マイク権限を要求 (RECORD_AUDIO)
 *           // 権限がない場合はコールバックで permission_denied を返す
 *           if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
 *               != PackageManager.PERMISSION_GRANTED) {
 *               emit(JSONObject().put("status", "permission_denied"))
 *               return
 *           }
 *           val rec = SongRecognizer(applicationContext).also { recognizer = it }
 *           emit(JSONObject().put("status", "started"))
 *           rec.start { title, artist ->
 *               val payload = JSONObject()
 *                   .put("status", "matched")
 *                   .put("title", title ?: "")
 *                   .put("artist", artist ?: "")
 *               emit(payload)
 *           }
 *       }
 *
 *       @JavascriptInterface
 *       fun stopRecognition() {
 *           recognizer?.stop()
 *           recognizer = null
 *           emit(JSONObject().put("status", "stopped"))
 *       }
 *
 *       private fun emit(payload: JSONObject) {
 *           val json = payload.toString()
 *           webView.post {
 *               webView.evaluateJavascript(
 *                   "window.shazamKitOnResult && window.shazamKitOnResult($json)", null
 *               )
 *           }
 *       }
 *   }
 *
 * 2) WebView 設定で登録:
 *   webView.settings.javaScriptEnabled = true
 *   webView.addJavascriptInterface(ShazamBridge(webView), "AndroidBridge")
 *
 * 3) AndroidManifest.xml にマイク権限を追加:
 *   <uses-permission android:name="android.permission.RECORD_AUDIO" />
 *
 * 曲認識ライブラリの選択肢:
 *   - ACRCloud / AudD などのサードパーティAPI
 *   - ShazamKit は現状 iOS 専用のため、Androidでは代替サービスを利用する
 *   - または SoundHound / Musicxmatch などのSDK
 *
 * ============================================================
 */

/** ネイティブブリッジが利用可能か（Android WebView内かどうか） */
export function isShazamKitAvailable() {
  return typeof window !== "undefined" && !!window.AndroidBridge;
}

/**
 * 曲認識を開始する。
 * @returns {Promise<void>} ネイティブへ送信完了
 */
export function startShazamRecognition() {
  return new Promise((resolve, reject) => {
    if (!isShazamKitAvailable()) {
      reject(new Error("SHAZAMKIT_UNAVAILABLE"));
      return;
    }
    try {
      window.AndroidBridge.startRecognition();
      resolve();
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * 曲認識を停止する。
 * @returns {Promise<void>}
 */
export function stopShazamRecognition() {
  return new Promise((resolve, reject) => {
    if (!isShazamKitAvailable()) {
      reject(new Error("SHAZAMKIT_UNAVAILABLE"));
      return;
    }
    try {
      window.AndroidBridge.stopRecognition();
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