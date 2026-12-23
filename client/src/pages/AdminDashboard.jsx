import React, { useState, useEffect } from 'react';
import axios from 'axios';
import io from 'socket.io-client';
import { Printer, IndianRupee, RefreshCw, CheckCircle2, Clock, Camera, Ban, RotateCcw, Search, Layers, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { useTranslation } from '../i18n';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
function playOrderChime() {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(659.25, audioCtx.currentTime);
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + 0.35);
    }
    catch { }
}
export const AdminDashboard = ({ token }) => {
    const { t } = useTranslation();
    const [orders, setOrders] = useState([]);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    // Cash Confirmation Modal state
    const [selectedCashOrder, setSelectedCashOrder] = useState(null);
    const [cashReceivedInput, setCashReceivedInput] = useState('');
    const [cashNotes, setCashNotes] = useState('');
    const [isConfirmingCash, setIsConfirmingCash] = useState(false);
    const [receiptPhotoFile, setReceiptPhotoFile] = useState(null);
    const [receiptPhotoPreview, setReceiptPhotoPreview] = useState(null);
    const [isCameraOpen, setIsCameraOpen] = useState(false);
    // View order files modal
    const [viewingOrder, setViewingOrder] = useState(null);
    const fetchDashboardData = async () => {
        try {
            const authHeader = { headers: { Authorization: `Bearer ${token}` } };
            const [ordersRes, reportsRes] = await Promise.all([
                axios.get(`/api/admin/orders?status=${statusFilter}&search=${encodeURIComponent(searchQuery)}`, authHeader),
                axios.get('/api/admin/reports?period=today', authHeader),
            ]);
            setOrders(ordersRes.data.orders || []);
            setStats(reportsRes.data.stats || null);
        }
        catch (err) {
            console.error('Failed to fetch dashboard data:', err);
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        fetchDashboardData();
        const socket = io(window.__PRINTORA_API_URL__ || undefined);
        socket.emit('join:admin');
        socket.on('admin:order_updated', () => {
            playOrderChime();
            fetchDashboardData();
        });
        const interval = setInterval(fetchDashboardData, 5000);
        return () => {
            socket.disconnect();
            clearInterval(interval);
        };
    }, [token, statusFilter, searchQuery]);
    const openCashConfirmation = (order) => {
        setSelectedCashOrder(order);
        setCashReceivedInput(String(order.total_amount));
        setCashNotes('');
        setReceiptPhotoFile(null);
        setReceiptPhotoPreview(null);
    };
    const handleConfirmCashPayment = async () => {
        if (!selectedCashOrder)
            return;
        setIsConfirmingCash(true);
        try {
            const formData = new FormData();
            formData.append('receivedAmount', cashReceivedInput);
            formData.append('notes', cashNotes);
            if (receiptPhotoFile) {
                formData.append('receiptPhoto', receiptPhotoFile);
            }
            await axios.post(`/api/admin/orders/${selectedCashOrder.id}/confirm-cash`, formData, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data',
                },
            });
            setSelectedCashOrder(null);
            fetchDashboardData();
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to confirm cash payment');
        }
        finally {
            setIsConfirmingCash(false);
        }
    };
    const handleConfirmUpi = async (orderId, amount) => {
        if (!confirm(`Confirm that you received ₹${amount.toFixed(2)} via UPI on your phone and start printing?`))
            return;
        try {
            await axios.post(`/api/admin/orders/${orderId}/confirm-upi`, {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            fetchDashboardData();
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to confirm UPI payment');
        }
    };
    const handleMarkCollected = async (orderId, tokenNumber, expectedPin) => {
        const enteredPin = prompt(`Verify 4-Digit Secret Pickup PIN for Token ${tokenNumber || orderId}${expectedPin ? ` (Expected: ${expectedPin})` : ''}:`, expectedPin || '');
        if (enteredPin === null)
            return;
        try {
            await axios.post(`/api/admin/orders/${orderId}/mark-collected`, { pin: enteredPin }, {
                headers: { Authorization: `Bearer ${token}` },
            });
            fetchDashboardData();
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to mark order as collected');
        }
    };
    const handleReprint = async (orderId) => {
        if (!confirm(`Are you sure you want to resend Order #${orderId} to the printer?`))
            return;
        try {
            await axios.post(`/api/admin/orders/${orderId}/reprint`, {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            fetchDashboardData();
        }
        catch (err) {
            alert(err.response?.data?.error || 'Reprint failed');
        }
    };
    const handleMarkRefunded = async (orderId) => {
        if (!confirm(`Confirm that you have sent the refund for Order #${orderId}?`))
            return;
        try {
            await axios.post(`/api/admin/orders/${orderId}/mark-refunded`, {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            fetchDashboardData();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to mark refunded');
        }
    };
    const handleCancelOrder = async (orderId) => {
        if (!confirm(`Are you sure you want to cancel Order #${orderId}?`))
            return;
        try {
            await axios.post(`/api/admin/orders/${orderId}/cancel`, {}, {
                headers: { Authorization: `Bearer ${token}` },
            });
            fetchDashboardData();
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to cancel order');
        }
    };
    const changeReturned = selectedCashOrder
        ? Math.max(0, (Number(cashReceivedInput) || 0) - Number(selectedCashOrder.total_amount))
        : 0;
    return (<div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Today's Sales */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Today's Sales</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <IndianRupee className="w-4 h-4"/>
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900">
            ₹{stats?.total_sales ? Number(stats.total_sales).toFixed(2) : '0.00'}
          </p>
          <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500">
            <span>Cash: ₹{stats?.cash_sales ? Number(stats.cash_sales).toFixed(0) : '0'}</span>
            <span>•</span>
            <span>Online: ₹{stats?.online_sales ? Number(stats.online_sales).toFixed(0) : '0'}</span>
          </div>
        </div>

        {/* Total Sheets Printed */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Sheets Printed</span>
            <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <Layers className="w-4 h-4"/>
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900">
            {stats?.total_sheets_printed || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {stats?.total_pages_printed || 0} total pages printed
          </p>
        </div>

        {/* Cash Pending Orders */}
        <div className="bg-white p-4 rounded-3xl border border-amber-200 shadow-xs bg-amber-50/20">
          <div className="flex items-center justify-between text-amber-700 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Cash Pending</span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Clock className="w-4 h-4"/>
            </div>
          </div>
          <p className="text-2xl font-black text-amber-700">
            {orders.filter(o => o.status === 'CASH_PENDING').length}
          </p>
          <p className="text-[11px] text-amber-600 font-medium mt-1">
            Requires operator cash verification
          </p>
        </div>

        {/* Completed Orders */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Completed</span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4"/>
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900">
            {stats?.completed_orders || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Successful print jobs
          </p>
        </div>

        {/* Total Orders Today */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-xs col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Total Orders</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Printer className="w-4 h-4"/>
            </div>
          </div>
          <p className="text-2xl font-black text-slate-900">
            {stats?.total_orders || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Created via mobile QR scans
          </p>
        </div>
      </div>

      {/* Orders Management Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Table Filters & Search */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
            {[
            { id: 'ALL', label: 'All Orders' },
            { id: 'CASH_PENDING', label: 'Cash Pending' },
            { id: 'PRINTING', label: 'Printing' },
            { id: 'COMPLETED', label: 'Completed' },
        ].map(tab => (<button key={tab.id} onClick={() => setStatusFilter(tab.id)} className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${statusFilter === tab.id
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                {tab.label}
              </button>))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"/>
              <input type="text" placeholder="Search Order ID, name or phone..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:border-brand-500"/>
            </div>
            <button onClick={fetchDashboardData} className="p-2 text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl" title="Refresh Queue">
              <RefreshCw className="w-4 h-4"/>
            </button>
          </div>
        </div>

        {/* Table View */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 uppercase font-bold text-[10px]">
              <tr>
                <th className="py-3 px-4">Order ID</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Specs</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Print Status</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {orders.length === 0 ? (<tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No orders match the selected criteria.
                  </td>
                </tr>) : (orders.map((o) => (<tr key={o.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      #{o.id}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-800">{o.customer_name || 'Guest'}</p>
                      {o.customer_phone && <p className="text-[10px] text-slate-400">{o.customer_phone}</p>}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <span>{o.total_pages} pgs ({o.total_sheets} sheets)</span>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      ₹{o.total_amount.toFixed(2)}
                    </td>
                    <td className="py-3 px-4">
                      {o.payment_status === 'PAID' ? (<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3"/>
                          PAID ({o.payment_method})
                        </span>) : o.payment_status === 'REFUND_PENDING' ? (<div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 animate-pulse">
                            <AlertCircle className="w-3 h-3"/>
                            REFUND DUE (2m)
                          </span>
                          {o.customer_upi_id && <span className="text-[10px] font-mono text-rose-700">To: {o.customer_upi_id}</span>}
                        </div>) : o.payment_status === 'REFUNDED' ? (<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                          REFUNDED
                        </span>) : o.payment_status === 'CASH_PENDING' ? (<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                          <Clock className="w-3 h-3"/>
                          CASH PENDING
                        </span>) : (<span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                          UNPAID
                        </span>)}
                    </td>
                    <td className="py-3 px-4">
                      {o.status === 'COMPLETED' ? (<span className="text-emerald-600 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5"/>
                          Printed
                        </span>) : ['SENDING_TO_PRINTER', 'PRINTING'].includes(o.status) ? (<span className="text-brand-600 font-bold flex items-center gap-1 animate-pulse">
                          <Printer className="w-3.5 h-3.5"/>
                          Printing...
                        </span>) : o.status === 'CASH_PENDING' ? (<span className="text-amber-600 font-semibold">
                          Awaiting Cash
                        </span>) : o.status === 'CANCELLED' ? (<span className="text-rose-500 font-medium">Cancelled</span>) : (<span className="text-slate-500">{o.status}</span>)}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* If cash pending, show prominent CONFIRM CASH button */}
                        {o.status === 'CASH_PENDING' && (<button onClick={() => openCashConfirmation(o)} className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] rounded-xl flex items-center gap-1 shadow-xs transition-transform active:scale-95">
                            <IndianRupee className="w-3.5 h-3.5"/>
                            Confirm Cash
                          </button>)}

                        {/* If Refund Pending (print failed after payment), show Mark Refunded */}
                        {o.payment_status === 'REFUND_PENDING' && (<button onClick={() => handleMarkRefunded(o.id)} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] rounded-xl flex items-center gap-1 shadow-xs transition-transform active:scale-95">
                            <CheckCircle2 className="w-3.5 h-3.5"/>
                            Mark Refunded
                          </button>)}

                        {/* Reprint button */}
                        {o.payment_status === 'PAID' && (<button onClick={() => handleReprint(o.id)} className="p-1.5 text-slate-500 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors" title="Reprint Job">
                            <RotateCcw className="w-3.5 h-3.5"/>
                          </button>)}

                        {/* Cancel order */}
                        {!['COMPLETED', 'CANCELLED'].includes(o.status) && (<button onClick={() => handleCancelOrder(o.id)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Cancel Order">
                            <Ban className="w-3.5 h-3.5"/>
                          </button>)}

                        {/* Tracking Link */}
                        <a href={`#/track/${o.id}`} target="_blank" rel="noreferrer" className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg" title="Open Customer Tracking View">
                          <ArrowUpRight className="w-3.5 h-3.5"/>
                        </a>
                      </div>
                    </td>
                  </tr>)))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CONFIRM CASH PAYMENT MODAL */}
      {selectedCashOrder && (<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center">
                  <IndianRupee className="w-5 h-5"/>
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Confirm Counter Cash</h3>
                  <p className="text-[11px] text-slate-500">Order #{selectedCashOrder.id}</p>
                </div>
              </div>
              <button onClick={() => setSelectedCashOrder(null)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            {/* Bill Info */}
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <span className="font-bold text-slate-900">{selectedCashOrder.customer_name || 'Guest'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Bill Expected:</span>
                <span className="font-extrabold text-brand-600 text-sm">
                  ₹{Number(selectedCashOrder.total_amount).toFixed(2)}
                </span>
              </div>
            </div>

            {/* Cash Received & Change Calculation */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cash Amount Received (₹):
                </label>
                <input type="number" step="0.5" value={cashReceivedInput} onChange={(e) => setCashReceivedInput(e.target.value)} className="w-full px-3 py-2 text-base font-extrabold text-slate-900 border border-slate-300 rounded-xl focus:border-brand-500 focus:outline-hidden"/>
              </div>

              {changeReturned > 0 && (<div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-800">Change to Return to Customer:</span>
                  <span className="text-base font-black text-emerald-700">₹{changeReturned.toFixed(2)}</span>
                </div>)}

              {/* Photo Proof / Webcam capture */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Receipt / Cash Photo Proof (Optional):
                </label>
                {receiptPhotoPreview ? (<div className="relative inline-block mt-1">
                    <img src={receiptPhotoPreview} alt="Receipt preview" className="w-24 h-24 object-cover rounded-xl border border-slate-200 shadow-xs"/>
                    <button type="button" onClick={() => {
                    setReceiptPhotoFile(null);
                    setReceiptPhotoPreview(null);
                }} className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs">
                      ✕
                    </button>
                  </div>) : (<button type="button" onClick={() => setIsCameraOpen(true)} className="w-full py-2.5 px-3 border border-dashed border-slate-300 hover:border-brand-500 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 flex items-center justify-center gap-2 transition-colors">
                    <Camera className="w-4 h-4 text-brand-600"/>
                    Take Photo with Laptop / Web Camera
                  </button>)}
              </div>
            </div>

            {/* Warning Note */}
            <p className="text-[10px] text-slate-400 italic">
              Notice: Clicking confirm will immediately verify this order and trigger the Windows print agent on this laptop to start printing.
            </p>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setSelectedCashOrder(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl">
                Cancel
              </button>
              <button type="button" onClick={handleConfirmCashPayment} disabled={isConfirmingCash} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md shadow-emerald-600/20 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4"/>
                {isConfirmingCash ? 'Releasing Job...' : 'Confirm Cash & Print'}
              </button>
            </div>
          </div>
        </div>)}

      {/* Camera Capture Modal */}
      <CameraCaptureModal isOpen={isCameraOpen} onClose={() => setIsCameraOpen(false)} title="Snap Cash / Receipt Photo" onCapture={(file, url) => {
            setReceiptPhotoFile(file);
            setReceiptPhotoPreview(url);
        }}/>
    </div>);
};
