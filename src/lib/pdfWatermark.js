// 全PDFの右下に薄いロゴウォーターマークと「Created by Takaoka」を描画する共通モジュール。
// 各PDF生成関数で全ページ描画完了後に applyWatermarkToAllPages(doc) を呼ぶ。

const LOGO_URL = "https://base44.app/api/apps/6a04d375dd2d16805b295b5a/files/mp/public/6a04d375dd2d16805b295b5a/d7e2f908adce0f4fa31f27d7e6ecb43b_crewly-logo.png";

let cachedLogo = null; // { dataUri, w, h }

function loadLogoImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("logo load failed"));
    img.src = url;
  });
}

async function loadLogo() {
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

const CREATOR_TEXT = "Created by Takaoka";

// 現在のページにウォーターマークを描画
function drawWatermarkOnPage(doc, logo, pageW, pageH) {
  const margin = 6;
  const logoW = 26; // mm
  const textFont = 5.5;
  const textGap = 1.2;
  const textH = textFont * 0.3528 * 1.3; // pt→mm換算 (pt*0.3528) 行高

  const blockH = (logo ? logoW * (logo.h / logo.w) : 0) + textGap + textH;
  const bottomY = pageH - margin;
  const logoBottomY = bottomY - textH;
  const textY = bottomY - textFont * 0.3528 * 0.3;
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

  // ロゴの下に「Created by Takaoka」を中央揃え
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
export async function applyWatermarkToAllPages(doc) {
  try {
    const logo = await loadLogo();
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      try {
        doc.setPage(i);
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        drawWatermarkOnPage(doc, logo, pageW, pageH);
      } catch (e) { /* 1ページ分の描画失敗は無視して次ページへ */ }
    }
  } catch (e) { /* ウォーターマーク全体の失敗はPDF生成に影響させない */ }
}