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

// ファイルURIを保持する既知フィールドの定義
// 直接ファイルURIの配列を格納するフィールド
const FILE_URI_ARRAY_FIELDS = {
  EventRecord: ["photo_uris"],
};

// {type: "file"|"url", url} 形式のリソース配列（type==="file"時のみurlがファイルURI）
const FILE_URI_RESOURCE_FIELDS = {
  PositionType: ["resources"],
  PositionTypeOverride: ["resources"],
};

// レコードから既知フィールドのファイルURIのみ収集
export function collectFileUris(entityName, record, set) {
  if (!record || typeof record !== "object") return;

  for (const field of FILE_URI_ARRAY_FIELDS[entityName] || []) {
    const val = record[field];
    if (Array.isArray(val)) {
      for (const uri of val) {
        if (typeof uri === "string" && uri.trim()) set.add(uri);
      }
    }
  }

  for (const field of FILE_URI_RESOURCE_FIELDS[entityName] || []) {
    const val = record[field];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === "object" && item.type === "file" && typeof item.url === "string" && item.url.trim()) {
          set.add(item.url);
        }
      }
    }
  }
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