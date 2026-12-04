export function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let size = Number(bytes);
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i += 1;
  }
  return `${size.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function generateSpaceCode(spaceName = 'SPACE') {
  const prefix = spaceName
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'STSP';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${suffix}`;
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

export function validateUsername(username) {
  return /^[a-zA-Z0-9_]{3,30}$/.test(String(username).trim());
}

export function getInitials(name = 'U') {
  return String(name)
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'U';
}

export function isBrowserPreviewable(mimeType = '', fileName = '') {
  const lower = fileName.toLowerCase();
  if (
    mimeType === 'application/pdf' ||
    lower.endsWith('.pdf') ||
    mimeType.startsWith('image/') ||
    mimeType.startsWith('text/') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.json')
  ) {
    return true;
  }
  return false;
}

export function isPresentationFile(mimeType = '', fileName = '') {
  const lower = fileName.toLowerCase();
  return (
    /\.(pptx?)$/.test(lower) ||
    mimeType.includes('presentationml') ||
    mimeType.includes('ms-powerpoint')
  );
}

export function isOfficeDocument(mimeType = '', fileName = '') {
  const lower = fileName.toLowerCase();
  return (
    /\.(docx?|pptx?|xlsx?)$/.test(lower) ||
    mimeType.includes('wordprocessingml') ||
    mimeType.includes('presentationml') ||
    mimeType.includes('msword') ||
    mimeType.includes('ms-powerpoint')
  );
}

export function getFileCategory(resource) {
  if (resource.resource_type === 'link') return 'Link';
  const name = (resource.file_name || '').toLowerCase();
  const mime = resource.mime_type || '';
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'PDF';
  if (name.endsWith('.doc') || name.endsWith('.docx')) return 'Document';
  if (name.endsWith('.ppt') || name.endsWith('.pptx')) return 'Presentation';
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/.test(name)) return 'Image';
  if (mime.startsWith('text/') || /\.(txt|md|csv)$/.test(name)) return 'Text';
  return 'File';
}
