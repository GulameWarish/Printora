import React, { useEffect, useState } from 'react';
import axios from 'axios';
import io from 'socket.io-client';
import {
  CheckCircle2, Clock, Printer, AlertTriangle, FileText,
  IndianRupee, ChevronLeft, ArrowRight, RefreshCw, Sparkles, MapPin
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { OrderRecord } from '../types';

interface OrderTrackingProps {
  orderId: string;
}

export const OrderTracking: React.FC<OrderTrackingProps> = ({ orderId }) => {
  const { t } = useTranslation();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [shop, setShop] = useState<any>(null);
  const [printJob, setPrintJob] = useState<any>(null);
  const [cashPayment, setCashPayment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOrder = async () => {
    try {
      const res = await axios.get(`/api/orders/${orderId}`);
      setOrder(res.data.order);
      setFiles(res.data.files || []);
      setShop(res.data.shop || null);
      setPrintJob(res.data.printJob || null);
      setCashPayment(res.data.cashPayment || null);
      setError(null);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Order not found');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();

    // Connect to Socket.IO for real-time tracking
    const socket = io();
    socket.emit('join:order', orderId);

    socket.on('order:status_changed', (data: any) => {
      console.log('[Tracking] Received real-time update:', data);
      fetchOrder();
    });

    const interval = setInterval(fetchOrder, 4000);

    return () => {
      socket.disconnect();
      clearInterval(interval);
    };
  }, [orderId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-brand-600 animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-600">Retrieving Print Order #{orderId}...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-6 max-w-md w-full text-center shadow-sm border border-slate-200">
          <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900">Order Not Found</h2>
          <p className="text-xs text-slate-500 mt-1 mb-4">{error || 'Please check your Order ID.'}</p>
          <a
            href="#/print"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-600 text-white rounded-xl text-xs font-semibold shadow-xs"
          >
            <ChevronLeft className="w-4 h-4" />
            Create New Print Order
          </a>
        </div>
      </div>
    );
  }

  const isCompleted = order.status === 'COMPLETED';
  const isPrinting = ['SENDING_TO_PRINTER', 'PRINTING'].includes(order.status);
  const isPaid = order.payment_status === 'PAID';
  const isCashPending = order.status === 'CASH_PENDING';

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Top Header */}
      <div className="bg-slate-900 text-white py-6 px-4 shadow-sm">
        <div className="max-w-xl mx-auto flex items-center justify-between">
          <a href="#/print" className="flex items-center gap-1.5 text-xs text-slate-300 hover:text-white">
            <ChevronLeft className="w-4 h-4" />
            <span>New Order</span>
          </a>
          <span className="text-xs font-bold bg-slate-800 text-brand-300 px-3 py-1 rounded-full border border-slate-700">
            Order ID: #{order.id}
          </span>
        </div>
      </div>

      <div className="max-w-xl mx-auto px-4 -mt-3 space-y-4">
        {/* Main Status Hero Card */}
        <div className={`rounded-3xl p-6 shadow-md border text-center transition-all ${
          isCompleted
            ? 'bg-gradient-to-br from-emerald-500 to-teal-700 text-white border-emerald-400'
            : isPrinting
            ? 'bg-gradient-to-br from-brand-600 to-indigo-700 text-white border-brand-500'
            : isCashPending
            ? 'bg-white border-amber-300 text-slate-900 shadow-amber-500/5'
            : 'bg-white border-slate-200 text-slate-900'
        }`}>
          {isCompleted ? (
            <div className="space-y-3">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center mx-auto text-white shadow-inner animate-bounce">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h2 className="text-2xl font-black">{t.status_completed}</h2>
              <p className="text-xs sm:text-sm text-emerald-100 max-w-sm mx-auto font-medium">
                {t.collect_prints}
              </p>
              {printJob?.printer_name && (
                <div className="inline-flex items-center gap-1.5 text-[11px] bg-white/10 px-3 py-1 rounded-full">
                  <Printer className="w-3.5 h-3.5" />
                  Printed via: {printJob.printer_name}
                </div>
              )}
            </div>
          ) : isPrinting ? (
            <div className="space-y-3">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center mx-auto text-white shadow-inner animate-pulse">
                <Printer className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-black">{t.status_printing}</h2>
              <p className="text-xs sm:text-sm text-indigo-100 max-w-sm mx-auto">
                Your print job has been sent to the shop laptop and the physical printer is running!
              </p>
              <div className="flex items-center justify-center gap-1 text-[11px] text-indigo-200">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Live Windows Spooler Active
              </div>
            </div>
          ) : isCashPending ? (
            <div className="space-y-3">
              <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center mx-auto shadow-inner">
                <IndianRupee className="w-8 h-8" />
              </div>
              <div>
                <span className="inline-block px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-xs font-bold uppercase tracking-wider mb-1">
                  Cash Payment Required
                </span>
                <h2 className="text-xl font-black text-slate-900">
                  Please Pay ₹{order.total_amount.toFixed(2)} at Counter
                </h2>
              </div>
              <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                Show Order ID <span className="font-bold text-slate-900">#{order.id}</span> to the shopkeeper.
                As soon as the shopkeeper confirms cash, printing will start automatically!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-16 h-16 rounded-full bg-slate-100 text-brand-600 flex items-center justify-center mx-auto">
                <Clock className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">{t.status_pending}</h2>
              <p className="text-xs text-slate-500">
                Awaiting payment verification before releasing to printer.
              </p>
            </div>
          )}
        </div>

        {/* Real-time Order Timeline Stepper */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-4">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Order Progress Timeline
          </h3>

          <div className="space-y-4 relative before:absolute before:left-4 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {/* Step 1: Upload */}
            <div className="flex items-start gap-3 relative">
              <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 z-10 shadow-xs">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Documents Uploaded & Analyzed</p>
                <p className="text-[11px] text-slate-500">
                  {files.length} document(s), {order.total_pages} total printed pages
                </p>
              </div>
            </div>

            {/* Step 2: Payment */}
            <div className="flex items-start gap-3 relative">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 shadow-xs ${
                isPaid ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white animate-pulse'
              }`}>
                {isPaid ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  {isPaid ? 'Payment Confirmed' : 'Payment Pending'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isPaid
                    ? `Paid ₹${order.total_amount.toFixed(2)} via ${order.payment_method}`
                    : `Amount: ₹${order.total_amount.toFixed(2)} (${order.payment_method})`}
                </p>
                {cashPayment && (
                  <p className="text-[10px] text-emerald-600 font-semibold mt-0.5">
                    Confirmed by Operator: {cashPayment.confirmed_by_name}
                  </p>
                )}
              </div>
            </div>

            {/* Step 3: Printing */}
            <div className="flex items-start gap-3 relative">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 shadow-xs ${
                isCompleted
                  ? 'bg-emerald-500 text-white'
                  : isPrinting
                  ? 'bg-brand-600 text-white animate-pulse'
                  : 'bg-slate-200 text-slate-400'
              }`}>
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <p className={`text-xs font-bold ${isPrinting || isCompleted ? 'text-slate-900' : 'text-slate-400'}`}>
                  Automatic Laptop Printing
                </p>
                <p className="text-[11px] text-slate-500">
                  {isCompleted
                    ? 'Job completed by Windows print agent'
                    : isPrinting
                    ? 'Spooling pages to physical printer...'
                    : 'Awaiting payment confirmation to trigger'}
                </p>
              </div>
            </div>

            {/* Step 4: Collection */}
            <div className="flex items-start gap-3 relative">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 shadow-xs ${
                isCompleted ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-400'
              }`}>
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <p className={`text-xs font-bold ${isCompleted ? 'text-slate-900' : 'text-slate-400'}`}>
                  Document Collection at Counter
                </p>
                <p className="text-[11px] text-slate-500">
                  {isCompleted ? 'Ready for pickup!' : 'Waiting for printing to complete'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Order Details & Document Breakdown */}
        <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-3">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Document & Print Specifications
          </h3>

          <div className="divide-y divide-slate-100">
            {files.map((f, i) => (
              <div key={f.id || i} className="py-2.5 flex items-center justify-between text-xs">
                <div className="truncate pr-2">
                  <p className="font-semibold text-slate-900 truncate">{f.original_name}</p>
                  <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                    <span className="font-bold text-slate-700">{f.copies} Copy</span>
                    <span>•</span>
                    <span>{f.color_mode === 'COLOR' ? 'Color' : 'B&W'}</span>
                    <span>•</span>
                    <span>{f.paper_size}</span>
                    <span>•</span>
                    <span>{f.side_mode === 'DOUBLE' ? 'Duplex' : 'Single'}</span>
                    {f.page_selection_type === 'CUSTOM' && (
                      <>
                        <span>•</span>
                        <span className="text-brand-600 font-mono">Pages: {f.selected_pages}</span>
                      </>
                    )}
                  </div>
                </div>
                <span className="font-bold text-slate-900 shrink-0">
                  ₹{Number(f.calculated_price).toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-between items-center text-sm font-bold text-slate-900">
            <span>Grand Total Paid:</span>
            <span className="text-base font-black text-brand-600">₹{order.total_amount.toFixed(2)}</span>
          </div>
        </div>

        {/* Shop Counter Info */}
        {shop && (
          <div className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200 flex items-center justify-between text-xs">
            <div>
              <p className="font-bold text-slate-900">{shop.name}</p>
              <p className="text-slate-500 text-[11px]">{shop.address}</p>
            </div>
            {shop.phone && (
              <a
                href={`tel:${shop.phone}`}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-[11px]"
              >
                Call Shop
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
