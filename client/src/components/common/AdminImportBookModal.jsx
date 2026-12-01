import React, { useState, useEffect } from 'react';
import { Upload, BookOpen, MapPin, Copy, AlertTriangle } from 'lucide-react';
import { booksApi, categoriesApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Modal from './Modal';
import Button from './Button';

const LANGUAGES = ['English', 'Kannada', 'Hindi', 'Telugu', 'Tamil', 'Malayalam', 'Marathi', 'Bengali', 'French', 'German', 'Spanish', 'Other'];
const FORMATS = ['Paperback', 'Hardcover', 'Textbook', 'Reference', 'Magazine', 'Journal'];

export const AdminImportBookModal = ({ isOpen, onClose, book, onSuccess }) => {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    isbn: '',
    author: '',
    publisher: '',
    publication_year: '',
    category_id: '',
    description: '',
    cover_image: '',
    total_copies: 3,
    shelf_location: 'Block A, Aisle 1, Shelf A1',
    language: 'English',
    book_format: 'Paperback',
    pages: 320,
    externalSource: 'Google Books / Open Library'
  });

  useEffect(() => {
    if (!isOpen) return;
    categoriesApi.getAll()
      .then((res) => {
        if (res.data?.success) {
          const cats = res.data.categories || [];
          setCategories(cats);
          setFormData((prev) => {
            if (prev.category_id) return prev;
            const matched = book?.category_name
              ? cats.find((c) => c.name.toLowerCase() === book.category_name.toLowerCase())
              : null;
            return { ...prev, category_id: matched?.id || cats[0]?.id || '' };
          });
        }
      })
      .catch(() => {});
  }, [isOpen, book]);

  useEffect(() => {
    if (book && isOpen) {
      setErrorMsg('');
      const matchedIsbn = book.isbn13 || book.isbn10 || book.isbn || '';
      setFormData({
        title: book.title || '',
        isbn: matchedIsbn,
        author: book.author || 'Unknown Author',
        publisher: book.publisher || '',
        publication_year: book.publication_year || '',
        category_id: '',
        description: book.description || '',
        cover_image: book.cover_image || '',
        total_copies: 3,
        shelf_location: 'Block A, Aisle 1, Shelf A1',
        language: LANGUAGES.includes(book.language) ? book.language : 'English',
        book_format: 'Paperback',
        pages: book.pageCount || 320,
        externalSource: (book.sources || [book.source]).filter(Boolean).join(' + ') || 'External Catalog'
      });
    }
  }, [book, isOpen]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!formData.isbn.trim()) {
      setErrorMsg('A valid ISBN-10 or ISBN-13 is required to prevent catalog duplicates.');
      return;
    }

    const copies = parseInt(formData.total_copies, 10);
    if (isNaN(copies) || copies < 1) {
      setErrorMsg('Physical copy quantity must be at least 1.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await booksApi.importGlobal({
        ...formData,
        total_copies: copies,
        category_name: book?.category_name
      });
      if (res.data?.success) {
        toast.success(res.data.message || `"${formData.title}" imported to local inventory!`);
        if (onSuccess) onSuccess(res.data.book);
        onClose();
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to import book into local catalog';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import External Book to LibXVerse Catalog"
      subtitle={`Review metadata from ${formData.externalSource}, assign physical stock & shelf location`}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-start gap-2.5 text-[11px]">
          <BookOpen className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Catalog Ownership Notice:</strong> Saving this form registers physical copies owned by your institution and makes the book eligible for borrowing and reservations.
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Title *</label>
            <input
              type="text"
              required
              name="title"
              value={formData.title}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Author(s) *</label>
            <input
              type="text"
              required
              name="author"
              value={formData.author}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">ISBN-13 / ISBN-10 *</label>
            <input
              type="text"
              required
              name="isbn"
              value={formData.isbn}
              onChange={handleChange}
              placeholder="e.g. 9780132350884"
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white font-mono focus:outline-none"
            />
          </div>

          {/* Physical Inventory Fields Highlighted */}
          <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/25">
            <label className="block font-bold text-emerald-700 dark:text-emerald-300 mb-1 flex items-center gap-1.5">
              <Copy className="w-3.5 h-3.5" />
              Physical Copy Quantity *
            </label>
            <input
              type="number"
              required
              min="1"
              max="10000"
              name="total_copies"
              value={formData.total_copies}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/25">
            <label className="block font-bold text-emerald-700 dark:text-emerald-300 mb-1 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              Shelf Location *
            </label>
            <input
              type="text"
              required
              name="shelf_location"
              value={formData.shelf_location}
              onChange={handleChange}
              placeholder="e.g. Block B, Row 3, Shelf C2"
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Category *</label>
            <select
              required
              name="category_id"
              value={formData.category_id}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Publisher</label>
            <input
              type="text"
              name="publisher"
              value={formData.publisher}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Publication Year</label>
            <input
              type="number"
              name="publication_year"
              value={formData.publication_year}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Pages</label>
            <input
              type="number"
              min="1"
              name="pages"
              value={formData.pages}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Language</label>
            <select
              name="language"
              value={formData.language}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Book Format</label>
            <select
              name="book_format"
              value={formData.book_format}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Cover Image URL</label>
            <input
              type="url"
              name="cover_image"
              value={formData.cover_image}
              onChange={handleChange}
              placeholder="https://..."
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Description</label>
            <textarea
              rows="3"
              name="description"
              value={formData.description}
              onChange={handleChange}
              className="glass-input w-full px-3 py-2 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/50 dark:border-white/5">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={Upload} isLoading={submitting}>
            Import into Local Catalog
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default AdminImportBookModal;
