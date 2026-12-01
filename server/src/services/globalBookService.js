const { query } = require('../config/db');
const { isValidSafeUrl } = require('../utils/validators');

const EXTERNAL_TIMEOUT_MS = 5000;
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DETAIL_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_CACHE_ENTRIES = 300;

const searchCache = new Map();
const detailCache = new Map();
const inflightRequests = new Map();

const LANGUAGE_MAP = {
  en: 'English',
  eng: 'English',
  hi: 'Hindi',
  hin: 'Hindi',
  kn: 'Kannada',
  kan: 'Kannada',
  te: 'Telugu',
  tel: 'Telugu',
  ta: 'Tamil',
  tam: 'Tamil',
  ml: 'Malayalam',
  mal: 'Malayalam',
  mr: 'Marathi',
  mar: 'Marathi',
  bn: 'Bengali',
  ben: 'Bengali',
  fr: 'French',
  fre: 'French',
  de: 'German',
  ger: 'German',
  es: 'Spanish',
  spa: 'Spanish',
  ja: 'Japanese',
  jpn: 'Japanese'
};

const normalizeLanguage = (lang) => {
  if (!lang) return 'English';
  const raw = String(Array.isArray(lang) ? lang[0] : lang).trim().toLowerCase();
  return LANGUAGE_MAP[raw] || (raw.length <= 3 ? raw.toUpperCase() : raw.charAt(0).toUpperCase() + raw.slice(1));
};

const normalizeIsbn = (val) => {
  if (!val) return '';
  return String(val).replace(/[^0-9Xx]/g, '').toUpperCase();
};

const normalizeTextKey = (str) => {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const extractYear = (dateStr) => {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? parseInt(match[1], 10) : null;
};

const setBoundedCache = (cache, key, value, ttlMs) => {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
};

const getBoundedCache = (cache, key) => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
};

/**
 * Fetch JSON with strict timeout and graceful failure
 */
const fetchWithTimeout = async (url, headers = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXTERNAL_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LibXVerse-SmartLibrary/1.0',
        ...headers
      }
    });
    if (!res.ok) {
      const err = new Error(`External API responded with HTTP ${res.status}`);
      err.statusCode = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Deduplicate concurrent identical async work
 */
const runCoalesced = async (key, fn) => {
  if (inflightRequests.has(key)) {
    return inflightRequests.get(key);
  }
  const promise = (async () => {
    try {
      return await fn();
    } finally {
      inflightRequests.delete(key);
    }
  })();
  inflightRequests.set(key, promise);
  return promise;
};

/**
 * Map a Google Books volume JSON object into unified LibXVerse book structure
 */
const mapGoogleVolume = (item) => {
  const info = item.volumeInfo || {};
  const access = item.accessInfo || {};
  const identifiers = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];

  const isbn13 = identifiers.find((i) => i.type === 'ISBN_13')?.identifier || null;
  const isbn10 = identifiers.find((i) => i.type === 'ISBN_10')?.identifier || null;
  const primaryIsbn = isbn13 || isbn10 || null;

  let cover = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null;
  if (cover && cover.startsWith('http://')) {
    cover = cover.replace('http://', 'https://');
  }
  if (cover && !isValidSafeUrl(cover)) cover = null;

  const previewLink = info.previewLink && isValidSafeUrl(info.previewLink) ? info.previewLink : null;
  const infoLink = info.infoLink && isValidSafeUrl(info.infoLink) ? info.infoLink : previewLink;
  const previewAvailable = Boolean(
    previewLink && access.viewability && access.viewability !== 'NO_PAGES'
  );

  return {
    externalId: `google:${item.id}`,
    source: 'Google Books',
    sources: ['Google Books'],
    isLocal: false,
    availableInLibrary: false,
    localBookId: null,
    total_copies: 0,
    available_copies: 0,
    shelf_location: null,
    title: info.title || 'Untitled Volume',
    subtitle: info.subtitle || null,
    author: Array.isArray(info.authors) && info.authors.length > 0 ? info.authors.join(', ') : 'Unknown Author',
    isbn: primaryIsbn,
    isbn10,
    isbn13,
    publisher: info.publisher || null,
    publishedDate: info.publishedDate || null,
    publication_year: extractYear(info.publishedDate),
    description: info.description || null,
    pageCount: info.pageCount || null,
    language: normalizeLanguage(info.language),
    categories: Array.isArray(info.categories) ? info.categories : [],
    category_name: Array.isArray(info.categories) && info.categories.length > 0 ? info.categories[0] : 'General',
    cover_image: cover,
    previewLink,
    infoLink,
    previewAvailable,
    rating_avg: info.averageRating || null,
    rating_count: info.ratingsCount || 0
  };
};

/**
 * Map an Open Library search doc into unified LibXVerse book structure
 */
const mapOpenLibraryDoc = (doc) => {
  const workKey = String(doc.key || '').replace('/works/', '').trim();
  const isbns = Array.isArray(doc.isbn) ? doc.isbn : [];
  const isbn13 = isbns.find((i) => normalizeIsbn(i).length === 13) || null;
  const isbn10 = isbns.find((i) => normalizeIsbn(i).length === 10) || null;
  const primaryIsbn = isbn13 || isbn10 || (isbns[0] || null);

  let cover = null;
  if (doc.cover_i) {
    cover = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
  } else if (primaryIsbn) {
    cover = `https://covers.openlibrary.org/b/isbn/${normalizeIsbn(primaryIsbn)}-L.jpg?default=false`;
  }

  const infoLink = doc.key ? `https://openlibrary.org${doc.key}` : null;
  const previewAvailable = Boolean(
    doc.has_fulltext && (doc.ebook_access === 'public' || doc.ebook_access === 'borrowable')
  );
  const previewLink = previewAvailable ? infoLink : null;

  const pubDate = doc.first_publish_year ? String(doc.first_publish_year) : (Array.isArray(doc.publish_date) ? doc.publish_date[0] : null);
  const subjects = Array.isArray(doc.subject) ? doc.subject.slice(0, 5) : [];

  return {
    externalId: `openlibrary:${workKey || normalizeIsbn(primaryIsbn) || encodeURIComponent(doc.title || 'item')}`,
    source: 'Open Library',
    sources: ['Open Library'],
    isLocal: false,
    availableInLibrary: false,
    localBookId: null,
    total_copies: 0,
    available_copies: 0,
    shelf_location: null,
    title: doc.title || 'Untitled Volume',
    subtitle: doc.subtitle || null,
    author: Array.isArray(doc.author_name) && doc.author_name.length > 0 ? doc.author_name.join(', ') : 'Unknown Author',
    isbn: primaryIsbn,
    isbn10,
    isbn13,
    publisher: Array.isArray(doc.publisher) && doc.publisher.length > 0 ? doc.publisher[0] : null,
    publishedDate: pubDate,
    publication_year: doc.first_publish_year || extractYear(pubDate),
    description: null,
    pageCount: doc.number_of_pages_median || null,
    language: normalizeLanguage(doc.language),
    categories: subjects,
    category_name: subjects[0] || 'General',
    cover_image: cover,
    previewLink,
    infoLink,
    previewAvailable,
    rating_avg: doc.ratings_average ? Number(doc.ratings_average.toFixed(1)) : null,
    rating_count: doc.ratings_count || 0
  };
};

/**
 * Query Google Books API safely
 */
const searchGoogleBooks = async (q, searchType = 'all', maxResults = 20) => {
  const trimmed = q.trim();
  let googleQ = trimmed;

  if (searchType === 'title') googleQ = `intitle:${trimmed}`;
  else if (searchType === 'author') googleQ = `inauthor:${trimmed}`;
  else if (searchType === 'isbn') googleQ = `isbn:${normalizeIsbn(trimmed) || trimmed}`;
  else if (searchType === 'publisher') googleQ = `inpublisher:${trimmed}`;
  else if (searchType === 'subject') googleQ = `subject:${trimmed}`;

  const url = new URL('https://www.googleapis.com/books/v1/volumes');
  url.searchParams.set('q', googleQ);
  url.searchParams.set('maxResults', String(Math.min(40, Math.max(10, maxResults))));
  url.searchParams.set('printType', 'books');
  if (process.env.GOOGLE_BOOKS_API_KEY) {
    url.searchParams.set('key', process.env.GOOGLE_BOOKS_API_KEY);
  }

  const data = await fetchWithTimeout(url.toString());
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map(mapGoogleVolume);
};

/**
 * Query Open Library Search API safely
 */
const searchOpenLibrary = async (q, searchType = 'all', limit = 20) => {
  const trimmed = q.trim();
  const url = new URL('https://openlibrary.org/search.json');

  if (searchType === 'title') url.searchParams.set('title', trimmed);
  else if (searchType === 'author') url.searchParams.set('author', trimmed);
  else if (searchType === 'isbn') url.searchParams.set('isbn', normalizeIsbn(trimmed) || trimmed);
  else if (searchType === 'publisher') url.searchParams.set('publisher', trimmed);
  else if (searchType === 'subject') url.searchParams.set('subject', trimmed);
  else url.searchParams.set('q', trimmed);

  url.searchParams.set('limit', String(Math.min(40, Math.max(10, limit))));
  url.searchParams.set(
    'fields',
    'key,title,subtitle,author_name,isbn,publisher,first_publish_year,publish_date,number_of_pages_median,language,subject,cover_i,has_fulltext,ebook_access,ratings_average,ratings_count'
  );

  const data = await fetchWithTimeout(url.toString());
  const docs = Array.isArray(data.docs) ? data.docs : [];
  return docs.map(mapOpenLibraryDoc);
};

/**
 * Search local MySQL books table
 */
const searchLocalBooks = async (q, searchType = 'all', limit = 30) => {
  const trimmed = q.trim();
  const likeTerm = `%${trimmed}%`;
  const cleanIsbn = normalizeIsbn(trimmed);

  let whereSql = '';
  let params = [];

  if (searchType === 'title') {
    whereSql = 'b.title LIKE ?';
    params = [likeTerm];
  } else if (searchType === 'author') {
    whereSql = 'b.author LIKE ?';
    params = [likeTerm];
  } else if (searchType === 'isbn') {
    whereSql = "REPLACE(REPLACE(b.isbn, '-', ''), ' ', '') LIKE ?";
    params = [`%${cleanIsbn || trimmed}%`];
  } else if (searchType === 'publisher') {
    whereSql = 'b.publisher LIKE ?';
    params = [likeTerm];
  } else if (searchType === 'subject') {
    whereSql = 'c.name LIKE ?';
    params = [likeTerm];
  } else {
    whereSql = '(b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ? OR b.publisher LIKE ? OR c.name LIKE ? OR b.description LIKE ?)';
    params = [likeTerm, likeTerm, likeTerm, likeTerm, likeTerm, likeTerm];
  }

  const [rows] = await query(
    `SELECT 
      b.id, b.title, b.isbn, b.author, b.publisher, b.publication_year,
      b.category_id, c.name as category_name, b.description, b.cover_image,
      b.total_copies, b.available_copies, b.shelf_location, b.language,
      b.book_format, b.pages, b.rating_avg, b.rating_count
     FROM books b
     LEFT JOIN categories c ON b.category_id = c.id
     WHERE ${whereSql}
     ORDER BY b.available_copies DESC, b.rating_avg DESC
     LIMIT ?`,
    [...params, limit]
  );

  return rows.map((b) => {
    const clean = normalizeIsbn(b.isbn);
    return {
      externalId: `local:${b.id}`,
      source: 'LibXVerse Catalog',
      sources: ['LibXVerse Catalog'],
      isLocal: true,
      availableInLibrary: Number(b.available_copies) > 0,
      localBookId: b.id,
      total_copies: b.total_copies,
      available_copies: b.available_copies,
      shelf_location: b.shelf_location,
      title: b.title,
      subtitle: null,
      author: b.author,
      isbn: b.isbn,
      isbn10: clean.length === 10 ? b.isbn : null,
      isbn13: clean.length === 13 ? b.isbn : null,
      publisher: b.publisher,
      publishedDate: b.publication_year ? String(b.publication_year) : null,
      publication_year: b.publication_year,
      description: b.description,
      pageCount: b.pages || null,
      language: b.language || 'English',
      categories: b.category_name ? [b.category_name] : [],
      category_name: b.category_name || 'General',
      cover_image: b.cover_image,
      previewLink: null,
      infoLink: null,
      previewAvailable: false,
      rating_avg: b.rating_avg ? Number(b.rating_avg) : null,
      rating_count: b.rating_count || 0
    };
  });
};

/**
 * Enrich external items with local DB match check (e.g. if local search didn't return them or exact ISBN match exists)
 */
const attachLocalMatches = async (items) => {
  const candidateIsbns = [];
  for (const item of items) {
    if (!item.isLocal) {
      const n13 = normalizeIsbn(item.isbn13);
      const n10 = normalizeIsbn(item.isbn10);
      const n = normalizeIsbn(item.isbn);
      if (n13) candidateIsbns.push(n13);
      if (n10) candidateIsbns.push(n10);
      if (n) candidateIsbns.push(n);
    }
  }

  const uniqueIsbns = [...new Set(candidateIsbns)];
  if (uniqueIsbns.length === 0) return items;

  const placeholders = uniqueIsbns.map(() => '?').join(',');
  const [localMatches] = await query(
    `SELECT id, isbn, total_copies, available_copies, shelf_location
     FROM books
     WHERE UPPER(REPLACE(REPLACE(isbn, '-', ''), ' ', '')) IN (${placeholders})`,
    uniqueIsbns
  );

  if (localMatches.length === 0) return items;

  const matchByIsbn = new Map();
  for (const m of localMatches) {
    matchByIsbn.set(normalizeIsbn(m.isbn), m);
  }

  return items.map((item) => {
    if (item.isLocal) return item;
    const match =
      matchByIsbn.get(normalizeIsbn(item.isbn13)) ||
      matchByIsbn.get(normalizeIsbn(item.isbn10)) ||
      matchByIsbn.get(normalizeIsbn(item.isbn));

    if (!match) return item;
    return {
      ...item,
      isLocal: true,
      availableInLibrary: Number(match.available_copies) > 0,
      localBookId: match.id,
      total_copies: match.total_copies,
      available_copies: match.available_copies,
      shelf_location: match.shelf_location,
      sources: [...new Set(['LibXVerse Catalog', ...(item.sources || [])])]
    };
  });
};

/**
 * Merge and deduplicate books using ISBN and normalized (title + primary author)
 */
const mergeAndDeduplicate = (localBooks, googleBooks, openLibraryBooks) => {
  const combined = [...localBooks, ...googleBooks, ...openLibraryBooks];
  const merged = [];
  const isbnIndex = new Map();
  const titleAuthorIndex = new Map();

  for (const book of combined) {
    const isbns = [normalizeIsbn(book.isbn13), normalizeIsbn(book.isbn10), normalizeIsbn(book.isbn)].filter(Boolean);
    const primaryAuthor = normalizeTextKey((book.author || '').split(',')[0]);
    const normTitle = normalizeTextKey(book.title);
    const titleAuthorKey = normTitle && primaryAuthor ? `${normTitle}::${primaryAuthor}` : '';

    let existingIdx = -1;
    for (const code of isbns) {
      if (isbnIndex.has(code)) {
        existingIdx = isbnIndex.get(code);
        break;
      }
    }
    if (existingIdx === -1 && titleAuthorKey && titleAuthorIndex.has(titleAuthorKey)) {
      existingIdx = titleAuthorIndex.get(titleAuthorKey);
    }

    if (existingIdx !== -1) {
      // Merge complementary metadata into higher-priority existing entry
      const existing = merged[existingIdx];
      existing.sources = [...new Set([...(existing.sources || []), ...(book.sources || [])])];
      if (!existing.cover_image && book.cover_image) existing.cover_image = book.cover_image;
      if (!existing.description && book.description) existing.description = book.description;
      if (!existing.pageCount && book.pageCount) existing.pageCount = book.pageCount;
      if (!existing.publisher && book.publisher) existing.publisher = book.publisher;
      if (!existing.publishedDate && book.publishedDate) existing.publishedDate = book.publishedDate;
      if (!existing.publication_year && book.publication_year) existing.publication_year = book.publication_year;
      if (!existing.isbn10 && book.isbn10) existing.isbn10 = book.isbn10;
      if (!existing.isbn13 && book.isbn13) existing.isbn13 = book.isbn13;
      if (!existing.isbn && book.isbn) existing.isbn = book.isbn;
      if (!existing.previewLink && book.previewLink) {
        existing.previewLink = book.previewLink;
        existing.previewAvailable = existing.previewAvailable || book.previewAvailable;
      }
      if (!existing.infoLink && book.infoLink) existing.infoLink = book.infoLink;
      if ((!existing.categories || existing.categories.length === 0) && book.categories?.length > 0) {
        existing.categories = book.categories;
      }
    } else {
      const newIdx = merged.length;
      merged.push({ ...book });
      for (const code of isbns) {
        if (!isbnIndex.has(code)) isbnIndex.set(code, newIdx);
      }
      if (titleAuthorKey && !titleAuthorIndex.has(titleAuthorKey)) {
        titleAuthorIndex.set(titleAuthorKey, newIdx);
      }
    }
  }

  return merged;
};

/**
 * Global Search orchestrating Local + Google Books + Open Library with cache & coalescing
 */
const globalSearch = async ({ q, searchType = 'all', source = 'all', sortBy = 'relevance' }) => {
  const trimmed = String(q || '').trim();
  const cacheKey = `${trimmed.toLowerCase()}::${searchType}`;

  let aggregated = getBoundedCache(searchCache, cacheKey);

  if (!aggregated) {
    aggregated = await runCoalesced(`search:${cacheKey}`, async () => {
      const [localResult, googleResult, openLibResult] = await Promise.allSettled([
        searchLocalBooks(trimmed, searchType, 30),
        searchGoogleBooks(trimmed, searchType, 20),
        searchOpenLibrary(trimmed, searchType, 20)
      ]);

      const localBooks = localResult.status === 'fulfilled' ? localResult.value : [];
      const googleBooks = googleResult.status === 'fulfilled' ? googleResult.value : [];
      const openLibBooks = openLibResult.status === 'fulfilled' ? openLibResult.value : [];

      const deduped = mergeAndDeduplicate(localBooks, googleBooks, openLibBooks);
      const enriched = await attachLocalMatches(deduped);

      const sourceStatus = {
        local: localResult.status === 'fulfilled' ? 'ok' : 'error',
        googleBooks: googleResult.status === 'fulfilled' ? 'ok' : 'error',
        openLibrary: openLibResult.status === 'fulfilled' ? 'ok' : 'error'
      };

      const payload = {
        books: enriched,
        counts: {
          local: localBooks.length,
          googleBooks: googleBooks.length,
          openLibrary: openLibBooks.length,
          merged: enriched.length
        },
        sourceStatus
      };

      // Only cache if at least one external source succeeded (or local returned data)
      if (sourceStatus.googleBooks === 'ok' || sourceStatus.openLibrary === 'ok') {
        setBoundedCache(searchCache, cacheKey, payload, SEARCH_CACHE_TTL_MS);
      }

      return payload;
    });
  }

  // Apply post-cache filters and sorting dynamically
  let results = [...aggregated.books];

  if (source === 'local') {
    results = results.filter((b) => b.isLocal);
  } else if (source === 'external') {
    results = results.filter((b) => !b.isLocal);
  } else if (source === 'google') {
    results = results.filter((b) => (b.sources || []).includes('Google Books'));
  } else if (source === 'openlibrary') {
    results = results.filter((b) => (b.sources || []).includes('Open Library'));
  } else if (source === 'preview') {
    results = results.filter((b) => b.previewAvailable);
  }

  if (sortBy === 'title_asc') {
    results.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  } else if (sortBy === 'year_desc') {
    results.sort((a, b) => (b.publication_year || 0) - (a.publication_year || 0));
  } else if (sortBy === 'year_asc') {
    results.sort((a, b) => (a.publication_year || 9999) - (b.publication_year || 9999));
  }

  return {
    books: results,
    counts: aggregated.counts,
    sourceStatus: aggregated.sourceStatus
  };
};

/**
 * Fast autocomplete search suggestions combining local catalog + Open Library
 */
const getGlobalSuggestions = async (q) => {
  const trimmed = String(q || '').trim();
  if (trimmed.length < 2) return [];

  const cacheKey = `suggest:${trimmed.toLowerCase()}`;
  const cached = getBoundedCache(searchCache, cacheKey);
  if (cached) return cached;

  const [localRows] = await query(
    `SELECT title, author, isbn FROM books 
     WHERE title LIKE ? OR author LIKE ? 
     ORDER BY available_copies DESC LIMIT 5`,
    [`%${trimmed}%`, `%${trimmed}%`]
  );

  const suggestions = localRows.map((r) => ({
    label: r.title,
    sublabel: r.author,
    source: 'local',
    isbn: r.isbn
  }));

  try {
    const olUrl = new URL('https://openlibrary.org/search.json');
    olUrl.searchParams.set('q', trimmed);
    olUrl.searchParams.set('limit', '5');
    olUrl.searchParams.set('fields', 'title,author_name');
    const olData = await fetchWithTimeout(olUrl.toString());
    const docs = Array.isArray(olData.docs) ? olData.docs : [];
    const seen = new Set(suggestions.map((s) => normalizeTextKey(s.label)));

    for (const d of docs) {
      const title = d.title;
      if (title && !seen.has(normalizeTextKey(title))) {
        seen.add(normalizeTextKey(title));
        suggestions.push({
          label: title,
          sublabel: Array.isArray(d.author_name) ? d.author_name[0] : 'Global Catalog',
          source: 'global'
        });
      }
    }
  } catch {
    // Gracefully return local suggestions if external call fails
  }

  const finalSuggestions = suggestions.slice(0, 8);
  setBoundedCache(searchCache, cacheKey, finalSuggestions, SEARCH_CACHE_TTL_MS);
  return finalSuggestions;
};

/**
 * Fetch detailed metadata for a single external book (`google:<id>` or `openlibrary:<key>`)
 */
const getExternalBookDetails = async (externalId) => {
  const raw = decodeURIComponent(String(externalId || '')).trim();
  const cached = getBoundedCache(detailCache, raw);
  let bookData = cached;

  if (!bookData) {
    if (raw.startsWith('google:')) {
      const volumeId = raw.slice('google:'.length).trim();
      if (!/^[A-Za-z0-9_-]{3,64}$/.test(volumeId)) {
        const err = new Error('Invalid Google Books volume identifier');
        err.statusCode = 400;
        throw err;
      }
      const url = new URL(`https://www.googleapis.com/books/v1/volumes/${volumeId}`);
      if (process.env.GOOGLE_BOOKS_API_KEY) {
        url.searchParams.set('key', process.env.GOOGLE_BOOKS_API_KEY);
      }
      const data = await fetchWithTimeout(url.toString());
      bookData = mapGoogleVolume(data);
    } else if (raw.startsWith('openlibrary:')) {
      const workId = raw.slice('openlibrary:'.length).trim();
      if (!/^[A-Za-z0-9_-]{3,64}$/.test(workId)) {
        const err = new Error('Invalid Open Library identifier');
        err.statusCode = 400;
        throw err;
      }
      const workUrl = `https://openlibrary.org/works/${workId}.json`;
      const workData = await fetchWithTimeout(workUrl);

      let authorsText = 'Unknown Author';
      if (Array.isArray(workData.authors) && workData.authors.length > 0) {
        const authorKeys = workData.authors
          .slice(0, 3)
          .map((a) => a.author?.key)
          .filter(Boolean);
        const authorResults = await Promise.allSettled(
          authorKeys.map((k) => fetchWithTimeout(`https://openlibrary.org${k}.json`))
        );
        const names = authorResults
          .filter((r) => r.status === 'fulfilled' && r.value?.name)
          .map((r) => r.value.name);
        if (names.length > 0) authorsText = names.join(', ');
      }

      // Fetch one edition to populate ISBN, publisher, pageCount if available
      let edition = null;
      try {
        const edData = await fetchWithTimeout(`https://openlibrary.org/works/${workId}/editions.json?limit=5`);
        const entries = Array.isArray(edData.entries) ? edData.entries : [];
        edition = entries.find((e) => e.isbn_13 || e.isbn_10) || entries[0] || null;
      } catch {
        // Optional enrichment
      }

      const isbn13 = edition?.isbn_13?.[0] || null;
      const isbn10 = edition?.isbn_10?.[0] || null;
      const coverId = workData.covers?.[0] || edition?.covers?.[0];
      const rawDesc =
        typeof workData.description === 'string'
          ? workData.description
          : workData.description?.value || null;

      const subjects = Array.isArray(workData.subjects) ? workData.subjects.slice(0, 6) : [];

      bookData = {
        externalId: raw,
        source: 'Open Library',
        sources: ['Open Library'],
        isLocal: false,
        availableInLibrary: false,
        localBookId: null,
        total_copies: 0,
        available_copies: 0,
        shelf_location: null,
        title: workData.title || 'Untitled Volume',
        subtitle: workData.subtitle || null,
        author: authorsText,
        isbn: isbn13 || isbn10 || null,
        isbn10,
        isbn13,
        publisher: edition?.publishers?.[0] || null,
        publishedDate: edition?.publish_date || workData.first_publish_date || null,
        publication_year: extractYear(edition?.publish_date || workData.first_publish_date),
        description: rawDesc,
        pageCount: edition?.number_of_pages || null,
        language: normalizeLanguage(edition?.languages?.[0]?.key?.replace('/languages/', '')),
        categories: subjects,
        category_name: subjects[0] || 'General',
        cover_image: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : null,
        previewLink: `https://openlibrary.org/works/${workId}`,
        infoLink: `https://openlibrary.org/works/${workId}`,
        previewAvailable: false,
        rating_avg: null,
        rating_count: 0
      };
    } else {
      const err = new Error('Unsupported external book source identifier');
      err.statusCode = 400;
      throw err;
    }

    setBoundedCache(detailCache, raw, bookData, DETAIL_CACHE_TTL_MS);
  }

  // Always check fresh local DB availability (not stale cache!)
  const [enriched] = await attachLocalMatches([bookData]);
  return enriched;
};

module.exports = {
  globalSearch,
  getGlobalSuggestions,
  getExternalBookDetails,
  // Exported for deterministic unit/integration testing
  _internal: {
    mergeAndDeduplicate,
    mapGoogleVolume,
    mapOpenLibraryDoc,
    normalizeIsbn
  }
};
