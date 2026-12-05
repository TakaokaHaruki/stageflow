/**
 * PDFのモノクロ（2値白黒）出力を有効にする共通ユーティリティ。
 * jsPDFの色設定メソッド（setFillColor / setDrawColor / setTextColor）を
 * ラップし、用途ごとに2値化の閾値を変えて構造（枠線・文字）が消えないようにする。
 *
 * - setDrawColor (枠線): ほぼ白(>=240)以外は黒に変換 → 枠線が必ず見える
 * - setTextColor (文字): 薄色(>=200)は白、それ以外は黒 → 文字が必ず読める
 * - setFillColor (背景): 薄色(>=200)は白、濃色は黒 → インクを抑えつつ濃背景を保持
 * 画像（addImage）は呼び出し側で2値化したdata URIを渡す前提。
 */

const DRAW_WHITE_THRESHOLD = 240; // 枠線: これより暗い色はすべて黒
const TEXT_WHITE_THRESHOLD = 200; // 文字: これより明るい色は白（暗背景上の薄文字用）
const FILL_WHITE_THRESHOLD = 200; // 背景: これより明るい色は白（インク軽減）

function luminance(r, g, b) {
  const R = Number(r) || 0;
  const G = Number(g) || 0;
  const B = Number(b) || 0;
  return 0.299 * R + 0.587 * G + 0.114 * B;
}

function toBinaryDraw(r, g, b) {
  return luminance(r, g, b) >= DRAW_WHITE_THRESHOLD ? 255 : 0;
}

function toBinaryText(r, g, b) {
  return luminance(r, g, b) >= TEXT_WHITE_THRESHOLD ? 255 : 0;
}

function toBinaryFill(r, g, b) {
  return luminance(r, g, b) >= FILL_WHITE_THRESHOLD ? 255 : 0;
}

/**
 * jsPDFドキュメントの色メソッドを2値化変換でラップする。
 * 既にラップ済みの場合は何もしない（二重ラップ防止）。
 * @param {object} doc jsPDFインスタンス
 */
export function applyMonochrome(doc) {
  if (!doc || doc.__monochromeApplied) return doc;

  const wrapColorFn = (orig, converter) => (...args) => {
    if (args.length >= 3) {
      const v = converter(args[0], args[1], args[2]);
      return orig(v, v, v);
    }
    return orig(...args);
  };

  doc.setFillColor = wrapColorFn(doc.setFillColor.bind(doc), toBinaryFill);
  doc.setDrawColor = wrapColorFn(doc.setDrawColor.bind(doc), toBinaryDraw);
  doc.setTextColor = wrapColorFn(doc.setTextColor.bind(doc), toBinaryText);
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