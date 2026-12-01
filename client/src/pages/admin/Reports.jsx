import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart3,
  Download,
  Calendar,
  Printer,
  BookOpen,
  Users,
  CheckCircle,
  Receipt,
  TrendingUp,
  FileSpreadsheet,
  FileText,
  Clock,
  ArrowDownToLine,
  Layers,
  Sparkles,
  PieChart as PieIcon,
  RefreshCw,
  AlertOctagon,
  Percent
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
import { reportsApi } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#64748b'];

const REPORT_DEFINITIONS = [
  {
    type: 'books',
    title: 'Complete Book Inventory',
    description: 'All titles, ISBNs, authors, publishers, shelf locations, and stock levels',
    icon: BookOpen,
    color: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-950/60'
  },
  {
    type: 'students',
    title: 'Student Directory',
    description: 'Enrolled cardholders, account status, lifetime borrows, and active dues',
    icon: Users,
    color: 'text-purple-500 bg-purple-50 dark:bg-purple-950/60'
  },
  {
    type: 'history',
    title: 'Comprehensive Circulation History',
    description: 'Complete audit log of all historical loans, returns, and extensions',
    icon: Clock,
    color: 'text-blue-500 bg-blue-50 dark:bg-blue-950/60'
  },
  {
    type: 'active-loans',
    title: 'Currently Borrowed Books',
    description: 'Live loans, due dates, renewal counts, and borrower contacts',
    icon: CheckCircle,
    color: 'text-cyan-500 bg-cyan-50 dark:bg-cyan-950/60'
  },
  {
    type: 'overdue',
    title: 'Overdue Delinquency Report',
    description: 'Transactions exceeding loan deadlines, days late, and assessed fines',
    icon: AlertOctagon,
    color: 'text-rose-500 bg-rose-50 dark:bg-rose-950/60'
  },
  {
    type: 'reservations',
    title: 'Reservation Waitlist Records',
    description: 'Active and fulfilled hold requests, priority timestamps, and fulfillment',
    icon: Layers,
    color: 'text-violet-500 bg-violet-50 dark:bg-violet-950/60'
  },
  {
    type: 'fines',
    title: 'Fine Assessment & Collections',
    description: 'Overdue penalties, payment receipts, collector audits, and outstanding dues',
    icon: Receipt,
    color: 'text-amber-500 bg-amber-50 dark:bg-amber-950/60'
  },
  {
    type: 'monthly-activity',
    title: 'Monthly Library Activity Matrix',
    description: 'Aggregated monthly checkouts, return volumes, and velocity metrics',
    icon: TrendingUp,
    color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/60'
  }
];

export const Reports = () => {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [timeframe, setTimeframe] = useState('6m');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [exportingType, setExportingType] = useState(null);

  const toast = useToast();

  const fetchAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const params = { range: timeframe };
      if (timeframe === 'custom') {
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
      }
      const res = await reportsApi.getAnalytics(params);
      if (res.data?.success) {
        setAnalytics(res.data.analytics);
      }
    } catch {
      toast.error('Failed to load institutional analytics');
    } finally {
      setLoading(false);
    }
  }, [timeframe, startDate, endDate, toast]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleDownload = async (type, format = 'csv') => {
    try {
      setExportingType(`${type}-${format}`);
      const params = { format };
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await reportsApi.exportReport(type, params);

      if (format === 'csv') {
        const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `libxverse_${type}_report_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast.success(`Exported ${type} report to CSV`);
      } else {
        const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(res.data, null, 2));
        const link = document.createElement('a');
        link.href = dataStr;
        link.setAttribute('download', `libxverse_${type}_report_${new Date().toISOString().split('T')[0]}.json`);
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast.success(`Exported ${type} report to JSON`);
      }
    } catch {
      toast.error(`Failed to export ${type} report`);
    } finally {
      setExportingType(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading && !analytics) {
    return <LoadingSpinner text="Crunching institutional analytics..." size="lg" className="min-h-[60vh]" />;
  }

  const {
    monthlyTrends = [],
    bookPopularity = [],
    categoryPopularity = [],
    mostActiveStudents = [],
    inventoryUtilization = { total: 0, borrowed: 0, available: 0, rate: 0 },
    fineTrends = [],
    summary = {}
  } = analytics || {};

  return (
    <div className="space-y-6 animate-fade-in print:p-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full bg-brand-500/10 border border-brand-500/20 text-brand-600 dark:text-brand-300 text-[10px] font-extrabold uppercase tracking-widest flex items-center gap-1">
              <BarChart3 className="w-3 h-3" />
              Intelligence & Audits
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Institutional Analytics & Export Center
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Circulation trends, subject matter distribution, student engagement, and downloadable institutional audits
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={Printer}
            onClick={handlePrint}
          >
            Print Overview
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={ArrowDownToLine}
            onClick={() => handleDownload('books', 'csv')}
          >
            Export All Books
          </Button>
        </div>
      </div>

      {/* Dynamic Timeframe Selector */}
      <Card className="p-4 print:hidden" bodyClassName="p-0">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-brand-600" />
              Analysis Window:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: '7d', label: 'Last 7 Days' },
                { key: '30d', label: 'Last 30 Days' },
                { key: '3m', label: 'Last 3 Months' },
                { key: '6m', label: 'Last 6 Months' },
                { key: '12m', label: 'Last 12 Months' },
                { key: 'custom', label: 'Custom Range' },
              ].map((tf) => (
                <button
                  key={tf.key}
                  onClick={() => setTimeframe(tf.key)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all text-xs ${
                    timeframe === tf.key
                      ? 'bg-brand-600 text-white shadow-sm shadow-brand-500/20'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          {timeframe === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                placeholder="Start Date"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                placeholder="End Date"
              />
              <Button size="xs" variant="primary" onClick={fetchAnalytics}>
                Apply
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* KPI Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Catalog Inventory</p>
          <p className="text-xl font-black text-slate-900 dark:text-white mt-1">
            {inventoryUtilization.total || 0}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Total Physical Copies</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Inventory In Circulation</p>
          <p className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {inventoryUtilization.borrowed || 0}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Currently on loan</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Utilization Rate</p>
          <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {inventoryUtilization.rate || 0}%
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Holding efficiency</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Period Borrows</p>
          <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-1">
            {summary.periodTransactions || 0}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Circulation events</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Collected Dues</p>
          <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            ₹{Number(summary.totalCollectedFines || 0).toFixed(0)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Settled penalty revenue</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Unsettled Fines</p>
          <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
            ₹{Number(summary.totalPendingFines || 0).toFixed(0)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">Outstanding fines</p>
        </div>
      </div>

      {/* Visual Analytics Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Circulation Volume Area Chart */}
        <Card
          title="Circulation Trends (Checkouts vs. Returns)"
          subtitle="Monthly borrowing volume and return resolution rate"
        >
          <div className="h-64 sm:h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyTrends} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="areaBorrows" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="areaReturns" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1e293b',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#fff',
                    fontSize: '12px'
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Area type="monotone" dataKey="borrows" name="Checkouts" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#areaBorrows)" />
                <Area type="monotone" dataKey="returns" name="Returns" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#areaReturns)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Category Circulation Breakdown Pie Chart */}
        <Card
          title="Circulation by Subject Discipline"
          subtitle="Proportion of book loans grouped by category"
        >
          <div className="h-64 sm:h-72 w-full flex flex-col items-center justify-center">
            {categoryPopularity.length === 0 ? (
              <p className="text-slate-400 text-xs">No category circulation records in this window.</p>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="80%">
                  <PieChart>
                    <Pie
                      data={categoryPopularity}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="borrow_count"
                      nameKey="category"
                    >
                      {categoryPopularity.map((_, index) => (
                        <Cell key={`cat-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#1e293b',
                        borderColor: '#334155',
                        borderRadius: '0.75rem',
                        color: '#fff',
                        fontSize: '12px'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="w-full flex flex-wrap gap-2 justify-center px-2 text-[10px] text-slate-500">
                  {categoryPopularity.slice(0, 5).map((cat, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                      <span className="truncate max-w-[90px]">{cat.category} ({cat.borrow_count})</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </Card>

        {/* Book Popularity Bar Chart */}
        <Card
          title="Most In-Demand Titles"
          subtitle="Top titles by checkout count within selected timeframe"
        >
          <div className="h-64 sm:h-72 w-full pt-2">
            {bookPopularity.length === 0 ? (
              <p className="text-slate-400 text-xs py-20 text-center">No borrowing data in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bookPopularity} margin={{ top: 5, right: 10, left: -20, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis
                    dataKey="title"
                    angle={-20}
                    textAnchor="end"
                    interval={0}
                    height={40}
                    tick={{ fontSize: 9 }}
                    tickFormatter={(t) => (t.length > 14 ? `${t.substring(0, 12)}...` : t)}
                  />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1e293b',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                      color: '#fff',
                      fontSize: '12px'
                    }}
                  />
                  <Bar dataKey="borrow_count" name="Circulation Count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        {/* Fine Trends Bar Chart */}
        <Card
          title="Fine Collections & Assessments"
          subtitle="Historical penalty assessments vs. recovered amounts"
        >
          <div className="h-64 sm:h-72 w-full pt-2">
            {fineTrends.length === 0 ? (
              <p className="text-slate-400 text-xs py-20 text-center">No fine activity recorded in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fineTrends} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1e293b',
                      borderColor: '#334155',
                      borderRadius: '0.75rem',
                      color: '#fff',
                      fontSize: '12px'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar dataKey="assessed" name="Assessed (₹)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collected" name="Collected (₹)" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>
      </div>

      {/* Downloadable Institutional Reports Section */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <ArrowDownToLine className="w-5 h-5 text-brand-600" />
              Institutional Audit & Download Center
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Generate formatted CSV and JSON institutional reports adhering to the selected filters
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {REPORT_DEFINITIONS.map((def) => {
            const Icon = def.icon;
            const isExportingCSV = exportingType === `${def.type}-csv`;
            const isExportingJSON = exportingType === `${def.type}-json`;

            return (
              <div
                key={def.type}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-brand-500/40 transition-all duration-200"
              >
                <div>
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 border border-slate-100 dark:border-slate-800">
                    <span className={`p-2 rounded-lg ${def.color}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white tracking-tight">
                    {def.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {def.description}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <Button
                    size="xs"
                    variant="outline"
                    icon={FileSpreadsheet}
                    isLoading={isExportingCSV}
                    onClick={() => handleDownload(def.type, 'csv')}
                    className="flex-1 text-[11px]"
                  >
                    CSV
                  </Button>
                  <Button
                    size="xs"
                    variant="secondary"
                    icon={FileText}
                    isLoading={isExportingJSON}
                    onClick={() => handleDownload(def.type, 'json')}
                    className="flex-1 text-[11px]"
                  >
                    JSON
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Reports;
