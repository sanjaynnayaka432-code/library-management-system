import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  BookOpen,
  ArrowLeft,
  Calendar,
  Layers,
  MapPin,
  CheckCircle2,
  XCircle,
  QrCode,
  BookmarkPlus,
  Clock,
  Building,
  Hash,
  Share2,
  Check,
  X,
  Sparkles,
  Heart,
  Star,
  Languages,
  BookMarked,
  MessageSquare,
  Trash2,
  Send,
  AlertCircle,
  Edit3,
  ShieldCheck,
  RotateCcw,
  Globe,
  ExternalLink,
  Eye,
  Upload
} from 'lucide-react';
import { booksApi, reservationsApi, transactionsApi, favoritesApi, reviewsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';
import LoadingSpinner from '../components/common/LoadingSpinner';
import QrModal from '../components/common/QrModal';
import BookCover from '../components/common/BookCover';
import AdminImportBookModal from '../components/common/AdminImportBookModal';

export const BookDetails = () => {
  const { id, externalId } = useParams();
  const isExternalRoute = Boolean(externalId);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAdmin, isAuthenticated } = useAuth();
  const toast = useToast();

  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isFav, setIsFav] = useState(false);

  // Action states
  const [borrowing, setBorrowing] = useState(false);
  const [reserving, setReserving] = useState(false);

  // Reviews state
  const [reviews, setReviews] = useState([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewHoverRating, setReviewHoverRating] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [eligibility, setEligibility] = useState(null);
  const [editingReviewId, setEditingReviewId] = useState(null);

  const fetchBook = async () => {
    try {
      setLoading(true);
      if (isExternalRoute) {
        const res = await booksApi.globalDetails(decodeURIComponent(externalId));
        if (res.data?.success) {
          const extBook = res.data.book;
          setBook(extBook);
          if (extBook.localBookId) {
            const localRes = await booksApi.getById(extBook.localBookId).catch(() => null);
            if (localRes?.data?.success) {
              setIsFav(Boolean(localRes.data.book.is_favorite));
              setReviews(localRes.data.book.reviews || []);
            }
          }
          return;
        }
      } else {
        const res = await booksApi.getById(id);
        if (res.data?.success) {
          setBook(res.data.book);
          setIsFav(Boolean(res.data.book.is_favorite));
          setReviews(res.data.book.reviews || []);
        }
      }
    } catch {
      if (isExternalRoute && location.state?.externalBook) {
        setBook(location.state.externalBook);
      } else {
        toast.error('Book not found or failed to load');
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchReviews = async () => {
    const localId = !isExternalRoute ? id : book?.localBookId;
    if (!localId) return;
    try {
      const res = await reviewsApi.getByBook(localId);
      if (res.data?.success) {
        setReviews(res.data.reviews || []);
      }
    } catch {}
  };

  const fetchEligibility = async () => {
    const localId = !isExternalRoute ? id : book?.localBookId;
    if (!isAuthenticated || !localId) return;
    try {
      const res = await reviewsApi.checkEligibility(localId);
      if (res.data?.success) {
        setEligibility(res.data);
      }
    } catch {}
  };

  useEffect(() => {
    if (id || externalId) {
      fetchBook();
      if (id) fetchEligibility();
    }
  }, [id, externalId, isAuthenticated]);

  useEffect(() => {
    if (isExternalRoute && book?.localBookId) {
      fetchEligibility();
    }
  }, [book?.localBookId, isAuthenticated]);

  const effectiveLocalId = !isExternalRoute ? book?.id : book?.localBookId;

  // Handle Borrow (Strictly only for local inventory books)
  const handleBorrow = async () => {
    if (!effectiveLocalId) return;
    if (!isAuthenticated) {
      toast.info('Please sign in to borrow books');
      navigate('/login');
      return;
    }

    try {
      setBorrowing(true);
      const res = await transactionsApi.borrow({ bookId: effectiveLocalId });
      if (res.data?.success) {
        toast.success(res.data.message || `Successfully borrowed "${book.title}"!`);
        fetchBook();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to borrow book');
    } finally {
      setBorrowing(false);
    }
  };

  // Handle Reserve (Strictly only for local inventory books)
  const handleReserve = async () => {
    if (!effectiveLocalId) return;
    if (!isAuthenticated) {
      toast.info('Please sign in to reserve books');
      navigate('/login');
      return;
    }

    try {
      setReserving(true);
      const res = await reservationsApi.create({ bookId: effectiveLocalId });
      if (res.data?.success) {
        toast.success(res.data.message || `Reserved "${book.title}". You will be notified once returned!`);
        fetchBook();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to place reservation');
    } finally {
      setReserving(false);
    }
  };

  // Toggle Favorite
  const handleToggleFavorite = async () => {
    if (!effectiveLocalId) {
      toast.info('Only books in our local library catalog can be added to Favorites.');
      return;
    }
    if (!isAuthenticated) {
      toast.info('Please sign in to save favorites');
      navigate('/login');
      return;
    }

    try {
      const res = await favoritesApi.toggle(effectiveLocalId);
      if (res.data?.success) {
        setIsFav(res.data.isFavorite);
        toast.success(res.data.isFavorite ? 'Saved to favorites ❤️' : 'Removed from favorites');
      }
    } catch {
      toast.error('Failed to update favorites');
    }
  };

  // Copy share URL
  const handleCopyShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    toast.success('Book link copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  // Submit or Update Review
  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast.info('Please sign in to leave a review');
      navigate('/login');
      return;
    }

    try {
      setSubmittingReview(true);
      if (editingReviewId) {
        const res = await reviewsApi.update(editingReviewId, {
          rating: reviewRating,
          review_text: reviewText
        });
        if (res.data?.success) {
          toast.success('Your review has been updated!');
          setEditingReviewId(null);
          setReviewText('');
          fetchReviews();
          fetchBook();
          fetchEligibility();
        }
      } else {
        const res = await reviewsApi.add(book.id, {
          rating: reviewRating,
          review_text: reviewText
        });
        if (res.data?.success) {
          toast.success('Your review and rating have been posted!');
          setReviewText('');
          fetchReviews();
          fetchBook();
          fetchEligibility();
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to post review');
    } finally {
      setSubmittingReview(false);
    }
  };

  // Start editing a review
  const handleStartEdit = (rev) => {
    setEditingReviewId(rev.id);
    setReviewRating(rev.rating);
    setReviewText(rev.review_text);
    const section = document.getElementById('review-form-section');
    if (section) {
      section.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Cancel edit mode
  const handleCancelEdit = () => {
    setEditingReviewId(null);
    setReviewText('');
    setReviewRating(5);
  };

  // Delete Review
  const handleDeleteReview = async (reviewId) => {
    try {
      const res = await reviewsApi.delete(reviewId);
      if (res.data?.success) {
        toast.success('Review removed');
        if (editingReviewId === reviewId) {
          handleCancelEdit();
        }
        fetchReviews();
        fetchBook();
        fetchEligibility();
      }
    } catch {
      toast.error('Failed to delete review');
    }
  };

  // Admin Moderate Review
  const handleModerateReview = async (reviewId, newStatus) => {
    try {
      const res = await reviewsApi.moderate(reviewId, newStatus);
      if (res.data?.success) {
        toast.success(`Review #${reviewId} marked as ${newStatus}`);
        fetchReviews();
        fetchBook();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to moderate review');
    }
  };

  if (loading) {
    return <LoadingSpinner text="Retrieving library volume details..." size="lg" className="min-h-[60vh]" />;
  }

  if (!book) {
    return (
      <div className="text-center py-20 glass-card rounded-3xl p-8 max-w-lg mx-auto">
        <h2 className="text-xl font-display font-bold text-slate-800 dark:text-slate-100 mb-2">
          Book Record Not Found
        </h2>
        <p className="text-xs text-slate-500 mb-6">
          The requested identifier #{id} does not exist in our catalog.
        </p>
        <Button onClick={() => navigate('/catalog')} icon={ArrowLeft}>
          Return to Catalog
        </Button>
      </div>
    );
  }

  const isAvailable = Number(book.available_copies) > 0;
  const isInLocalLibrary = Boolean(effectiveLocalId);
  const categoriesList = Array.isArray(book.categories) && book.categories.length > 0
    ? book.categories
    : (book.category_name ? [book.category_name] : []);

  return (
    <div className="space-y-8 max-w-5xl mx-auto animate-fade-in pb-16">
      {/* Top Navigation & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          icon={ArrowLeft}
          onClick={() => navigate(-1)}
        >
          Back
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={copied ? Check : Share2}
            onClick={handleCopyShare}
          >
            {copied ? 'Copied' : 'Share'}
          </Button>

          {isInLocalLibrary && book.qrCodeUrl && (
            <Button
              variant="outline"
              size="sm"
              icon={QrCode}
              onClick={() => setIsQrOpen(true)}
            >
              Tag & QR
            </Button>
          )}

          {isInLocalLibrary && (
            <Button
              variant={isFav ? 'primary' : 'outline'}
              size="sm"
              icon={Heart}
              onClick={handleToggleFavorite}
              className={isFav ? 'bg-rose-500 hover:bg-rose-600 text-white border-transparent' : 'text-rose-500'}
            >
              {isFav ? 'Favorited' : 'Add to Favorites'}
            </Button>
          )}

          {isAdmin && !isInLocalLibrary && (
            <Button
              variant="primary"
              size="sm"
              icon={Upload}
              onClick={() => setIsImportModalOpen(true)}
            >
              Import to Library Catalog
            </Button>
          )}
        </div>
      </div>

      {/* Ownership & Availability Banner */}
      <div
        className={`p-4 rounded-2xl border backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
          isInLocalLibrary
            ? isAvailable
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200'
            : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-900 dark:text-indigo-200'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {isInLocalLibrary ? (
            isAvailable ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <Clock className="w-5 h-5 text-amber-500 shrink-0" />
            )
          ) : (
            <Globe className="w-5 h-5 text-indigo-500 shrink-0" />
          )}
          <div>
            <p className="font-bold text-sm">
              {isInLocalLibrary
                ? isAvailable
                  ? 'Available in LibXVerse Library'
                  : 'In LibXVerse Library (Currently Checked Out)'
                : 'Not Available in Our Library — External Book Listing'}
            </p>
            <p className="text-[11px] opacity-80 mt-0.5">
              {isInLocalLibrary
                ? `${book.available_copies} of ${book.total_copies} physical copies held in campus inventory${book.shelf_location ? ` (${book.shelf_location})` : ''}.`
                : `Discovered via ${book.source || 'Global Catalog'}. External listings are for worldwide discovery and preview; only books registered in local inventory can be borrowed.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {book.previewAvailable && (
            <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 font-bold text-[10px] uppercase tracking-wider">
              Preview Available
            </span>
          )}
          {!isInLocalLibrary && book.source && (
            <span className="px-2.5 py-1 rounded-full bg-white/60 dark:bg-white/10 border border-white/40 dark:border-white/15 font-bold text-[10px] uppercase tracking-wider">
              Source: {book.source}
            </span>
          )}
        </div>
      </div>

      {/* Main Book Profile Card */}
      <div className="glass-card rounded-3xl overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 p-6 sm:p-10">
          {/* Left Column: Book Cover & Quick Status */}
          <div className="md:col-span-4 flex flex-col items-center">
            <div className="relative aspect-[3/4] w-full max-w-[280px] rounded-2xl overflow-hidden shadow-2xl border border-slate-200/60 dark:border-slate-800 group">
              <BookCover
                src={book.cover_image}
                alt={book.title}
                className="group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />

              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                {isInLocalLibrary ? (
                  <Badge
                    variant={isAvailable ? 'success' : 'danger'}
                    size="sm"
                    className="shadow-md backdrop-blur-md font-bold"
                  >
                    {isAvailable ? `${book.available_copies} of ${book.total_copies} Available` : 'Checked Out'}
                  </Badge>
                ) : (
                  <Badge
                    variant="info"
                    size="sm"
                    className="shadow-md backdrop-blur-md font-bold"
                  >
                    External Listing
                  </Badge>
                )}
              </div>
            </div>

            {/* Shelf Location Pin Callout */}
            {isInLocalLibrary && book.shelf_location && (
              <div className="w-full max-w-[280px] mt-4 p-3.5 rounded-2xl bg-brand-500/10 dark:bg-brand-500/5 border border-brand-500/20 text-center">
                <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-brand-600 dark:text-brand-400">
                  <MapPin className="w-4 h-4 text-brand-500" />
                  <span>Physical Shelf Location</span>
                </div>
                <p className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 mt-1">
                  {book.shelf_location}
                </p>
              </div>
            )}
          </div>

          {/* Right Column: Detailed Book Metadata */}
          <div className="md:col-span-8 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {categoriesList.slice(0, 4).map((cat, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-0.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-[10px] font-extrabold uppercase tracking-wider text-brand-600 dark:text-brand-400"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
                <h1 className="text-2xl sm:text-3xl font-display font-black text-slate-900 dark:text-white tracking-tight mt-1">
                  {book.title}
                </h1>
                {book.subtitle && (
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{book.subtitle}</p>
                )}
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mt-1">
                  by <span className="text-slate-900 dark:text-white font-bold">{book.author}</span>
                </p>
              </div>

              {/* Rating & Stats Strip */}
              <div className="flex flex-wrap items-center gap-4 py-2 border-y border-slate-100 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-amber-500">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <span className="text-slate-900 dark:text-white">{book.rating_avg ? Number(book.rating_avg).toFixed(1) : 'N/A'}</span>
                  <span className="text-slate-400 font-normal">({book.rating_count || reviews.length} ratings)</span>
                </div>

                {isInLocalLibrary && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                      <BookMarked className="w-4 h-4 text-indigo-500" />
                      <span>Borrowed <strong className="text-slate-900 dark:text-white">{book.borrow_count || 0}</strong> times</span>
                    </div>
                  </>
                )}

                {Number(book.waiting_reservations_count) > 0 && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <Clock className="w-4 h-4" />
                      <span>{book.waiting_reservations_count} student(s) in waitlist</span>
                    </div>
                  </>
                )}
              </div>

              {/* Complete Technical Specifications Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400">ISBN-13</span>
                  <p className="font-mono font-bold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {book.isbn13 || (book.isbn && book.isbn.length >= 13 ? book.isbn : '—')}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400">ISBN-10</span>
                  <p className="font-mono font-bold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {book.isbn10 || (book.isbn && book.isbn.length === 10 ? book.isbn : '—')}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Published</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {book.publishedDate || book.publication_year || 'N/A'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Language</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">{book.language || 'English'}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Page Count</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {book.pageCount || book.pages ? `${book.pageCount || book.pages} pages` : 'N/A'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Source / Format</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {isInLocalLibrary ? (book.book_format || 'Paperback') : (book.source || 'External')}
                  </p>
                </div>
              </div>

              {/* Description */}
              <div className="pt-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-1.5">
                  About this Work
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {book.description ? book.description.replace(/<[^>]+>/g, '') : 'No detailed abstract provided for this volume.'}
                </p>
              </div>

              {book.publisher && (
                <p className="text-xs text-slate-400">
                  Publisher: <span className="font-semibold text-slate-600 dark:text-slate-300">{book.publisher}</span>
                </p>
              )}
            </div>

            {/* Action Bar */}
            <div className="mt-8 pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
              {isInLocalLibrary ? (
                isAvailable ? (
                  <Button
                    variant="primary"
                    size="lg"
                    icon={BookOpen}
                    isLoading={borrowing}
                    onClick={handleBorrow}
                    className="flex-1 sm:flex-none sm:min-w-[180px] bg-brand-600 hover:bg-brand-700 shadow-lg shadow-brand-500/20"
                  >
                    Borrow Book
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    icon={Clock}
                    isLoading={reserving}
                    onClick={handleReserve}
                    className="flex-1 sm:flex-none sm:min-w-[180px] bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    Reserve this Book
                  </Button>
                )
              ) : (
                isAdmin && (
                  <Button
                    variant="primary"
                    size="lg"
                    icon={Upload}
                    onClick={() => setIsImportModalOpen(true)}
                  >
                    Import to LibXVerse Catalog
                  </Button>
                )
              )}

              {book.previewLink && (
                <a
                  href={book.previewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 transition-all"
                >
                  <Eye className="w-4 h-4" />
                  <span>Preview Book</span>
                </a>
              )}

              {book.infoLink && (
                <a
                  href={book.infoLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold glass-panel hover:bg-white/90 dark:hover:bg-dark-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/10 transition-all"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Find on {book.source || 'External Source'}</span>
                </a>
              )}

              {isInLocalLibrary && !isAvailable && (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-rose-500">Currently unavailable.</span> Join the queue to receive an instant hold notice when returned.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reviews & Ratings Section (for Local Library Catalog Books) */}
      {isInLocalLibrary && (
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl p-6 sm:p-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div>
            <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-brand-600" />
              <span>Student Reviews & Ratings</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Verified feedback from readers and academic researchers
            </p>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20">
            <Star className="w-6 h-6 fill-amber-400 text-amber-400" />
            <div>
              <p className="text-base font-black text-slate-900 dark:text-white leading-none">
                {Number(book.rating_avg || 4.5).toFixed(1)} <span className="text-xs font-normal text-slate-400">/ 5.0</span>
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">{reviews.length} Reader Ratings</p>
            </div>
          </div>
        </div>

        {/* Review Form or Eligibility / Authentication State */}
        <div id="review-form-section">
          {!isAuthenticated ? (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Sign in to your student account to rate this volume and share your review.
              </p>
              <Button size="sm" variant="primary" onClick={() => navigate('/login')}>
                Sign In to Review
              </Button>
            </div>
          ) : !isAdmin && eligibility && !eligibility.hasBorrowed ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <h4 className="text-xs font-bold">Verified Reader Requirement</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Only students who have borrowed this title from the library are eligible to post ratings and reviews. Borrow this book to share your academic feedback!
                </p>
              </div>
            </div>
          ) : eligibility?.existingReview && !editingReviewId ? (
            <div className="p-4 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Check className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" />
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    You have reviewed this book ({eligibility.existingReview.rating} / 5 Stars)
                  </span>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 italic mt-0.5">
                    "{eligibility.existingReview.review_text}"
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                icon={Edit3}
                onClick={() => handleStartEdit(eligibility.existingReview)}
              >
                Edit Review
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmitReview} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  {editingReviewId ? (
                    <>
                      <Edit3 className="w-3.5 h-3.5 text-brand-600" />
                      <span>Editing your review:</span>
                    </>
                  ) : (
                    <span>Leave your rating & review:</span>
                  )}
                </span>

                {/* Interactive 5-Star Selector */}
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onMouseEnter={() => setReviewHoverRating(star)}
                      onMouseLeave={() => setReviewHoverRating(0)}
                      onClick={() => setReviewRating(star)}
                      className="p-1 text-slate-300 hover:text-amber-400 transition-colors"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          (reviewHoverRating || reviewRating) >= star
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-bold text-amber-500 ml-2">
                    {reviewRating} of 5 Stars
                  </span>
                </div>
              </div>

              <textarea
                required
                rows={3}
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Share your thoughts on this volume: clarity of arguments, practical examples, or study relevance..."
                className="w-full p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />

              <div className="flex items-center justify-end gap-2">
                {editingReviewId && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={X}
                    onClick={handleCancelEdit}
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  icon={editingReviewId ? Check : Send}
                  isLoading={submittingReview}
                >
                  {editingReviewId ? 'Save Changes' : 'Post Review'}
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Existing Reviews List */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Recent Reader Experiences ({reviews.length})
          </h3>

          {reviews.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 italic">
              No reviews posted yet for this title. Be the first verified reader to review!
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {reviews.map((rev) => {
                const isAuthor = user && user.id === rev.user_id;
                const canDelete = isAdmin || isAuthor;

                return (
                  <div key={rev.id} className="py-4 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-brand-500/20 text-brand-600 dark:text-brand-400 font-bold text-xs flex items-center justify-center">
                          {rev.user_name ? rev.user_name.charAt(0).toUpperCase() : 'U'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              {rev.user_name || 'Student Member'}
                            </span>
                            {isAuthor && (
                              <span className="text-[10px] bg-brand-50 dark:bg-brand-900/40 text-brand-600 dark:text-brand-300 px-1.5 py-0.5 rounded font-semibold">
                                You
                              </span>
                            )}
                            {isAdmin && rev.status && (
                              <span
                                className={`text-[9px] uppercase px-1.5 py-0.2 rounded font-bold ${
                                  rev.status === 'APPROVED'
                                    ? 'bg-emerald-50 text-emerald-600'
                                    : rev.status === 'PENDING'
                                    ? 'bg-amber-50 text-amber-600'
                                    : 'bg-rose-50 text-rose-600'
                                }`}
                              >
                                {rev.status}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400">
                            {new Date(rev.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-0.5 mr-2">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`w-3.5 h-3.5 ${
                                i < rev.rating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-200 dark:text-slate-700'
                              }`}
                            />
                          ))}
                        </div>

                        {/* Author Edit */}
                        {isAuthor && (
                          <button
                            onClick={() => handleStartEdit(rev)}
                            title="Edit your review"
                            className="text-slate-400 hover:text-brand-600 transition-colors p-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Admin Moderation Actions */}
                        {isAdmin && rev.status !== 'APPROVED' && (
                          <button
                            onClick={() => handleModerateReview(rev.id, 'APPROVED')}
                            title="Approve review"
                            className="text-slate-400 hover:text-emerald-600 transition-colors p-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {isAdmin && rev.status !== 'REJECTED' && (
                          <button
                            onClick={() => handleModerateReview(rev.id, 'REJECTED')}
                            title="Reject review"
                            className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {canDelete && (
                          <button
                            onClick={() => handleDeleteReview(rev.id)}
                            title="Delete review"
                            className="text-slate-400 hover:text-rose-500 transition-colors p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pl-9">
                      {rev.review_text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      {/* QR Modal */}
      {isQrOpen && (
        <QrModal
          isOpen={isQrOpen}
          onClose={() => setIsQrOpen(false)}
          book={book}
          qrCodeUrl={book.qrCodeUrl}
        />
      )}

      {/* Admin Import Modal */}
      {isAdmin && (
        <AdminImportBookModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          book={book}
          onSuccess={(imported) => {
            if (imported?.id) {
              navigate(`/books/${imported.id}`);
            } else {
              fetchBook();
            }
          }}
        />
      )}
    </div>
  );
};

export default BookDetails;
