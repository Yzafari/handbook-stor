const CATEGORIES = new Set([
  'TECHNICAL_REPORTS',
  'ENGINEERING_CALCULATIONS',
  'FIELD_EXPERIENCE',
  'SAFETY_NOTES',
  'IDEAS_REMINDERS',
]);

function isOptionalString(value, maxLength) {
  return value === undefined || value === null || (typeof value === 'string' && value.length <= maxLength);
}

function validAttachment(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  if (typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 100) return false;
  if (item.kind !== 'image' && item.kind !== 'file') return false;
  if (typeof item.url !== 'string' || item.url.trim().length < 1 || item.url.length > 500) return false;
  if (item.name !== undefined && (typeof item.name !== 'string' || item.name.length > 255)) return false;
  if (item.mimeType !== undefined && (typeof item.mimeType !== 'string' || item.mimeType.length > 120)) return false;
  if (item.caption !== undefined && (typeof item.caption !== 'string' || item.caption.length > 2000)) return false;
  return true;
}

function validOptionalFields(payload) {
  // Every new field is optional so notes created by older app versions stay valid.
  if (payload.category !== undefined && !CATEGORIES.has(payload.category)) return false;
  if (payload.pinned !== undefined && typeof payload.pinned !== 'boolean') return false;
  if (!isOptionalString(payload.createdAt, 40)) return false;
  if (!isOptionalString(payload.projectId, 128)) return false;
  if (payload.attachments !== undefined) {
    if (!Array.isArray(payload.attachments) || payload.attachments.length > 30) return false;
    if (!payload.attachments.every(validAttachment)) return false;
  }
  return true;
}

export default {
  NotebookEntry(payload) {
    return Boolean(payload && typeof payload === 'object' && !Array.isArray(payload)
      && typeof payload.title === 'string' && payload.title.trim().length >= 1 && payload.title.length <= 120
      && typeof payload.body === 'string' && payload.body.length <= 100000
      && validOptionalFields(payload));
  },
};
