import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

/**
 * ブラウザで録音した音声をACRCloud Identification APIで曲認識する。
 * フロントエンドから file_uri（UploadPrivateFile の戻り値）を受け取り、
 * 署名URL経由で音声バイナリを取得してACRCloudへ送信する。
 */

const ACR_HTTP_METHOD = 'POST';
const ACR_HTTP_URI = '/v1/identify';
const ACR_DATA_TYPE = 'audio';
const ACR_SIGNATURE_VERSION = '1';

/** HMAC-SHA1 を計算して base64 エンコードした署名を返す */
async function computeSignature(accessSecret: string, stringToSign: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(accessSecret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(stringToSign));
  const bytes = new Uint8Array(sigBuf);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { file_uri } = await req.json().catch(() => ({}));
    if (!file_uri) return Response.json({ error: 'file_uri is required' }, { status: 400 });

    const accessKey = secrets.get('ACR_CLOUD_ACCESS_KEY');
    const accessSecret = secrets.get('ACR_CLOUD_ACCESS_SECRET');
    const host = secrets.get('ACR_CLOUD_HOST') || 'identify-eu-west-1.acrcloud.com';
    if (!accessKey || !accessSecret) {
      return Response.json({ status: 'error', message: 'ACR_CLOUD_ACCESS_KEY or ACR_CLOUD_ACCESS_SECRET not configured' }, { status: 500 });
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
    const sampleBytes = audioBuf.byteLength;
    if (sampleBytes === 0) {
      return Response.json({ status: 'error', message: 'Audio sample is empty' }, { status: 400 });
    }

    // ACRCloud署名を計算
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const stringToSign = [
      ACR_HTTP_METHOD,
      ACR_HTTP_URI,
      accessKey,
      ACR_DATA_TYPE,
      ACR_SIGNATURE_VERSION,
      timestamp,
    ].join('\n');
    const signature = await computeSignature(accessSecret, stringToSign);

    // multipart/form-data を構築してACRCloudへPOST
    const formData = new FormData();
    formData.append('access_key', accessKey);
    formData.append('sample_bytes', sampleBytes.toString());
    formData.append('timestamp', timestamp);
    formData.append('signature', signature);
    formData.append('data_type', ACR_DATA_TYPE);
    formData.append('signature_version', ACR_SIGNATURE_VERSION);
    formData.append('sample', new Blob([audioBuf], { type: 'audio/webm' }), 'clip.webm');

    const acrUrl = `https://${host}${ACR_HTTP_URI}`;
    const acrRes = await fetch(acrUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(20000),
    });
    const acrText = await acrRes.text();
    console.log('ACRCloud response status:', acrRes.status, 'body:', acrText);
    const acrData = JSON.parse(acrText);

    if (acrData.status && acrData.status.code === 0 && acrData.metadata?.music?.length) {
      const track = acrData.metadata.music[0];
      const title = track.title || '';
      const artist = Array.isArray(track.artists) && track.artists.length
        ? track.artists.map((a) => a.name).join(', ')
        : '';
      return Response.json({ status: 'matched', title, artist });
    }

    // ACRCloudエラー
    if (acrData.status && acrData.status.code !== 0 && acrData.status.code !== 1001) {
      const msg = acrData.status.msg || `ACRCloud error (code ${acrData.status.code})`;
      // 認証失敗・上限到達など再試行不可のエラー
      if (/limit|authorization|auth|quota|balance|credit/i.test(msg)) {
        return Response.json({ status: 'error', message: msg });
      }
      return Response.json({ status: 'error', message: msg });
    }

    // 認識できなかった場合（code 1001 = no result）
    return Response.json({ status: 'notfound' });
  } catch (error) {
    return Response.json({ status: 'error', message: error.message || 'Recognition failed' }, { status: 500 });
  }
}