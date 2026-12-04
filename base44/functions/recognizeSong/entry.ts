import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * ブラウザで録音した音声をAudD APIで曲認識する。
 * フロントエンドから file_uri（UploadPrivateFile の戻り値）を受け取り、
 * 署名URL経由で音声バイナリを取得してAudDへ送信する。
 */

const AUDD_ENDPOINT = 'https://api.audd.io/';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { file_uri } = await req.json().catch(() => ({}));
    if (!file_uri) return Response.json({ error: 'file_uri is required' }, { status: 400 });

    const apiToken = (secrets.get('AUDD_TOKEN') || '').trim();
    if (!apiToken) {
      return Response.json({ status: 'error', message: 'AUDD_TOKEN not configured' }, { status: 500 });
    }

    // プライベートファイルの署名URLを取得
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri,
      expires_in: 600,
    });
    if (!signed_url) return Response.json({ status: 'error', message: 'Failed to sign audio URL' }, { status: 500 });

    // 署名URLから音声バイナリを取得
    const audioRes = await fetch(signed_url, { signal: AbortSignal.timeout(20000) });
    if (!audioRes.ok) {
      return Response.json({ status: 'error', message: `Failed to fetch audio: ${audioRes.status}` }, { status: 500 });
    }
    const audioBuf = await audioRes.arrayBuffer();
    if (audioBuf.byteLength === 0) {
      return Response.json({ status: 'error', message: 'Audio sample is empty' }, { status: 400 });
    }

    // multipart/form-data を構築してAudDへPOST
    const formData = new FormData();
    formData.append('api_token', apiToken);
    formData.append('audio', new Blob([audioBuf], { type: 'audio/webm' }), 'clip.webm');
    formData.append('return', 'apple_music,spotify');

    const auddRes = await fetch(AUDD_ENDPOINT, {
      method: 'POST',
      body: formData,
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
      if (/limit|authorization|auth|quota|balance|credit|token/i.test(msg)) {
        return Response.json({ status: 'error', message: msg });
      }
      // それ以外は認識失敗扱い
      return Response.json({ status: 'error', message: msg });
    }

    return Response.json({ status: 'notfound' });
  } catch (error) {
    return Response.json({ status: 'error', message: error.message || 'Recognition failed' }, { status: 500 });
  }
}