// バックアップ対象エンティティ名のリスト
// Userは読み取りのみ（復元時はスキップ: プラットフォーム管理でアプリ側から作成不可）
export const BACKUP_ENTITY_NAMES = [
  "Event", "Position", "Staff", "EmergencyContact", "SharedFile",
  "PositionType", "PositionTypeOverride", "PositionPreset", "PositionMapPin",
  "PositionSideSettings", "MeetingSheet", "MeetingSheetTemplate", "SetlistItem",
  "Venue", "SeatingMap", "PositionBackup", "OperationLog", "ViewLog",
  "AccessLog", "InteractionLog", "EditingPresence", "UserNotification",
  "ApprovalRequest", "AppConfig", "ConcertInfo", "Device", "EventRecord",
  "User"
];

// 復元時にスキップするエンティティ
export const RESTORE_SKIP_ENTITIES = ["User", "BackupArchive"];

// イベントIDで絞り込めるエンティティ（event_idフィールドを持つ）
export const EVENT_SCOPED_ENTITIES = new Set([
  "Position", "Staff", "EmergencyContact", "SharedFile",
  "PositionTypeOverride", "MeetingSheet", "SetlistItem",
  "PositionBackup", "EditingPresence", "EventRecord"
]);

// 全レコードをページネーションで取得
export async function collectAllRecords(base44, entityName) {
  const entity = base44.asServiceRole.entities[entityName];
  if (!entity) return [];
  const all = [];
  let cursor = undefined;
  do {
    const opts = { limit: 200, ...(cursor ? { cursor } : {}) };
    let page;
    try {
      page = await entity.filter({}, opts);
    } catch (e) {
      // User等はcursor形式非対応の可能性があるためlistにフォールバック
      try {
        page = await entity.list({ limit: 500 });
      } catch (e2) {
        break;
      }
      all.push(...(page.items || []));
      break;
    }
    all.push(...(page.items || []));
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
  return all;
}

// レコードから再帰的にファイルURI候補を収集
export function collectFileUris(obj, set) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const item of obj) collectFileUris(item, set);
    return;
  }
  for (const val of Object.values(obj)) {
    if (typeof val === "string") {
      if (isFileUriCandidate(val)) set.add(val);
    } else if (typeof val === "object" && val !== null) {
      collectFileUris(val, set);
    }
  }
}

function isFileUriCandidate(s) {
  if (!s || s.length < 10) return false;
  if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("data:")) return false;
  if (!s.includes("/")) return false;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return false; // 日付形式を除外
  return true;
}

// レコード内のファイルURIを再帰的に置換
export function replaceFileUris(obj, mapping) {
  if (!obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map((item) => replaceFileUris(item, mapping));
  const result = {};
  for (const [key, val] of Object.entries(obj)) {
    if (typeof val === "string" && mapping[val]) {
      result[key] = mapping[val];
    } else if (typeof val === "object" && val !== null) {
      result[key] = replaceFileUris(val, mapping);
    } else {
      result[key] = val;
    }
  }
  return result;
}

export function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    const chunk = bytes.subarray(i, i + 0x8000);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function formatJST() {
  const now = new Date();
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 16).replace("T", " ");
}