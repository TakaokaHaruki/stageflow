import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * ブラウザで録音した音声をAudD APIで曲認識する（ShazamAPI版の代替実装）。
 * フロントエンドから音声データ（base64）を直接受け取り、サーバー側で
 * アップロード・署名を行ってAudDへ送信する。
 * （file_uri を受け取らないことで、他ユーザーのプライベートファイルの不正署名を防止）
 */

const AUDD_ENDPOINT = 'https://api.audd.io/';

// 音声ファイルの最大サイズ（15秒WAV ≈ 2.5MB）
const MAX_AUDIO_BYTES = 5_000_000;
const ALLOWED_EXTENSIONS = ['wav', 'webm', 'mp3', 'm4a', 'ogg', 'oga', 'mp4', 'mpeg'];

// 簡易レート制限（メモリ上、ユーザーIDごと・直近8秒に1回まで）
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

    const apiToken = (secrets.get('AUDD_TOKEN') || '').trim();
    if (!apiToken) {
      return Response.json({ status: 'error', message: 'AUDD_TOKEN not configured' }, { status: 500 });
    }

    // サーバー側で音声をアップロード（ユーザーから受け取ったデータを直接アップロード）
    const audioBlob = new Blob([audioBytes], { type: `audio/${ext === 'wav' ? 'wav' : ext}` });
    const file = new File([audioBlob], filename || `clip.${ext}`, { type: audioBlob.type });
    const { file_uri } = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
    if (!file_uri) return Response.json({ status: 'error', message: 'Failed to upload audio' }, { status: 500 });

    // プライベートファイルの署名URLを取得（AudDが直接取得できる公開HTTPS URL）
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri,
      expires_in: 600,
    });
    if (!signed_url) return Response.json({ status: 'error', message: 'Failed to sign audio URL' }, { status: 500 });

    // URLパラメータ方式でAudDへ認識依頼
    const params = new URLSearchParams();
    params.append('api_token', apiToken);
    params.append('url', signed_url);
    params.append('return', 'apple_music,spotify');

    const auddRes = await fetch(AUDD_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(30000),
    });
    const auddText = await auddRes.text();
    const auddData = JSON.parse(auddText);

    if (auddData.status === 'success' && auddData.result) {
      const title = auddData.result.title || '';
      const artist = auddData.result.artist || '';
      if (title || artist) {
        return Response.json({ status: 'matched', title, artist });
      }
      return Response.json({ status: 'notfound' });
    }

    // AudDエラー
    if (auddData.status === 'error') {
      const msg = auddData.error?.error_message || auddData.error?.message || 'AudD error';
      // 認証失敗・上限到達など再試行不可のエラーは無限リトライしない
      return Response.json({ status: 'error', message: msg });
    }

    return Response.json({ status: 'notfound' });
  } catch (error) {
    return Response.json({ status: 'error', message: error.message || 'Recognition failed' }, { status: 500 });
  }
}