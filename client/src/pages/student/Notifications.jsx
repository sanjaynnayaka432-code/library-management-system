import React, { useState, useEffect } from 'react';
import {
  Bell,
  CheckCheck,
  Clock,
  Info,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  BookOpen,
  Bookmark,
  Receipt,
  DollarSign,
  Sparkles,
  Filter
} from 'lucide-react';
import { notificationsApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';

export const StudentNotifications = () => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL'); // 'ALL', 'UNREAD'
  const toast = useToast();

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const res = await notificationsApi.getAll();
      if (res.data?.success) {
        setNotifications(res.data.notifications || []);
      }
    } catch {
      toast.error('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleMarkAsRead = async (id) => {
    try {
      await notificationsApi.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n))
      );
      toast.success('Notification marked as read');
    } catch {
      toast.error('Failed to update notification');
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await notificationsApi.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      toast.success('All notifications marked as read');
    } catch {
      toast.error('Failed to mark all as read');
    }
  };

  const getNotificationIcon = (n) => {
    const title = (n.title || '').toLowerCase();
    const type = (n.type || '').toUpperCase();
    if (title.includes('renew') || type === 'LOAN_RENEWED') {
      return <RotateCcw className="w-5 h-5 text-indigo-500" />;
    }
    if (title.includes('overdue') || type === 'OVERDUE') {
      return <AlertTriangle className="w-5 h-5 text-rose-500" />;
    }
    if (title.includes('due date') || title.includes('approaching') || type === 'DUE_SOON') {
      return <Clock className="w-5 h-5 text-amber-500" />;
    }
    if (title.includes('issued') || type === 'BOOK_ISSUED') {
      return <BookOpen className="w-5 h-5 text-emerald-500" />;
    }
    if (title.includes('reservation') && (title.includes('available') || title.includes('fulfill'))) {
      return <Bookmark className="w-5 h-5 text-purple-500" />;
    }
    if (title.includes('fine payment') || title.includes('acknowledged') || type === 'FINE_PAID') {
      return <DollarSign className="w-5 h-5 text-emerald-500" />;
    }
    if (title.includes('fine') || type === 'FINE_GENERATED') {
      return <Receipt className="w-5 h-5 text-amber-500" />;
    }
    if (type === 'SUCCESS') {
      return <CheckCircle2 className="w-5 h-5 text-emerald-500" />;
    }
    return <Sparkles className="w-5 h-5 text-brand-500" />;
  };

  const filteredNotifications = filter === 'UNREAD' 
    ? notifications.filter((n) => !n.is_read) 
    : notifications;

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Notification Center
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Personal circulation receipts, due date notices, reservation alerts, and fine statements
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Unread Filter Toggle */}
          <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setFilter('ALL')}
              className={`px-3 py-1 rounded-lg transition-all ${
                filter === 'ALL'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              onClick={() => setFilter('UNREAD')}
              className={`px-3 py-1 rounded-lg transition-all ${
                filter === 'UNREAD'
                  ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Unread ({notifications.filter((n) => !n.is_read).length})
            </button>
          </div>

          {notifications.some((n) => !n.is_read) && (
            <Button
              variant="outline"
              size="sm"
              icon={CheckCheck}
              onClick={handleMarkAllAsRead}
            >
              Mark All Read
            </Button>
          )}
        </div>
      </div>

      <Card bodyClassName="p-0">
        {loading ? (
          <LoadingSpinner text="Retrieving student notifications..." className="py-16" />
        ) : filteredNotifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={filter === 'UNREAD' ? 'No unread alerts' : 'No notifications yet'}
            description={
              filter === 'UNREAD'
                ? 'You have read all your notifications!'
                : 'You have no circulation notices at this moment.'
            }
            className="m-6"
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredNotifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex items-start justify-between gap-4 transition-colors ${
                  !n.is_read
                    ? 'bg-brand-50/40 dark:bg-brand-950/20'
                    : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/30'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-sm shrink-0">
                    {getNotificationIcon(n)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {n.title}
                      </h4>
                      {!n.is_read && (
                        <span className="w-2 h-2 rounded-full bg-brand-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {n.message}
                    </p>
                    <span className="text-[10px] text-slate-400 mt-2 block">
                      {new Date(n.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>

                {!n.is_read && (
                  <Button
                    variant="ghost"
                    size="xs"
                    icon={CheckCheck}
                    onClick={() => handleMarkAsRead(n.id)}
                    className="shrink-0"
                  >
                    Read
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

export default StudentNotifications;

