import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { IndianRupee, Layers, Download, Calendar, BarChart3, TrendingUp, CheckCircle } from 'lucide-react';

interface AdminReportsProps {
  token: string;
}

export const AdminReports: React.FC<AdminReportsProps> = ({ token }) => {
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`/api/admin/reports?period=${period}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setReportData(res.data);
    } catch (err: any) {
      console.error('Failed to fetch reports:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [token, period]);

  const handleDownloadCSV = () => {
    window.open(`/api/admin/reports/csv?token=${token}`, '_blank');
  };

  const stats = reportData?.stats;

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Sales & Printing Reports</h2>
          <p className="text-xs text-slate-500">
            Comprehensive audit register of prints, cash vs UPI revenues, and paper consumption.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Period selector */}
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
            {(['today', 'week', 'month'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-lg capitalize transition-colors ${
                  period === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p === 'today' ? 'Today' : p === 'week' ? 'Last 7 Days' : 'Last 30 Days'}
              </button>
            ))}
          </div>

          <button
            onClick={handleDownloadCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Revenue</span>
          <p className="text-2xl font-black text-slate-900 mt-1">
            ₹{stats?.total_sales ? Number(stats.total_sales).toFixed(2) : '0.00'}
          </p>
          <div className="mt-2 text-[11px] text-slate-500 space-y-0.5">
            <p>Cash: ₹{stats?.cash_sales ? Number(stats.cash_sales).toFixed(2) : '0.00'}</p>
            <p>Online: ₹{stats?.online_sales ? Number(stats.online_sales).toFixed(2) : '0.00'}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Printed Pages</span>
          <p className="text-2xl font-black text-brand-600 mt-1">
            {stats?.total_pages_printed || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-2">
            Consumed across {stats?.total_sheets_printed || 0} sheets
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Orders</span>
          <p className="text-2xl font-black text-slate-900 mt-1">
            {stats?.total_orders || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-2">
            Completed: {stats?.completed_orders || 0}
          </p>
        </div>

        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Completion Rate</span>
          <p className="text-2xl font-black text-emerald-600 mt-1">
            {stats?.total_orders > 0
              ? `${Math.round(((stats?.completed_orders || 0) / stats.total_orders) * 100)}%`
              : '100%'}
          </p>
          <p className="text-[11px] text-slate-500 mt-2">
            Cancelled: {stats?.cancelled_orders || 0}
          </p>
        </div>
      </div>

      {/* Daily Revenue Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
            Daily Revenue Breakdown
          </h3>
          <span className="text-xs text-slate-500 font-medium">Aggregated by Date</span>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold">
            <tr>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Orders Count</th>
              <th className="py-3 px-4 text-right">Revenue (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium">
            {reportData?.dailyBreakdown?.length === 0 ? (
              <tr>
                <td colSpan={3} className="py-8 text-center text-slate-400">
                  No print orders recorded for this period.
                </td>
              </tr>
            ) : (
              reportData?.dailyBreakdown?.map((day: any) => (
                <tr key={day.day} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono font-bold text-slate-900">{day.day}</td>
                  <td className="py-3 px-4 text-slate-700">{day.orders_count} orders</td>
                  <td className="py-3 px-4 text-right font-black text-emerald-600 text-sm">
                    ₹{Number(day.daily_revenue).toFixed(2)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
