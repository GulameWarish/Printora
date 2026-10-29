import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { IndianRupee, Save, CheckCircle2, Clock, Trash2 } from 'lucide-react';
import { PriceSettings } from '../types';

interface AdminPricingProps {
  token: string;
}

export const AdminPricing: React.FC<AdminPricingProps> = ({ token }) => {
  const [pricing, setPricing] = useState<PriceSettings>({
    a4_bw_price: 2.0,
    a4_color_price: 10.0,
    a3_bw_price: 5.0,
    a3_color_price: 20.0,
    letter_bw_price: 2.0,
    letter_color_price: 10.0,
    legal_bw_price: 3.0,
    legal_color_price: 12.0,
    duplex_price_per_side: 1.5,
    service_charge: 0.0,
    minimum_order_amount: 2.0,
    file_retention_hours: 24,
    auto_delete_on_complete: 0,
  });

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    axios.get('/api/admin/settings', {
      headers: { Authorization: `Bearer ${token}` },
    }).then(res => {
      if (res.data?.pricing) setPricing(res.data.pricing);
    }).catch(err => console.error(err));
  }, [token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg(null);

    try {
      await axios.put('/api/admin/settings/pricing', pricing, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSuccessMsg('Price settings updated successfully!');
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update pricing');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Printing Price Configuration</h2>
          <p className="text-xs text-slate-500">
            Set rates per page for paper sizes and color types. Applies to all future customer orders.
          </p>
        </div>

        {successMsg && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Paper Rates Table */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Paper Size & Color Rates (₹ / Page)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* A4 */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <span className="font-bold text-xs text-slate-900">A4 Standard</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">B&W (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.a4_bw_price}
                    onChange={(e) => setPricing({ ...pricing, a4_bw_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">Color (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.a4_color_price}
                    onChange={(e) => setPricing({ ...pricing, a4_color_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
              </div>
            </div>

            {/* A3 */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <span className="font-bold text-xs text-slate-900">A3 Large Format</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">B&W (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.a3_bw_price}
                    onChange={(e) => setPricing({ ...pricing, a3_bw_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">Color (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.a3_color_price}
                    onChange={(e) => setPricing({ ...pricing, a3_color_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Letter */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <span className="font-bold text-xs text-slate-900">Letter Size</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">B&W (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.letter_bw_price}
                    onChange={(e) => setPricing({ ...pricing, letter_bw_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">Color (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.letter_color_price}
                    onChange={(e) => setPricing({ ...pricing, letter_color_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Legal */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <span className="font-bold text-xs text-slate-900">Legal Paper (Stamp)</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">B&W (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.legal_bw_price}
                    onChange={(e) => setPricing({ ...pricing, legal_bw_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-bold mb-1">Color (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={pricing.legal_color_price}
                    onChange={(e) => setPricing({ ...pricing, legal_color_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-white text-xs border border-slate-300 rounded-xl font-bold"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Extra Charges & Policy */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Duplex & Additional Fees
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Duplex Rate / Side (₹)</label>
              <input
                type="number"
                step="0.25"
                value={pricing.duplex_price_per_side}
                onChange={(e) => setPricing({ ...pricing, duplex_price_per_side: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"
              />
              <span className="text-[10px] text-slate-400">Discounted rate for 2nd side</span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Service Handling Fee (₹)</label>
              <input
                type="number"
                step="0.5"
                value={pricing.service_charge}
                onChange={(e) => setPricing({ ...pricing, service_charge: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"
              />
              <span className="text-[10px] text-slate-400">Added per print order (0 = none)</span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Minimum Order Amount (₹)</label>
              <input
                type="number"
                step="1"
                value={pricing.minimum_order_amount}
                onChange={(e) => setPricing({ ...pricing, minimum_order_amount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold"
              />
              <span className="text-[10px] text-slate-400">Minimum bill threshold</span>
            </div>
          </div>
        </div>

        {/* File Security & Retention Policy */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-600" />
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Customer File Security & Auto-Cleanup
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Auto-Delete Retention Period:
              </label>
              <select
                value={pricing.file_retention_hours}
                onChange={(e) => setPricing({ ...pricing, file_retention_hours: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-slate-50 font-semibold"
              >
                <option value={1}>1 Hour (High Security)</option>
                <option value={12}>12 Hours</option>
                <option value={24}>24 Hours (Standard)</option>
                <option value={48}>48 Hours (2 Days)</option>
                <option value={168}>7 Days</option>
              </select>
              <span className="text-[10px] text-slate-400">
                Customer files are purged permanently after this time.
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Immediate Delete on Print Complete:
              </label>
              <select
                value={pricing.auto_delete_on_complete}
                onChange={(e) => setPricing({ ...pricing, auto_delete_on_complete: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-slate-50 font-semibold"
              >
                <option value={0}>No (Keep for retention period)</option>
                <option value={1}>Yes (Purge instantly after printer finishes)</option>
              </select>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs rounded-2xl shadow-md shadow-brand-600/20 flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving Changes...' : 'Save Pricing Settings'}
        </button>
      </form>
    </div>
  );
};
