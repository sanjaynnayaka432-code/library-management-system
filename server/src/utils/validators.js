/**
 * Shared server-side input validation and sanitization utilities.
 */

const parsePositiveInt = (val) => {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'boolean' || typeof val === 'object') return null;
  const str = String(val).trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
};

const parsePagination = (page = 1, limit = 20, defaultLimit = 20, maxLimit = 100) => {
  const rawPage = parseInt(page, 10);
  const rawLimit = parseInt(limit, 10);
  const pageNum = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limitNum = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(maxLimit, rawLimit) : defaultLimit;
  const offset = (pageNum - 1) * limitNum;
  return { pageNum, limitNum, offset };
};

const isValidEmail = (email) => {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 150) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
};

const isValidIsbn = (isbn) => {
  if (typeof isbn !== 'string') return false;
  const trimmed = isbn.trim();
  if (trimmed.length < 4 || trimmed.length > 20) return false;
  return /^[A-Za-z0-9-]+$/.test(trimmed);
};

const isValidSafeUrl = (url) => {
  if (url === undefined || url === null || url === '') return true;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === '') return true;
  if (trimmed.length > 1000) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const parseValidDate = (dateStr) => {
  if (dateStr === undefined || dateStr === null || dateStr === '') return null;
  if (typeof dateStr !== 'string') return undefined; // explicitly invalid type
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(trimmed)) return undefined;
  const datePart = trimmed.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return undefined;
  }
  return datePart;
};

module.exports = {
  parsePositiveInt,
  parsePagination,
  isValidEmail,
  isValidIsbn,
  isValidSafeUrl,
  parseValidDate
};
