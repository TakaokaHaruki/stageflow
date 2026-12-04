import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * ブラウザで録音した音声をShazamAPIサービス（shazam-api.com）で曲認識する。
 * フロントエンドから file_uri（UploadPrivateFile の戻り値）を受け取り、
 * 署名URL経由で音声URLをShazamAPIへ渡して認識する。
 *
 * ShazamAPI仕様:
 *   POST https://shazam-api.com/api/v2/recognize
 *   Authorization: Bearer <SHAZAM_API_KEY>
 *   body: url=<署名済み音声URL>  (application/x-www-form-urlencoded)
 *   成功時: { status: "success", results: [{ title, artist, ... }] }
 */

const SHAZAM_API_ENDPOINT = 'https://shazam-api.com/api/v2/recognize';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { file_uri } = await req.json().catch(() => ({}));
    if (!file_uri) return Response.json({ error: 'file_uri is required' }, { status: 400 });

    const apiKey = (secrets.get('SHAZAM_API_KEY') || '').trim();
    if (!apiKey) {
      return Response.json({ status: 'error', message: 'SHAZAM_API_KEY not configured' }, { status: 500 });
    }

    // プライベートファイルの署名URLを取得（ShazamAPIが直接取得できる公開HTTPS URL）
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri,
      expires_in: 600,
    });
    if (!signed_url) return Response.json({ status: 'error', message: 'Failed to sign audio URL' }, { status: 500 });

    // URLパラメータ方式でShazamAPIへ認識依頼
    const params = new URLSearchParams();
    params.append('url', signed_url);

    const shazamRes = await fetch(SHAZAM_API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
      signal: AbortSignal.timeout(30000),
    });
    const shazamText = await shazamRes.text();
    let shazamData;
    try {
      shazamData = JSON.parse(shazamText);
    } catch {
      return Response.json({ status: 'error', message: `ShazamAPI returned invalid JSON (HTTP ${shazamRes.status})` }, { status: 502 });
    }

    // 成功レスポンス: { status: "success", results: [...] }
    if (shazamData.status === 'success' && Array.isArray(shazamData.results) && shazamData.results.length > 0) {
      const hit = shazamData.results[0];
      const title = hit.title || '';
      const artist = hit.artist || '';
      if (title || artist) {
        return Response.json({ status: 'matched', title, artist });
      }
      return Response.json({ status: 'notfound' });
    }

    // エラーレスポンス
    if (shazamData.status === 'error') {
      const msg = shazamData.error?.message || shazamData.message || 'ShazamAPI error';
      // 認証失敗・上限到達など再試行不可のエラーは無限リトライしない
      return Response.json({ status: 'error', message: msg });
    }

    // 成功だが結果なし
    if (shazamData.status === 'success' && (!shazamData.results || shazamData.results.length === 0)) {
      return Response.json({ status: 'notfound' });
    }

    // HTTPエラー
    if (!shazamRes.ok) {
      const msg = shazamData.error?.message || shazamData.message || `ShazamAPI HTTP ${shazamRes.status}`;
      return Response.json({ status: 'error', message: msg });
    }

    return Response.json({ status: 'notfound' });
  } catch (error) {
    return Response.json({ status: 'error', message: error.message || 'Recognition failed' }, { status: 500 });
  }
}