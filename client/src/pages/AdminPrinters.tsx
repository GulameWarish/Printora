import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Printer, CheckCircle2, AlertTriangle, RefreshCw, Star, Play } from 'lucide-react';
import { PrinterItem } from '../types';

interface AdminPrintersProps {
  token: string;
}

export const AdminPrinters: React.FC<AdminPrintersProps> = ({ token }) => {
  const [printers, setPrinters] = useState<PrinterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [testPrintingId, setTestPrintingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const fetchPrinters = async () => {
    try {
      const res = await axios.get('/api/printers');
      setPrinters(res.data.printers || []);
    } catch (err: any) {
      console.error('Failed to load printers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPrinters();
    const interval = setInterval(fetchPrinters, 8000);
    return () => clearInterval(interval);
  }, []);

  const handleSetDefault = async (printerId: string) => {
    try {
      await axios.post(`/api/printers/${printerId}/set-default`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setStatusMsg('Default printer updated successfully.');
      fetchPrinters();
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to set default printer');
    }
  };

  const handleTestPrint = async (printer: PrinterItem) => {
    setTestPrintingId(printer.id);
    setStatusMsg(null);
    try {
      const res = await axios.post('/api/printers/test-print', { printerName: printer.name }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setStatusMsg(`Test page dispatched to "${printer.name}"!`);
      setTimeout(() => setStatusMsg(null), 5000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Test print failed');
    } finally {
      setTestPrintingId(null);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Windows Printers Management</h2>
          <p className="text-xs text-slate-500">
            Detected physical and virtual printers connected to the shop laptop.
          </p>
        </div>

        <button
          onClick={fetchPrinters}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Printers
        </button>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{statusMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-slate-400">Loading printers...</div>
      ) : printers.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center">
          <Printer className="w-12 h-12 text-slate-300 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-slate-700">No Windows Printers Detected</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
            Ensure the Windows Print Agent is running on the shop laptop (`scripts/start-all.bat`).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {printers.map((p) => (
            <div
              key={p.id}
              className={`bg-white rounded-3xl p-5 border shadow-xs relative transition-all ${
                p.isDefault ? 'border-brand-500 ring-2 ring-brand-500/10' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                    p.isDefault ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    <Printer className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{p.display_name || p.name}</h4>
                    <p className="text-[11px] text-slate-400 font-mono">{p.driver_name || p.name}</p>
                  </div>
                </div>

                {p.isDefault && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 text-brand-700 border border-brand-200">
                    <Star className="w-3 h-3 fill-brand-600 text-brand-600" />
                    Default
                  </span>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${
                    p.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-rose-500'
                  }`} />
                  <span className="font-semibold text-slate-700">{p.status}</span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-500">{p.isColor ? 'Color' : 'Monochrome'}</span>
                </div>

                <div className="flex items-center gap-2">
                  {!p.isDefault && (
                    <button
                      onClick={() => handleSetDefault(p.id)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors"
                    >
                      Set Default
                    </button>
                  )}

                  <button
                    onClick={() => handleTestPrint(p)}
                    disabled={testPrintingId === p.id}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-brand-600 text-white rounded-xl text-[11px] font-bold flex items-center gap-1 shadow-xs transition-colors"
                  >
                    <Play className="w-3 h-3" />
                    {testPrintingId === p.id ? 'Sending...' : 'Test Print'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
