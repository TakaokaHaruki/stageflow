import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * ブラウザで録音した音声をShazamAPIサービス（shazam-api.com）で曲認識する。
 * フロントエンドから音声データ（base64）を直接受け取り、サーバー側で
 * アップロード・署名を行ってShazamAPIへ送信する。
 * （file_uri を受け取らないことで、他ユーザーのプライベートファイルの不正署名を防止）
 *
 * ShazamAPI仕様:
 *   POST https://shazam-api.com/api/v2/recognize
 *   Authorization: Bearer <SHAZAM_API_KEY>
 *   body: url=<署名済み音声URL>  (application/x-www-form-urlencoded)
 *   成功時: { status: "success", results: [{ title, artist, ... }] }
 */

const SHAZAM_API_ENDPOINT = 'https://shazam-api.com/api/v2/recognize';

// 音声ファイルの最大サイズ（15秒WAV ≈ 2.5MB）
const MAX_AUDIO_BYTES = 5_000_000;
const ALLOWED_EXTENSIONS = ['wav', 'webm', 'mp3', 'm4a', 'ogg', 'oga', 'mp4', 'mpeg'];

// 簡易レート制限（メモリ上、ユーザーIDごと・直近60秒に1回まで）
const recentCalls = new Map<string, number>();
const RATE_LIMIT_MS = 8_000;

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { audio_base64, filename } = await req.json().catch(() => ({}));
    if (!audio_base64) return Response.json({ error: 'audio_base64 is required' }, { status: 400 });

    // レート制限チェック
    const now = Date.now();
    const last = recentCalls.get(user.id);
    if (last && now - last < RATE_LIMIT_MS) {
      return Response.json({ status: 'error', message: 'レート制限中です。少し待ってから再試行してください。' }, { status: 429 });
    }
    recentCalls.set(user.id, now);

    // base64デコード
    const audioBytes = Uint8Array.from(atob(audio_base64), (c) => c.charCodeAt(0));
    if (audioBytes.length > MAX_AUDIO_BYTES) {
      return Response.json({ status: 'error', message: '音声ファイルが大きすぎます' }, { status: 400 });
    }

    // 拡張子の検証
    const ext = (filename || 'clip.wav').split('.').pop()?.toLowerCase() || 'wav';
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return Response.json({ status: 'error', message: '音声ファイルのみ利用可能です' }, { status: 400 });
    }

    const apiKey = (secrets.get('SHAZAM_API_KEY') || '').trim();
    if (!apiKey) {
      return Response.json({ status: 'error', message: 'SHAZAM_API_KEY not configured' }, { status: 500 });
    }

    // サーバー側で音声をアップロード（ユーザーから受け取ったデータを直接アップロード）
    const audioBlob = new Blob([audioBytes], { type: `audio/${ext === 'wav' ? 'wav' : ext}` });
    const file = new File([audioBlob], filename || `clip.${ext}`, { type: audioBlob.type });
    const { file_uri } = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
    if (!file_uri) return Response.json({ status: 'error', message: 'Failed to upload audio' }, { status: 500 });

    // プライベートファイルの署名URLを取得（ShazamAPIが直接取得できる公開HTTPS URL）
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri,
      expires_in: 600,
    });
    if (!signed_url) return Response.json({ status: 'error', message: 'Failed to sign audio URL' });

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
      return Response.json({ status: 'error', message: `ShazamAPI returned invalid JSON (HTTP ${shazamRes.status})` });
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
    return Response.json({ status: 'error', message: error.message || 'Recognition failed' });
  }
}