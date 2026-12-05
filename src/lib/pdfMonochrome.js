/**
 * PDFのモノクロ（グレースケール）出力を有効にする共通ユーティリティ。
 * jsPDFの色設定メソッド（setFillColor / setDrawColor / setTextColor）を
 * ラップし、RGB指定をすべて輝度値に変換する。
 * 画像（addImage）は呼び出し側でグレースケール化したdata URIを渡す前提。
 */

function toGray(r, g, b) {
  const R = Number(r) || 0;
  const G = Number(g) || 0;
  const B = Number(b) || 0;
  return Math.round(0.299 * R + 0.587 * G + 0.114 * B);
}

/**
 * jsPDFドキュメントの色メソッドをグレースケール変換でラップする。
 * 既にラップ済みの場合は何もしない（二重ラップ防止）。
 * @param {object} doc jsPDFインスタンス
 */
export function applyMonochrome(doc) {
  if (!doc || doc.__monochromeApplied) return doc;

  const wrapColorFn = (orig) => (...args) => {
    if (args.length >= 3) {
      const g = toGray(args[0], args[1], args[2]);
      return orig(g, g, g);
    }
    return orig(...args);
  };

  doc.setFillColor = wrapColorFn(doc.setFillColor.bind(doc));
  doc.setDrawColor = wrapColorFn(doc.setDrawColor.bind(doc));
  doc.setTextColor = wrapColorFn(doc.setTextColor.bind(doc));
  doc.__monochromeApplied = true;
  return doc;
}

/**
 * Canvasに描画済みの画像をグレースケールに変換する。
 * @param {HTMLCanvasElement} canvas
 */
export function grayscaleCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas;
  if (!width || !height) return;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const g = toGray(data[i], data[i + 1], data[i + 2]);
    data[i] = g;
    data[i + 1] = g;
    data[i + 2] = g;
  }
  ctx.putImageData(imageData, 0, 0);
}