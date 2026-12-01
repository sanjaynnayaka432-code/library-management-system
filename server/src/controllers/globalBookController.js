const { query } = require('../config/db');
const globalBookService = require('../services/globalBookService');
const { logAudit } = require('../services/auditService');
const { parsePagination, parsePositiveInt, isValidIsbn, isValidSafeUrl } = require('../utils/validators');

// GET /api/books/global/search
const searchGlobalBooks = async (req, res, next) => {
  try {
    const {
      q = '',
      searchType = 'all',
      source = 'all',
      sortBy = 'relevance',
      page = 1,
      limit = 16
    } = req.query;

    const trimmedQ = typeof q === 'string' ? q.trim() : '';
    if (!trimmedQ || trimmedQ.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Please enter at least 2 characters to search worldwide book catalogs'
      });
    }

    if (trimmedQ.length > 150) {
      return res.status(400).json({
        success: false,
        message: 'Search query cannot exceed 150 characters'
      });
    }

    const validTypes = ['all', 'title', 'author', 'isbn', 'publisher', 'subject'];
    const safeType = validTypes.includes(searchType) ? searchType : 'all';

    const validSources = ['all', 'local', 'external', 'google', 'openlibrary', 'preview'];
    const safeSource = validSources.includes(source) ? source : 'all';

    const validSorts = ['relevance', 'title_asc', 'year_desc', 'year_asc'];
    const safeSort = validSorts.includes(sortBy) ? sortBy : 'relevance';

    const { pageNum, limitNum, offset } = parsePagination(page, limit, 16, 40);

    const result = await globalBookService.globalSearch({
      q: trimmedQ,
      searchType: safeType,
      source: safeSource,
      sortBy: safeSort
    });

    const total = result.books.length;
    const paginatedBooks = result.books.slice(offset, offset + limitNum);

    res.status(200).json({
      success: true,
      query: trimmedQ,
      books: paginatedBooks,
      counts: result.counts,
      sourceStatus: result.sourceStatus,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/books/global/suggestions
const getGlobalSuggestions = async (req, res, next) => {
  try {
    const { q = '' } = req.query;
    const trimmed = typeof q === 'string' ? q.trim() : '';
    if (trimmed.length < 2 || trimmed.length > 100) {
      return res.status(200).json({ success: true, suggestions: [] });
    }

    const suggestions = await globalBookService.getGlobalSuggestions(trimmed);
    res.status(200).json({ success: true, suggestions });
  } catch (error) {
    next(error);
  }
};

// GET /api/books/global/details/:externalId
const getGlobalBookDetails = async (req, res, next) => {
  try {
    const { externalId } = req.params;
    if (!externalId || typeof externalId !== 'string') {
      return res.status(400).json({ success: false, message: 'External book identifier is required' });
    }

    const book = await globalBookService.getExternalBookDetails(externalId);
    res.status(200).json({
      success: true,
      book
    });
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    if (error.statusCode === 404) {
      return res.status(404).json({ success: false, message: 'External book record not found' });
    }
    next(error);
  }
};

// POST /api/books/global/import (Admin only)
const importGlobalBook = async (req, res, next) => {
  try {
    const {
      title,
      isbn,
      author,
      publisher,
      publication_year,
      category_id,
      category_name,
      description,
      cover_image,
      total_copies,
      shelf_location,
      language = 'English',
      book_format = 'Paperback',
      pages = 320,
      externalSource = 'External API'
    } = req.body || {};

    if (!title || typeof title !== 'string' || !isbn || typeof isbn !== 'string' || !author || typeof author !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Title, ISBN, and Author are required to import a book into the local catalog'
      });
    }

    if (title.trim().length > 255 || author.trim().length > 150) {
      return res.status(400).json({
        success: false,
        message: 'Title or author exceeds maximum length'
      });
    }

    if (!isValidIsbn(isbn)) {
      return res.status(400).json({
        success: false,
        message: 'ISBN must be 4-20 alphanumeric/hyphen characters'
      });
    }

    const copies = parseInt(total_copies, 10);
    if (isNaN(copies) || copies < 1 || copies > 10000) {
      return res.status(400).json({
        success: false,
        message: 'Physical copy quantity must be an integer between 1 and 10000'
      });
    }

    if (cover_image && !isValidSafeUrl(cover_image)) {
      return res.status(400).json({
        success: false,
        message: 'Cover image must be a valid http:// or https:// URL'
      });
    }

    if (description && String(description).length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Description cannot exceed 5000 characters'
      });
    }

    const cleanIsbnNormalized = isbn.replace(/[^0-9Xx]/g, '').toUpperCase();
    const [existingIsbn] = await query(
      "SELECT id, title FROM books WHERE isbn = ? OR UPPER(REPLACE(REPLACE(isbn, '-', ''), ' ', '')) = ?",
      [isbn.trim(), cleanIsbnNormalized]
    );
    if (existingIsbn.length > 0) {
      return res.status(409).json({
        success: false,
        message: `A book with ISBN "${isbn.trim()}" already exists in the local catalog ("${existingIsbn[0].title}")`
      });
    }

    // Resolve category_id (use provided category_id, or match by category_name, or fallback to first available category)
    let resolvedCategoryId = parsePositiveInt(category_id);
    if (resolvedCategoryId) {
      const [catRows] = await query('SELECT id FROM categories WHERE id = ?', [resolvedCategoryId]);
      if (catRows.length === 0) {
        return res.status(400).json({ success: false, message: 'Selected category does not exist' });
      }
    } else if (category_name && typeof category_name === 'string') {
      const [matchedCat] = await query('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1', [
        category_name.trim()
      ]);
      if (matchedCat.length > 0) {
        resolvedCategoryId = matchedCat[0].id;
      }
    }

    if (!resolvedCategoryId) {
      const [defaultCat] = await query('SELECT id FROM categories ORDER BY id ASC LIMIT 1');
      if (defaultCat.length === 0) {
        return res.status(400).json({ success: false, message: 'No categories configured in library' });
      }
      resolvedCategoryId = defaultCat[0].id;
    }

    const parsedYear = publication_year ? parseInt(publication_year, 10) : null;
    const maxYear = new Date().getFullYear() + 5;
    const safeYear = parsedYear && parsedYear >= 1000 && parsedYear <= maxYear ? parsedYear : null;
    const parsedPages = pages ? parseInt(pages, 10) : 320;
    const safePages = parsedPages && parsedPages > 0 && parsedPages <= 20000 ? parsedPages : 320;

    const [result] = await query(
      `INSERT INTO books 
       (title, isbn, author, publisher, publication_year, category_id, description, 
        cover_image, total_copies, available_copies, shelf_location, language, book_format, pages, rating_avg, rating_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.50, 0, NOW())`,
      [
        title.trim(),
        isbn.trim(),
        author.trim(),
        publisher ? String(publisher).trim().slice(0, 150) : null,
        safeYear,
        resolvedCategoryId,
        description ? String(description).trim() : null,
        cover_image ? String(cover_image).trim() : 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=600',
        copies,
        copies,
        shelf_location && String(shelf_location).trim() ? String(shelf_location).trim().slice(0, 50) : 'Block A, Aisle 1, Shelf A1',
        language ? String(language).trim().slice(0, 50) : 'English',
        book_format ? String(book_format).trim().slice(0, 50) : 'Paperback',
        safePages
      ]
    );

    const [newBook] = await query(
      `SELECT b.*, c.name as category_name 
       FROM books b 
       LEFT JOIN categories c ON b.category_id = c.id 
       WHERE b.id = ?`,
      [result.insertId]
    );

    if (req.user?.id) {
      await logAudit({
        adminId: req.user.id,
        action: 'BOOK_GLOBAL_IMPORT',
        entityType: 'BOOK',
        entityId: result.insertId,
        description: `Imported "${title.trim()}" (ISBN: ${isbn.trim()}, ${copies} copies) from ${externalSource}`,
        ipAddress: req.ip
      });
    }

    res.status(201).json({
      success: true,
      message: `"${title.trim()}" imported into LibXVerse local catalog (${copies} copies)`,
      book: newBook[0]
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  searchGlobalBooks,
  getGlobalSuggestions,
  getGlobalBookDetails,
  importGlobalBook
};
