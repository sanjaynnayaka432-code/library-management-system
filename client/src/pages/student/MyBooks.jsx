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
  Info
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

  const [activeTab, setActiveTab] = useState('current'); // 'current' | 'history'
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

  const currentLoans = loans.filter((l) => l.status === 'ISSUED' || l.status === 'OVERDUE');
  const pastLoans = loans.filter((l) => l.status === 'RETURNED');

  const calculateDaysRemaining = (dueDateStr) => {
    const due = new Date(dueDateStr);
    const today = new Date();
    due.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    const diff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return diff;
  };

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
    <div className="space-y-6 animate-fade-in">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            My Borrowed Books & Circulation
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track active copies on loan, extend loans with one-click renewal, and review circulation audit logs
          </p>
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-2xl w-fit">
          <button
            onClick={() => setActiveTab('current')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'current'
                ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Currently Borrowed ({currentLoans.length})
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Borrowing History ({pastLoans.length})
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="Retrieving loan records..." className="py-20" />
      ) : activeTab === 'current' ? (
        currentLoans.length === 0 ? (
          <EmptyState
            icon={BookMarked}
            title="No active loans"
            description="You don't have any books currently borrowed from the library."
            actionLabel="Discover Books in Catalog"
            onAction={() => navigate('/catalog')}
          />
        ) : (
          <div className="space-y-4">
            {currentLoans.map((loan) => {
              const daysLeft = calculateDaysRemaining(loan.due_date);
              const isOverdue = daysLeft < 0 || loan.status === 'OVERDUE';
              const isDueSoon = !isOverdue && daysLeft >= 0 && daysLeft <= 3;
              const renewalCount = loan.renewal_count || 0;
              const canRenew = !isOverdue && renewalCount < maxRenewals;

              return (
                <div
                  key={loan.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    isOverdue
                      ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900/60 shadow-sm shadow-rose-500/5'
                      : isDueSoon
                      ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-900/60'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="p-3 rounded-2xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 shrink-0">
                        <BookOpen className="w-6 h-6" />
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
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Transaction ID: <span className="font-mono">#{loan.id}</span> • Shelf:{' '}
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {loan.shelf_location || 'General Stacks'}
                          </span>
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
                      {isOverdue ? (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {Math.abs(daysLeft)} Day(s) Overdue
                          </span>
                          <span className="text-[11px] text-rose-600 dark:text-rose-400 block mt-1 font-semibold">
                            Penalty applies • Ineligible for renewal
                          </span>
                        </div>
                      ) : isDueSoon ? (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
                            <Clock className="w-3.5 h-3.5" />
                            Due in {daysLeft} Day(s)
                          </span>
                          <span className="text-[10px] text-slate-400 block mt-1">
                            Renew now or return soon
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
                        ) : renewalCount >= maxRenewals && !isOverdue ? (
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
        )
      ) : pastLoans.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No completed returns yet"
          description="Books that you borrow and successfully return will appear here in your reading ledger."
        />
      ) : (
        <Card bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 border-b border-slate-100 dark:border-slate-800 font-semibold">
                <tr>
                  <th className="py-3 px-4">Tx ID</th>
                  <th className="py-3 px-4">Book Title</th>
                  <th className="py-3 px-4">Issue Date</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Return Date</th>
                  <th className="py-3 px-4 text-center">Renewals</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Fine Incurred</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pastLoans.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-slate-400">#{l.id}</td>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white max-w-xs truncate">
                      {l.book_title}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{l.issue_date?.split('T')[0]}</td>
                    <td className="py-3 px-4 text-slate-500">{l.due_date?.split('T')[0]}</td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium">
                      {l.return_date?.split('T')[0]}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="font-semibold text-slate-600 dark:text-slate-400">
                        {l.renewal_count || 0}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <Badge status={l.status} size="xs" />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {Number(l.fine_amount) > 0 ? (
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          ₹{Number(l.fine_amount).toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-slate-400">₹0.00</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Renewal Audit History Modal */}
      <Modal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        title="Loan Renewal Audit History"
        subtitle={selectedLoanForHistory ? `Transaction #${selectedLoanForHistory.id} — "${selectedLoanForHistory.book_title}"` : ''}
      >
        <div className="space-y-4">
          {loadingHistory ? (
            <LoadingSpinner text="Retrieving renewal ledger..." className="py-8" />
          ) : historyList.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No previous renewals recorded for this loan.
            </div>
          ) : (
            <div className="space-y-3">
              {historyList.map((entry, idx) => (
                <div
                  key={entry.id || idx}
                  className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span className="flex items-center gap-1.5 text-brand-600 dark:text-brand-400">
                      <RotateCcw className="w-3.5 h-3.5" />
                      Renewal #{entry.renewal_number || idx + 1}
                    </span>
                    <span className="text-slate-400 text-[11px] font-normal">
                      {new Date(entry.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-200/50 dark:border-slate-700/50 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">Previous Deadline:</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {entry.old_due_date?.split('T')[0]}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Extended Due Date:</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {entry.new_due_date?.split('T')[0]}
                      </span>
                    </div>
                  </div>
                  {entry.renewed_by_name && (
                    <div className="mt-2 text-[10px] text-slate-400">
                      Authorized by: <span className="font-semibold">{entry.renewed_by_name}</span> ({entry.renewed_by_role || 'Member'})
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button size="sm" variant="secondary" onClick={() => setHistoryModalOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default MyBooks;
