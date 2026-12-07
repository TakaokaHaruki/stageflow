import { secrets } from "base44:runtime";

// バックアップデータのAES-256-GCM暗号化・復号

async function deriveKey() {
  const passphrase = secrets.get("BACKUP_ENCRYPTION_KEY");
  if (!passphrase) throw new Error("BACKUP_ENCRYPTION_KEY not set");

  const encoder = new TextEncoder();
  let keyBytes;

  if (/^[0-9a-fA-F]{64}$/.test(passphrase)) {
    // 64文字の16進数 = 32バイトの鍵を直接使用
    keyBytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      keyBytes[i] = parseInt(passphrase.slice(i * 2, i * 2 + 2), 16);
    }
  } else {
    // PBKDF2で256bit鍵を派生
    const baseKey = await crypto.subtle.importKey(
      "raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveBits"]
    );
    const salt = encoder.encode("crewly-backup-v1");
    const derived = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
      baseKey, 256
    );
    keyBytes = new Uint8Array(derived);
  }

  return crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptData(data) {
  const key = await deriveKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(data)
  );
  // IV + 暗号化データを結合
  const result = new Uint8Array(12 + encrypted.byteLength);
  result.set(iv);
  result.set(new Uint8Array(encrypted), 12);
  return result.buffer;
}

export async function decryptData(encryptedBuffer) {
  const key = await deriveKey();
  const data = new Uint8Array(encryptedBuffer);
  const iv = data.slice(0, 12);
  const ciphertext = data.slice(12);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext
  );
  return new TextDecoder().decode(decrypted);
}