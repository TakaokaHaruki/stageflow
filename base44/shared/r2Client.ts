import { secrets } from "base44:runtime";

// Cloudflare R2 S3互換APIクライアント（SigV4署名）

const R2_SERVICE = "s3";
const R2_REGION = "auto";

function getConfig() {
  const accountId = secrets.get("R2_ACCOUNT_ID");
  const accessKey = secrets.get("R2_ACCESS_KEY_ID");
  const secretKey = secrets.get("R2_SECRET_ACCESS_KEY");
  const bucket = secrets.get("R2_BUCKET_NAME");
  if (!accountId || !accessKey || !secretKey || !bucket) {
    throw new Error("R2 secrets not configured (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME)");
  }
  return { accountId, accessKey, secretKey, bucket };
}

function endpoint(accountId) {
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

async function sha256Hex(data) {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(key, data) {
  const keyBytes = key instanceof Uint8Array ? key : new Uint8Array(key);
  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(data));
}

function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function amzDate(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function dateStamp(date) {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

function uriEncodePath(path) {
  return path.split("/").map((seg) => encodeURIComponent(seg)).join("/");
}

async function signAndFetch(method, path, query, body, contentType) {
  const { accountId, accessKey, secretKey, bucket } = getConfig();
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const fullPath = `/${bucket}${path}`;
  const url = `https://${host}${fullPath}${query ? "?" + query : ""}`;

  const date = new Date();
  const amz = amzDate(date);
  const ds = dateStamp(date);
  const payloadHash = await sha256Hex(body || "");

  const headers = {
    "host": host,
    "x-amz-date": amz,
    "x-amz-content-sha256": payloadHash,
  };
  if (contentType) headers["content-type"] = contentType;

  // Canonical headers (sorted, lowercase)
  const headerKeys = Object.keys(headers).sort();
  const canonicalHeaders = headerKeys.map((k) => `${k}:${headers[k].trim()}\n`).join("");
  const signedHeaders = headerKeys.join(";");

  // Canonical query string (sorted)
  let canonicalQuery = "";
  if (query) {
    const params = query.split("&").map((p) => {
      const [k, v] = p.split("=");
      return [k, v || ""];
    }).sort((a, b) => a[0].localeCompare(b[0]));
    canonicalQuery = params.map(([k, v]) => `${k}=${v}`).join("&");
  }

  const canonicalUri = uriEncodePath(fullPath);
  const canonicalRequest = `${method}\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

  const credentialScope = `${ds}/${R2_REGION}/${R2_SERVICE}/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amz}\n${credentialScope}\n${await sha256Hex(canonicalRequest)}`;

  const kDate = await hmacSha256(new TextEncoder().encode("AWS4" + secretKey), ds);
  const kRegion = await hmacSha256(kDate, R2_REGION);
  const kService = await hmacSha256(kRegion, R2_SERVICE);
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  headers["Authorization"] = authHeader;

  const res = await fetch(url, {
    method,
    headers,
    body: body || undefined,
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`R2 ${method} failed: ${res.status} ${text.slice(0, 500)}`);
  }
  return res;
}

export async function putObject(key, data, contentType) {
  await signAndFetch("PUT", `/${key}`, "", data, contentType || "application/octet-stream");
}

export async function getObject(key) {
  const res = await signAndFetch("GET", `/${key}`, "", "", undefined);
  return res.arrayBuffer();
}

export async function deleteObject(key) {
  try {
    await signAndFetch("DELETE", `/${key}`, "", "", undefined);
  } catch (e) {
    // 404は無視（既に削除済み）
    if (!String(e.message).includes("404")) throw e;
  }
}