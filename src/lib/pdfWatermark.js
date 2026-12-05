// 全PDFの右下に薄いロゴウォーターマークと「Supported by Takaoka」を描画する共通モジュール。
// 各PDF生成関数で全ページ描画完了後に applyWatermarkToAllPages(doc) を呼ぶ。

const LOGO_URL = "https://base44.app/api/apps/6a04d375dd2d16805b295b5a/files/mp/public/6a04d375dd2d16805b295b5a/d7e2f908adce0f4fa31f27d7e6ecb43b_crewly-logo.png";

let cachedLogo = null;      // { dataUri, w, h }
let cachedLogoMono = null;  // モノクロ版

function loadLogoImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("logo load failed"));
    img.src = url;
  });
}

const THRESHOLD = 200;

function toBinary(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum >= THRESHOLD ? 255 : 0;
}

async function loadLogo({ monochrome = false } = {}) {
  if (monochrome) {
    if (cachedLogoMono) return cachedLogoMono;
    if (!cachedLogo) await loadLogo();
    if (!cachedLogo) return null;
    const img = await loadLogoImage(cachedLogo.dataUri);
    const { w, h } = cachedLogo;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = toBinary(data[i], data[i + 1], data[i + 2]);
      data[i] = v; data[i + 1] = v; data[i + 2] = v;
    }
    ctx.putImageData(imageData, 0, 0);
    cachedLogoMono = { dataUri: canvas.toDataURL("image/png"), w, h };
    return cachedLogoMono;
  }
  if (cachedLogo) return cachedLogo;
  try {
    const img = await loadLogoImage(LOGO_URL);
    const w = img.naturalWidth || 400;
    const h = img.naturalHeight || 120;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    cachedLogo = { dataUri: canvas.toDataURL("image/png"), w, h };
  } catch (e) {
    cachedLogo = null;
  }
  return cachedLogo;
}

const CREATOR_TEXT = "Supported by Takaoka";
const FOOTER_TEXT = "機密・個人情報を含みます。取り扱い注意。発行: Crewly System By Takaoka";

// 現在のページにフッター文言を描画（左下・小文字）
function drawFooterOnPage(doc, pageW, pageH) {
  const margin = 6;
  const font = 6;
  const bottomY = pageH - margin;
  const textY = bottomY - 0.3 * (font * 0.3528);
  try {
    doc.setFont("NotoSansJP", "normal");
    doc.setFontSize(font);
    doc.setTextColor(120, 120, 120);
    doc.text(FOOTER_TEXT, margin, textY);
  } catch (e) { /* noop */ }
}

// 現在のページにウォーターマークを描画
function drawWatermarkOnPage(doc, logo, pageW, pageH) {
  const margin = 6;
  const logoW = 26; // mm
  const textFont = 5.5;
  const textGap = 0.2; // mm — ロゴと文字の間隔をかなり詰める
  const F = textFont * 0.3528; // pt→mm
  const textH = F; // 1行の高さ

  const bottomY = pageH - margin;
  const textY = bottomY - 0.3 * F; // ベースライン
  const textTopY = bottomY - textH;
  const logoBottomY = textTopY - textGap;
  const rightX = pageW - margin;
  const centerX = rightX - logoW / 2;

  // 本文の可読性を損なわない範囲でやや濃く描画（GStateで不透明度を調整）
  try {
    doc.setGState(new doc.GState({ opacity: 0.22 }));
  } catch (e) {
    /* GState未対応時はそのまま描画 */
  }

  if (logo) {
    const logoH_mm = logoW * (logo.h / logo.w);
    doc.addImage(logo.dataUri, "PNG", rightX - logoW, logoBottomY - logoH_mm, logoW, logoH_mm);
  }

  // ロゴのすぐ下に「Supported by Takaoka」を中央揃え
  doc.setFont("NotoSansJP", "normal");
  doc.setFontSize(textFont);
  doc.setTextColor(100, 100, 100);
  doc.text(CREATOR_TEXT, centerX, textY, { align: "center" });

  // 不透明度を元に戻す
  try {
    doc.setGState(new doc.GState({ opacity: 1 }));
  } catch (e) { /* noop */ }
}

// 全ページにウォーターマークを適用（保存・出力の直前に呼ぶ）
// ウォーターマーク描画の失敗がPDF生成自体を壊さないよう、全体をtry/catchで保護する。
export async function applyWatermarkToAllPages(doc, { monochrome = false } = {}) {
  try {
    const logo = await loadLogo({ monochrome });
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      try {
        doc.setPage(i);
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        drawFooterOnPage(doc, pageW, pageH);
        drawWatermarkOnPage(doc, logo, pageW, pageH);
      } catch (e) { /* 1ページ分の描画失敗は無視して次ページへ */ }
    }
  } catch (e) { /* ウォーターマーク全体の失敗はPDF生成に影響させない */ }
}