/**
 * PDFのモノクロ（2値白黒）出力を有効にする共通ユーティリティ。
 * jsPDFの色・線幅メソッドをラップし、専用の白黒デザインとして出力する。
 *
 * 設計方針（既デザインの単なる2値化ではなく、専用デザイン）:
 * - setDrawColor (枠線): 常に黒(0,0,0) — すべての枠線・区切り線が確実に見える
 * - setLineWidth (線幅): 最小0.3mmを保証 — 細線が消えない
 * - setTextColor (文字): 薄色(>=200)は白、それ以外は黒 — 文字が必ず読める
 * - setFillColor (背景): 薄色(>=200)は白、濃色は黒 — インクを抑えつつ濃背景を保持
 * 画像（addImage）は呼び出し側で2値化したdata URIを渡す前提。
 */

const TEXT_WHITE_THRESHOLD = 200;
const FILL_WHITE_THRESHOLD = 200;
const MIN_LINE_WIDTH = 0.3;

function luminance(r, g, b) {
  const R = Number(r) || 0;
  const G = Number(g) || 0;
  const B = Number(b) || 0;
  return 0.299 * R + 0.587 * G + 0.114 * B;
}

/**
 * jsPDFドキュメントの色・線幅メソッドを2値化変換でラップする。
 * 既にラップ済みの場合は何もしない（二重ラップ防止）。
 * @param {object} doc jsPDFインスタンス
 */
export function applyMonochrome(doc) {
  if (!doc || doc.__monochromeApplied) return doc;

  // 枠線は常に黒
  const origSetDrawColor = doc.setDrawColor.bind(doc);
  doc.setDrawColor = (...args) => origSetDrawColor(0, 0, 0);

  // 線幅は最小0.3mmを保証
  const origSetLineWidth = doc.setLineWidth.bind(doc);
  doc.setLineWidth = (w, ...rest) => {
    const v = Number(w) || 0;
    return origSetLineWidth(v < MIN_LINE_WIDTH ? MIN_LINE_WIDTH : v, ...rest);
  };

  // 背景は閾値で白/黒
  const origSetFillColor = doc.setFillColor.bind(doc);
  doc.setFillColor = (...args) => {
    if (args.length >= 3) {
      const v = luminance(args[0], args[1], args[2]) >= FILL_WHITE_THRESHOLD ? 255 : 0;
      return origSetFillColor(v, v, v);
    }
    return origSetFillColor(...args);
  };

  // 文字は薄色なら白、それ以外は黒
  const origSetTextColor = doc.setTextColor.bind(doc);
  doc.setTextColor = (...args) => {
    if (args.length >= 3) {
      const v = luminance(args[0], args[1], args[2]) >= TEXT_WHITE_THRESHOLD ? 255 : 0;
      return origSetTextColor(v, v, v);
    }
    return origSetTextColor(...args);
  };

  doc.__monochromeApplied = true;
  return doc;
}

/**
 * Canvasに描画済みの画像を2値化する。
 * 枠線やアイコンなどの細線が消えないよう、閾値を高め(200)に設定。
 * @param {HTMLCanvasElement} canvas
 */
export function grayscaleCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  if (!width || !height) return;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = luminance(data[i], data[i + 1], data[i + 2]);
    const v = lum >= FILL_WHITE_THRESHOLD ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
  ctx.putImageData(imageData, 0, 0);
}