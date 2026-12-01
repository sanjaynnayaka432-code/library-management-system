import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  AlertTriangle,
  Receipt,
  Bookmark,
  Clock,
  ArrowRight,
  Search,
  Sparkles,
  BookMarked,
  CheckCircle2,
  TrendingUp,
  BarChart2,
  Bell,
  Star,
  Layers,
  Heart,
  ChevronRight,
  Megaphone,
  X
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import { dashboardApi, booksApi, announcementsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import LoadingSpinner from '../../components/common/LoadingSpinner';

const CHART_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b'];

export const StudentDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quickSearch, setQuickSearch] = useState('');
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState([]);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const [statsRes, annRes] = await Promise.all([
        dashboardApi.getStats(),
        announcementsApi.getAll({ status: 'ACTIVE' }).catch(() => ({ data: { announcements: [] } })),
      ]);
      if (statsRes.data?.success) {
        setData(statsRes.data);
      }
      if (annRes.data?.success) {
        setAnnouncements(annRes.data.announcements || []);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (quickSearch.trim()) {
      navigate(`/catalog?search=${encodeURIComponent(quickSearch.trim())}`);
    } else {
      navigate('/catalog');
    }
  };

  if (loading) {
    return (
      <LoadingSpinner
        text="Loading your personalized student learning hub..."
        size="lg"
        className="min-h-[60vh]"
      />
    );
  }

  const stats = data?.stats || {
    totalBorrows: 0,
    currentlyBorrowed: 0,
    returnedBooks: 0,
    dueSoon: 0,
    overdue: 0,
    pendingFines: 0,
    activeReservations: 0,
  };

  const upcomingDueDates = data?.upcomingDueDates || [];
  const recommendedBooks = data?.recommendedBooks || [];
  const recentlyAdded = data?.recentlyAdded || [];
  const popularBooks = data?.popularBooks || [];
  const recentNotifications = data?.recentNotifications || [];
  const analytics = data?.analytics || {
    monthlyActivity: [],
    favoriteCategories: [],
    topAuthors: []
  };

  return (
    <div className="space-y-8 animate-fade-in pb-16 max-w-7xl mx-auto">
      {/* Institutional Announcements Banner */}
      {announcements.filter(a => !dismissedAnnouncements.includes(a.id)).length > 0 && (
        <div className="space-y-3">
          {announcements
            .filter(a => !dismissedAnnouncements.includes(a.id))
            .slice(0, 3)
            .map((ann) => (
              <div
                key={ann.id}
                className={`p-4 rounded-2xl border backdrop-blur-md flex items-start justify-between gap-4 shadow-sm transition-all ${
                  ann.priority === 'URGENT'
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-950 dark:text-rose-100'
                    : ann.priority === 'HIGH'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-100'
                    : 'bg-brand-500/10 border-brand-500/20 text-slate-800 dark:text-slate-100'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      ann.priority === 'URGENT'
                        ? 'bg-rose-500 text-white animate-pulse'
                        : ann.priority === 'HIGH'
                        ? 'bg-amber-500 text-white'
                        : 'bg-brand-600 text-white'
                    }`}
                  >
                    <Megaphone className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.2 rounded text-[10px] font-black uppercase tracking-wider ${
                          ann.priority === 'URGENT'
                            ? 'bg-rose-600 text-white'
                            : ann.priority === 'HIGH'
                            ? 'bg-amber-600 text-white'
                            : 'bg-brand-600 text-white'
                        }`}
                      >
                        {ann.priority} Announcement
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {ann.created_at ? new Date(ann.created_at).toLocaleDateString() : ''}
                      </span>
                    </div>
                    <h4 className="font-bold text-sm tracking-tight">{ann.title}</h4>
                    <p className="text-xs mt-1 leading-relaxed opacity-90 whitespace-pre-line">
                      {ann.content}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setDismissedAnnouncements(prev => [...prev, ann.id])}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg shrink-0"
                  title="Dismiss bulletin"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
        </div>
      )}

      {/* 1. Student Glass Hero Banner & Continue Exploring */}
      <div className="relative overflow-hidden rounded-3xl p-6 sm:p-8 text-white shadow-2xl shadow-indigo-500/10 border border-white/20 bg-gradient-to-r from-brand-600/90 via-indigo-600/90 to-accent-cyan/85 backdrop-blur-2xl">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-white text-xs font-bold mb-3 border border-white/20">
            <Sparkles className="w-3.5 h-3.5 text-accent-cyan" />
            <span>LibXVerse Student Knowledge Portal</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-black tracking-tight leading-tight">
            Welcome back, {user?.name?.split(' ')[0] || 'Scholar'}! 👋
          </h1>
          <p className="text-xs sm:text-sm text-brand-100 mt-2 leading-relaxed">
            Monitor return countdowns, explore personalized library recommendations, and track your personal academic reading growth.
          </p>

          {/* Continue Exploring Search Bar */}
          <form onSubmit={handleSearchSubmit} className="mt-5 flex items-center gap-2 max-w-md">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search catalog by title, author, or topic..."
                className="w-full pl-9 pr-3 py-2 bg-white/95 dark:bg-slate-900/90 text-slate-900 dark:text-white placeholder:text-slate-400 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-accent-cyan shadow-md"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-accent-cyan hover:bg-cyan-400 text-slate-950 text-xs font-bold rounded-xl shadow-md transition-all shrink-0"
            >
              Explore
            </button>
          </form>

          {/* Quick Category Chips */}
          <div className="mt-3 flex items-center gap-1.5 flex-wrap text-[11px] text-white/80">
            <span className="font-semibold text-white/60">Quick jump:</span>
            {['Computer Science', 'Mathematics', 'Physics', 'Artificial Intelligence', 'Literature'].map((cat) => (
              <button
                key={cat}
                onClick={() => navigate(`/catalog?category=${encodeURIComponent(cat)}`)}
                className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors border border-white/15"
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Ambient blurred glow orbs */}
        <div className="absolute right-0 top-0 -mt-10 -mr-10 w-72 h-72 bg-white/15 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute right-24 bottom-0 -mb-12 w-48 h-48 bg-accent-cyan/20 rounded-full blur-xl pointer-events-none" />
      </div>

      {/* 2. Full 6 Statistics Cards (Step 8) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Total Borrows */}
        <div
          onClick={() => navigate('/student/history')}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:shadow-glow-brand flex flex-col justify-between transition-all"
        >
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 w-fit mb-2">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Total Borrowed
            </p>
            <p className="text-xl sm:text-2xl font-display font-black text-slate-900 dark:text-white mt-0.5">
              {stats.totalBorrows}
            </p>
          </div>
        </div>

        {/* Currently Borrowed */}
        <div
          onClick={() => navigate('/student/my-books')}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:shadow-glow-brand flex flex-col justify-between transition-all"
        >
          <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20 w-fit mb-2">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Currently Borrowed
            </p>
            <p className="text-xl sm:text-2xl font-display font-black text-brand-600 dark:text-brand-400 mt-0.5">
              {stats.currentlyBorrowed}
            </p>
          </div>
        </div>

        {/* Returned Books */}
        <div
          onClick={() => navigate('/student/history')}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:shadow-glow-emerald flex flex-col justify-between transition-all"
        >
          <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 w-fit mb-2">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Returned Books
            </p>
            <p className="text-xl sm:text-2xl font-display font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
              {stats.returnedBooks}
            </p>
          </div>
        </div>

        {/* Overdue Books */}
        <div
          onClick={() => navigate('/student/my-books')}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:shadow-glow-rose flex flex-col justify-between transition-all"
        >
          <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20 w-fit mb-2">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Overdue Books
            </p>
            <p className="text-xl sm:text-2xl font-display font-black text-rose-600 dark:text-rose-400 mt-0.5">
              {stats.overdue}
            </p>
          </div>
        </div>

        {/* Pending Fines */}
        <div
          onClick={() => navigate('/student/my-fines')}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:shadow-glow-rose flex flex-col justify-between transition-all"
        >
          <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20 w-fit mb-2">
            <Receipt className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Pending Fines
            </p>
            <p className="text-xl sm:text-2xl font-display font-black text-slate-900 dark:text-white mt-0.5">
              ₹{Number(stats.pendingFines || 0).toFixed(0)}
            </p>
          </div>
        </div>

        {/* Active Reservations */}
        <div
          onClick={() => navigate('/student/my-reservations')}
          className="glass-card p-4 rounded-2xl cursor-pointer hover:shadow-glow-brand flex flex-col justify-between transition-all"
        >
          <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-500 border border-purple-500/20 w-fit mb-2">
            <Bookmark className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Active Reservations
            </p>
            <p className="text-xl sm:text-2xl font-display font-black text-slate-900 dark:text-white mt-0.5">
              {stats.activeReservations || stats.reservations}
            </p>
          </div>
        </div>
      </div>

      {/* 3. Personal Reading Analytics Section (Step 9) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-brand-600" />
              <span>Personal Reading Analytics & Study Habits</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interactive insights generated from your loan ledger and category preferences
            </p>
          </div>
          <span className="text-[10px] uppercase font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full">
            Database-Verified
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Monthly Borrowing Activity Chart */}
          <Card
            title="Monthly Circulation Activity"
            subtitle="Volumes checked out and returned over the past 6 months"
          >
            <div className="h-64 w-full pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.monthlyActivity}>
                  <defs>
                    <linearGradient id="borrowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="returnGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.9)',
                      border: 'none',
                      borderRadius: '12px',
                      color: '#fff',
                      fontSize: '11px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  <Area
                    type="monotone"
                    dataKey="borrows"
                    name="Books Borrowed"
                    stroke="#6366f1"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#borrowGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="returns"
                    name="Books Returned"
                    stroke="#10b981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#returnGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Favorite Categories Distribution Chart */}
          <Card
            title="Subject & Category Distribution"
            subtitle="Academic disciplines you borrow most frequently"
          >
            <div className="h-64 w-full flex items-center justify-center">
              {analytics.favoriteCategories.length === 0 ? (
                <div className="text-center text-xs text-slate-400">
                  Borrow books across different subjects to see category trends.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.favoriteCategories}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="count"
                      nameKey="category"
                      label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                    >
                      {analytics.favoriteCategories.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={CHART_COLORS[index % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 42, 0.9)',
                        border: 'none',
                        borderRadius: '12px',
                        color: '#fff',
                        fontSize: '11px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* 4. Upcoming Due Dates & Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upcoming Due Dates */}
        <Card
          title="Upcoming Due Dates"
          subtitle="Return or renew these titles to avoid overdue fines"
          className="lg:col-span-2"
          action={
            <Button
              variant="ghost"
              size="xs"
              onClick={() => navigate('/student/my-books')}
            >
              All My Loans →
            </Button>
          }
        >
          <div className="space-y-3">
            {upcomingDueDates.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                You currently have no active volumes due. Visit the catalog to borrow reading materials!
              </div>
            ) : (
              upcomingDueDates.map((item) => {
                const isLate = item.days_remaining < 0;
                const isDueSoon = item.days_remaining >= 0 && item.days_remaining <= 3;
                return (
                  <div
                    key={item.transaction_id}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isLate
                        ? 'bg-rose-500/10 border-rose-500/30'
                        : isDueSoon
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'bg-white/60 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/80'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-14 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                        {item.cover_image ? (
                          <img
                            src={item.cover_image}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <BookOpen className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div>
                        <h4
                          onClick={() => navigate(`/books/${item.book_id}`)}
                          className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white hover:text-brand-500 cursor-pointer line-clamp-1 transition-colors"
                        >
                          {item.title}
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">by {item.author}</p>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-400">
                          <span>Due: {item.due_date?.split('T')[0]}</span>
                          {item.category_name && (
                            <span className="font-semibold text-brand-600 dark:text-brand-400">
                              • {item.category_name}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      {isLate ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30">
                          {Math.abs(item.days_remaining)}d Overdue!
                        </span>
                      ) : isDueSoon ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          Due in {item.days_remaining}d
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          {item.days_remaining}d remaining
                        </span>
                      )}

                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => navigate(`/books/${item.book_id}`)}
                      >
                        Renew / View
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Recent Notifications */}
        <Card
          title="Recent Alerts & Notices"
          subtitle="Circulation updates and due notifications"
          action={
            <Button
              variant="ghost"
              size="xs"
              onClick={() => navigate('/student/notifications')}
            >
              All Alerts →
            </Button>
          }
        >
          <div className="space-y-3">
            {recentNotifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No new notifications. You are completely up to date!
              </div>
            ) : (
              recentNotifications.map((notif) => (
                <div
                  key={notif.id}
                  className={`p-3 rounded-2xl border text-xs transition-colors ${
                    !notif.is_read
                      ? 'bg-brand-500/[0.06] dark:bg-brand-500/[0.1] border-brand-500/20'
                      : 'bg-white/40 dark:bg-slate-800/30 border-slate-200/60 dark:border-slate-700/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white line-clamp-1">
                      {notif.title}
                    </span>
                    <span className="text-[9px] text-slate-400 whitespace-nowrap">
                      {new Date(notif.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                    {notif.message}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* 5. Recommended Books (Step 6 & 8) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-600" />
              <span>Recommended For You</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Personalized selections matched to your favorite subjects and previous borrowings
            </p>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => navigate('/catalog')}
            icon={ArrowRight}
          >
            Full Catalog
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {recommendedBooks.map((book) => (
            <div
              key={book.id}
              onClick={() => navigate(`/books/${book.id}`)}
              className="group cursor-pointer p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:shadow-lg hover:border-brand-500/40 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="w-full aspect-[3/4] rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden mb-2.5 shadow-xs flex items-center justify-center">
                  {book.cover_image ? (
                    <img
                      src={book.cover_image}
                      alt={book.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <BookOpen className="w-8 h-8 text-slate-400" />
                  )}
                </div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1 group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">
                  {book.title}
                </h4>
                <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">{book.author}</p>
              </div>

              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-[10px] font-bold text-brand-600 dark:text-brand-400">
                  {book.category_name}
                </span>
                <div className="flex items-center gap-1 text-[10px] font-bold text-amber-500">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  <span>{Number(book.rating_avg || 4.5).toFixed(1)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 6. Popular Books & Recently Added Sections (Step 8) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Popular Books */}
        <Card
          title="Most Popular in Library"
          subtitle="Top borrowed titles across all departments"
          action={
            <Button
              variant="ghost"
              size="xs"
              onClick={() => navigate('/catalog?sort=popular')}
            >
              View More →
            </Button>
          }
        >
          <div className="space-y-3">
            {popularBooks.map((book) => (
              <div
                key={book.id}
                onClick={() => navigate(`/books/${book.id}`)}
                className="group cursor-pointer p-2.5 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                    {book.cover_image ? (
                      <img
                        src={book.cover_image}
                        alt={book.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <BookOpen className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h5 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-brand-500 transition-colors line-clamp-1">
                      {book.title}
                    </h5>
                    <p className="text-[11px] text-slate-500 line-clamp-1">by {book.author}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                    {book.borrow_count ? `${book.borrow_count} loans` : `${book.available_copies} available`}
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Recently Added */}
        <Card
          title="Recently Added to Catalog"
          subtitle="New additions ready for checkout"
          action={
            <Button
              variant="ghost"
              size="xs"
              onClick={() => navigate('/catalog?sort=recent')}
            >
              View More →
            </Button>
          }
        >
          <div className="space-y-3">
            {recentlyAdded.map((book) => (
              <div
                key={book.id}
                onClick={() => navigate(`/books/${book.id}`)}
                className="group cursor-pointer p-2.5 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-all flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                    {book.cover_image ? (
                      <img
                        src={book.cover_image}
                        alt={book.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <BookOpen className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h5 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-brand-500 transition-colors line-clamp-1">
                      {book.title}
                    </h5>
                    <p className="text-[11px] text-slate-500 line-clamp-1">by {book.author}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    status={book.available_copies > 0 ? 'AVAILABLE' : 'WAITING'}
                    size="xs"
                    text={book.available_copies > 0 ? `${book.available_copies} Available` : 'Reserved'}
                  />
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};

export default StudentDashboard;
