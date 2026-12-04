import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * ブラウザで録音した音声をAudD APIで曲認識する。
 * フロントエンドから file_uri（UploadPrivateFile の戻り値）を受け取り、
 * 署名URLを生成してAudD APIの url パラメータへ渡す。
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { file_uri } = await req.json().catch(() => ({}));
    if (!file_uri) return Response.json({ error: 'file_uri is required' }, { status: 400 });

    const token = secrets.get("AUDD_TOKEN");
    if (!token) return Response.json({ status: 'error', message: 'AUDD_TOKEN not configured' }, { status: 500 });

    // プライベートファイルの署名URLを取得（AudDが直接取得できるよう十分な有効期限を設定）
    const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
      file_uri,
      expires_in: 600,
    });
    if (!signed_url) return Response.json({ status: 'error', message: 'Failed to sign audio URL' }, { status: 500 });

    // AudD APIへ署名URLを渡して認識（音声ファイルを直接POSTする代わりにURL方式を使用）
    const formData = new FormData();
    formData.append('url', signed_url);
    formData.append('api_token', token);

    const auddRes = await fetch('https://api.audd.io/', {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(20000),
    });
    const auddText = await auddRes.text();
    console.log('AudD response status:', auddRes.status, 'body:', auddText);
    const auddData = JSON.parse(auddText);

    if (auddData.status === 'success' && auddData.result) {
      return Response.json({
        status: 'matched',
        title: auddData.result.title || '',
        artist: auddData.result.artist || '',
      });
    }

    // AudD APIエラーの詳細を返す
    if (auddData.status === 'error') {
      const msg = auddData.error?.error_message || auddData.error?.error_code || 'AudD API error';
      return Response.json({ status: 'error', message: msg });
    }

    // 認識できなかった場合
    return Response.json({ status: 'notfound' });
  } catch (error) {
    return Response.json({ status: 'error', message: error.message || 'Recognition failed' }, { status: 500 });
  }
}