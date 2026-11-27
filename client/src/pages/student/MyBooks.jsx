import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookMarked,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Receipt,
  BookOpen,
  ArrowRight,
  RotateCcw,
  History,
  Sparkles,
  Info,
  Filter,
  Check,
  Bookmark
} from 'lucide-react';
import { transactionsApi, settingsApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/common/Modal';

export const MyBooks = () => {
  const navigate = useNavigate();
  const toast = useToast();

  const [filter, setFilter] = useState('ACTIVE'); // 'ALL' | 'ACTIVE' | 'DUE_SOON' | 'OVERDUE' | 'RETURNED'
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [maxRenewals, setMaxRenewals] = useState(2);
  const [renewingId, setRenewingId] = useState(null);

  // Renewal History Modal state
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedLoanForHistory, setSelectedLoanForHistory] = useState(null);
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const [transRes, setRes] = await Promise.all([
        transactionsApi.getAll({ limit: 100 }),
        settingsApi.getSettings().catch(() => null)
      ]);

      if (transRes.data?.success) {
        setLoans(transRes.data.transactions || []);
      }
      if (setRes?.data?.success && setRes.data.settings?.max_renewal_limit) {
        setMaxRenewals(parseInt(setRes.data.settings.max_renewal_limit, 10) || 2);
      }
    } catch {
      toast.error('Failed to load your borrowing records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, []);

  const calculateDaysRemaining = (dueDateStr) => {
    const due = new Date(dueDateStr);
    const today = new Date();
    due.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    const diff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return diff;
  };

  // Filter items
  const activeLoans = loans.filter((l) => l.status === 'ISSUED' || l.status === 'OVERDUE');
  const dueSoonLoans = activeLoans.filter((l) => {
    const days = calculateDaysRemaining(l.due_date);
    return days >= 0 && days <= 3 && l.status !== 'OVERDUE';
  });
  const overdueLoans = activeLoans.filter((l) => {
    const days = calculateDaysRemaining(l.due_date);
    return days < 0 || l.status === 'OVERDUE';
  });
  const returnedLoans = loans.filter((l) => l.status === 'RETURNED');

  const filteredLoans = (() => {
    switch (filter) {
      case 'ALL':
        return loans;
      case 'ACTIVE':
        return activeLoans;
      case 'DUE_SOON':
        return dueSoonLoans;
      case 'OVERDUE':
        return overdueLoans;
      case 'RETURNED':
        return returnedLoans;
      default:
        return activeLoans;
    }
  })();

  const handleRenewBook = async (loan) => {
    try {
      setRenewingId(loan.id);
      const res = await transactionsApi.renew(loan.id);
      if (res.data?.success) {
        toast.success(res.data.message || 'Book renewed successfully!');
        await fetchTransactions();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to renew book. Please check eligibility.');
    } finally {
      setRenewingId(null);
    }
  };

  const handleOpenRenewalHistory = async (loan) => {
    setSelectedLoanForHistory(loan);
    setHistoryModalOpen(true);
    try {
      setLoadingHistory(true);
      const res = await transactionsApi.getRenewals(loan.id);
      if (res.data?.success) {
        setHistoryList(res.data.renewals || []);
      }
    } catch {
      toast.error('Failed to load renewal history');
      setHistoryList([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in pb-16 max-w-6xl mx-auto">
      {/* Header & Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <BookMarked className="w-7 h-7 text-brand-600 dark:text-brand-400" />
            <span>My Borrowed Books & Circulation</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track active copies on loan, extend loans with one-click renewal, and review circulation audit logs
          </p>
        </div>

        {/* 5 Status Filter Buttons */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-2xl overflow-x-auto max-w-full">
          <button
            onClick={() => setFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              filter === 'ALL'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All ({loans.length})
          </button>
          <button
            onClick={() => setFilter('ACTIVE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              filter === 'ACTIVE'
                ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Active ({activeLoans.length})
          </button>
          <button
            onClick={() => setFilter('DUE_SOON')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              filter === 'DUE_SOON'
                ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Due Soon ({dueSoonLoans.length})
          </button>
          <button
            onClick={() => setFilter('OVERDUE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              filter === 'OVERDUE'
                ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Overdue ({overdueLoans.length})
          </button>
          <button
            onClick={() => setFilter('RETURNED')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              filter === 'RETURNED'
                ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Returned ({returnedLoans.length})
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="Retrieving loan records..." className="py-20" />
      ) : filteredLoans.length === 0 ? (
        <EmptyState
          icon={BookMarked}
          title={
            filter === 'OVERDUE'
              ? 'No overdue books!'
              : filter === 'DUE_SOON'
              ? 'No books due soon'
              : filter === 'RETURNED'
              ? 'No returned books yet'
              : 'No active loans'
          }
          description={
            filter === 'OVERDUE'
              ? 'Great job! None of your borrowed books are currently overdue.'
              : filter === 'DUE_SOON'
              ? 'You have no loans expiring in the next 3 days.'
              : 'You do not have any library records matching this filter.'
          }
          actionLabel="Discover Books in Catalog"
          onAction={() => navigate('/catalog')}
        />
      ) : (
        <div className="space-y-4">
          {filteredLoans.map((loan) => {
            const isReturned = loan.status === 'RETURNED';
            const daysLeft = calculateDaysRemaining(loan.due_date);
            const isOverdue = !isReturned && (daysLeft < 0 || loan.status === 'OVERDUE');
            const isDueSoon = !isReturned && !isOverdue && daysLeft >= 0 && daysLeft <= 3;
            const renewalCount = loan.renewal_count || 0;
            const canRenew = !isReturned && !isOverdue && renewalCount < maxRenewals;

            return (
              <div
                key={loan.id}
                className={`p-5 rounded-2xl border transition-all ${
                  isReturned
                    ? 'bg-white/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800'
                    : isOverdue
                    ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900/60 shadow-sm shadow-rose-500/5'
                    : isDueSoon
                    ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-900/60'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                      {loan.cover_image ? (
                        <img
                          src={loan.cover_image}
                          alt={loan.book_title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <BookOpen className="w-6 h-6 text-brand-600 dark:text-brand-400" />
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3
                          onClick={() => navigate(`/books/${loan.book_id}`)}
                          className="text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:text-brand-600 cursor-pointer"
                        >
                          {loan.book_title}
                        </h3>
                        <Badge status={loan.status} size="xs" />
                        {!isReturned && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              renewalCount >= maxRenewals
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : renewalCount > 0
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            Renewals: {renewalCount} / {maxRenewals}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Author: <span className="font-semibold text-slate-700 dark:text-slate-300">{loan.author || 'Catalogued Volume'}</span> • Shelf:{' '}
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {loan.shelf_location || 'General Stacks'}
                        </span>
                        {loan.category_name && (
                          <span> • <span className="text-brand-600 dark:text-brand-400 font-medium">{loan.category_name}</span></span>
                        )}
                      </p>

                      <div className="flex flex-wrap items-center gap-4 mt-3 text-xs">
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>Issued: {loan.issue_date?.split('T')[0]}</span>
                        </div>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Due Date: {loan.due_date?.split('T')[0]}</span>
                        </div>
                        {isReturned && loan.return_date && (
                          <div className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Returned: {loan.return_date?.split('T')[0]}</span>
                          </div>
                        )}
                        {renewalCount > 0 && (
                          <button
                            onClick={() => handleOpenRenewalHistory(loan)}
                            className="text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1 text-[11px] font-semibold"
                          >
                            <History className="w-3 h-3" />
                            View Renewal Log ({renewalCount})
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex md:flex-col items-center md:items-end justify-between gap-2.5 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800">
                    {isReturned ? (
                      <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        Completed Return
                      </span>
                    ) : isOverdue ? (
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {Math.abs(daysLeft)} Day(s) Overdue
                        </span>
                        <span className="text-[11px] text-rose-600 dark:text-rose-400 block mt-1 font-semibold">
                          Overdue fine applying • Ineligible for renewal
                        </span>
                      </div>
                    ) : isDueSoon ? (
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
                          <Clock className="w-3.5 h-3.5" />
                          Due in {daysLeft} Day(s)
                        </span>
                        <span className="text-[10px] text-slate-400 block mt-1">
                          Renew now to extend your borrow period
                        </span>
                      </div>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        {daysLeft} days remaining
                      </span>
                    )}

                    <div className="flex items-center gap-2">
                      {canRenew ? (
                        <Button
                          size="xs"
                          variant="primary"
                          icon={RotateCcw}
                          isLoading={renewingId === loan.id}
                          onClick={() => handleRenewBook(loan)}
                        >
                          Renew Book
                        </Button>
                      ) : renewalCount >= maxRenewals && !isOverdue && !isReturned ? (
                        <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-xl">
                          Renewal Limit Reached
                        </span>
                      ) : null}

                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => navigate(`/books/${loan.book_id}`)}
                      >
                        Details
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Renewal History Modal */}
      {historyModalOpen && (
        <Modal
          isOpen={historyModalOpen}
          onClose={() => setHistoryModalOpen(false)}
          title={`Loan Renewal Audit History • #${selectedLoanForHistory?.id}`}
          subtitle={`Book: ${selectedLoanForHistory?.book_title}`}
          maxWidth="max-w-xl"
        >
          <div className="space-y-4">
            {loadingHistory ? (
              <LoadingSpinner text="Fetching renewal audit records..." />
            ) : historyList.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No past renewals found for this transaction.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyList.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-800 dark:text-slate-200">
                        Renewal #{item.renewal_number}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        By: <span className="font-semibold">{item.renewed_by_name || 'System / Student'}</span> ({item.renewed_by_role || 'STUDENT'})
                      </p>
                      <span className="text-[10px] text-slate-400">
                        Timestamp: {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="text-right">
                      <div className="text-slate-400 line-through text-[11px]">
                        Old: {item.old_due_date?.split('T')[0]}
                      </div>
                      <div className="text-brand-600 dark:text-brand-400 font-bold text-xs flex items-center gap-1 justify-end">
                        <Check className="w-3.5 h-3.5" />
                        New Due: {item.new_due_date?.split('T')[0]}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default MyBooks;
