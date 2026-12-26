/* ============================================================================
   SAO LƯU & KHÔI PHỤC TIẾN ĐỘ (`src/core/backupManager.js`)
   - Module lá (0 import).
   - Xác thực chặt chẽ trước khi ghi để không bao giờ làm hỏng bản lưu đang có.
   ============================================================================ */

export const BACKUP_FORMAT = 'arena_60s_backup_v1';

function clonePlain(value) {
  return JSON.parse(JSON.stringify(value));
}

export function exportBackupPayload(wordStore, metaProgress) {
  const rawWordSave = (wordStore && wordStore.saveData && typeof wordStore.saveData === 'object')
    ? wordStore.saveData
    : {};
  const rawMeta = (metaProgress && typeof metaProgress === 'object')
    ? metaProgress
    : {};
  return {
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    wordSave: clonePlain(rawWordSave),
    metaSave: clonePlain(rawMeta),
  };
}

export function validateBackupPayload(rawOrObj) {
  let parsed = rawOrObj;
  if (typeof rawOrObj === 'string') {
    const trimmed = rawOrObj.trim();
    if (!trimmed) {
      return { ok: false, errorVi: 'Tệp sao lưu trống.' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (_) {
      return { ok: false, errorVi: 'Tệp sao lưu không hợp lệ hoặc bị hỏng.' };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errorVi: 'Cấu trúc tệp sao lưu không đúng.' };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, errorVi: 'Tệp này không phải bản sao lưu của Tháp Rừng Cổ Ngữ.' };
  }
  if (!parsed.wordSave || typeof parsed.wordSave !== 'object' || Array.isArray(parsed.wordSave)) {
    return { ok: false, errorVi: 'Thiếu dữ liệu học từ trong bản sao lưu.' };
  }
  if (!parsed.wordSave.wordProgress || typeof parsed.wordSave.wordProgress !== 'object' || Array.isArray(parsed.wordSave.wordProgress)) {
    return { ok: false, errorVi: 'Dữ liệu tiến độ từ vựng không hợp lệ.' };
  }
  if (!parsed.metaSave || typeof parsed.metaSave !== 'object' || Array.isArray(parsed.metaSave)) {
    return { ok: false, errorVi: 'Thiếu dữ liệu nhân vật trong bản sao lưu.' };
  }
  const shardsNum = Number(parsed.metaSave.shards);
  if (!Number.isFinite(shardsNum) || shardsNum < 0) {
    return { ok: false, errorVi: 'Số Tinh Thạch trong bản sao lưu không hợp lệ.' };
  }

  return {
    ok: true,
    data: {
      format: BACKUP_FORMAT,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      wordSave: clonePlain(parsed.wordSave),
      metaSave: clonePlain(parsed.metaSave),
    },
  };
}

export function importBackupPayload(rawOrObj, wordStore, saveMetaFn) {
  const checked = validateBackupPayload(rawOrObj);
  if (!checked.ok) {
    return checked;
  }

  const { wordSave, metaSave } = checked.data;
  try {
    if (wordStore && typeof wordStore.importSaveData === 'function') {
      wordStore.importSaveData(wordSave);
    } else if (wordStore && typeof wordStore === 'object') {
      wordStore.saveData = Object.assign({}, wordStore._freshSave ? wordStore._freshSave() : {}, wordSave);
      if (typeof wordStore.save === 'function') wordStore.save();
    }

    const savedMeta = typeof saveMetaFn === 'function' ? saveMetaFn(metaSave) : metaSave;
    const learnedCount = wordStore && typeof wordStore.getLearnedCount === 'function'
      ? wordStore.getLearnedCount()
      : Object.values(wordSave.wordProgress || {}).filter((st) => st && st.learned).length;

    return {
      ok: true,
      summary: {
        learnedCount,
        shards: Math.max(0, Math.floor(Number(savedMeta && savedMeta.shards) || 0)),
        bestFloor: Math.max(0, Math.floor(Number(wordSave.bestFloor) || 0)),
      },
    };
  } catch (_) {
    return { ok: false, errorVi: 'Không thể khôi phục dữ liệu từ tệp này.' };
  }
}

if (typeof window !== 'undefined') {
  window.ArenaBackupManager = {
    BACKUP_FORMAT,
    exportBackupPayload,
    validateBackupPayload,
    importBackupPayload,
  };
}

export default {
  BACKUP_FORMAT,
  exportBackupPayload,
  validateBackupPayload,
  importBackupPayload,
};
