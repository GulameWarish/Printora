import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { UploadCloud, FileText, Trash2, Camera, Plus, CheckCircle, AlertCircle, ArrowRight, IndianRupee, Printer, Sparkles, ChevronRight, RefreshCw, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from '../i18n';
export const CustomerUpload = ({ shopId = 'shop_cyberprint_main' }) => {
    const { t } = useTranslation();
    const fileInputRef = useRef(null);
    const cameraInputRef = useRef(null);
    // App State
    const [sessionId] = useState(() => 'sess_' + Math.random().toString(36).substring(2, 9));
    const [files, setFiles] = useState([]);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState(null);
    const [pricingSettings, setPricingSettings] = useState(null);
    const [livePrice, setLivePrice] = useState(null);
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [orderStep, setOrderStep] = useState('upload');
    // Payment states
    const [createdOrderId, setCreatedOrderId] = useState(null);
    const [createdTokenNumber, setCreatedTokenNumber] = useState(null);
    const [createdPickupPin, setCreatedPickupPin] = useState(null);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [upiDetails, setUpiDetails] = useState(null);
    const [upiRefInput, setUpiRefInput] = useState('');
    const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
    const [cashPendingMode, setCashPendingMode] = useState(false);
    const [printerStatus, setPrinterStatus] = useState({ ready: true, state: 'READY', printerName: '', message: '' });

    // Poll live printer connection & busy status
    useEffect(() => {
        const checkPrinter = () => {
            axios.get('/api/printers/live-status')
                .then(res => setPrinterStatus(res.data))
                .catch(() => {});
        };
        checkPrinter();
        const interval = setInterval(checkPrinter, 4000);
        return () => clearInterval(interval);
    }, []);
    // Fetch shop pricing on load
    useEffect(() => {
        axios.get('/api/admin/settings')
            .then(res => {
            if (res.data?.pricing) {
                setPricingSettings(res.data.pricing);
            }
        })
            .catch(() => {
            // fallback default pricing
            setPricingSettings({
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
        });
    }, []);
    // Recalculate live price whenever files or file options change
    useEffect(() => {
        if (!files.length || !pricingSettings) {
            setLivePrice(null);
            return;
        }
        let subtotal = 0;
        let totalSheets = 0;
        let totalPrintedPages = 0;
        const fileBreakdowns = [];
        for (const f of files) {
            let pageCount = f.pageCount || 1;
            if (f.pageSelectionType === 'CUSTOM' && f.selectedPages && f.selectedPages.toLowerCase() !== 'all') {
                try {
                    const parts = f.selectedPages.replace(/\s+/g, '').split(',');
                    const validSet = new Set();
                    for (const part of parts) {
                        if (part.includes('-')) {
                            const [s, e] = part.split('-').map(Number);
                            if (s && e && s <= e && s <= f.pageCount) {
                                for (let p = Math.max(1, s); p <= Math.min(e, f.pageCount); p++)
                                    validSet.add(p);
                            }
                        }
                        else {
                            const p = Number(part);
                            if (p && p >= 1 && p <= f.pageCount)
                                validSet.add(p);
                        }
                    }
                    if (validSet.size > 0)
                        pageCount = validSet.size;
                }
                catch {
                    pageCount = f.pageCount;
                }
            }
            const copies = Math.max(1, f.copies || 1);
            const printedPages = pageCount * copies;
            totalPrintedPages += printedPages;
            let baseRate = pricingSettings.a4_bw_price;
            if (f.paperSize === 'A3') {
                baseRate = f.colorMode === 'COLOR' ? pricingSettings.a3_color_price : pricingSettings.a3_bw_price;
            }
            else if (f.paperSize === 'LETTER') {
                baseRate = f.colorMode === 'COLOR' ? pricingSettings.letter_color_price : pricingSettings.letter_bw_price;
            }
            else if (f.paperSize === 'LEGAL') {
                baseRate = f.colorMode === 'COLOR' ? pricingSettings.legal_color_price : pricingSettings.legal_bw_price;
            }
            else {
                baseRate = f.colorMode === 'COLOR' ? pricingSettings.a4_color_price : pricingSettings.a4_bw_price;
            }
            let ratePerPage = baseRate;
            let sheetsNeeded = pageCount;
            if (f.sideMode === 'DOUBLE') {
                sheetsNeeded = Math.ceil(pageCount / 2);
                if (f.colorMode === 'BW' && pricingSettings.duplex_price_per_side > 0) {
                    ratePerPage = pricingSettings.duplex_price_per_side;
                }
            }
            const totalSheetsForFile = sheetsNeeded * copies;
            totalSheets += totalSheetsForFile;
            const fileCost = pageCount * ratePerPage * copies;
            subtotal += fileCost;
            fileBreakdowns.push({
                effectivePages: pageCount,
                copies,
                totalPrintedPages: printedPages,
                sheetsNeeded: totalSheetsForFile,
                ratePerPage,
                colorMultiplier: f.colorMode === 'COLOR' ? baseRate : 1.0,
                fileTotal: Number(fileCost.toFixed(2)),
            });
        }
        const serviceCharge = pricingSettings.service_charge || 0;
        let totalAmount = subtotal + serviceCharge;
        if (totalAmount > 0 && totalAmount < pricingSettings.minimum_order_amount) {
            totalAmount = pricingSettings.minimum_order_amount;
        }
        setLivePrice({
            fileBreakdowns,
            subtotal: Number(subtotal.toFixed(2)),
            serviceCharge: Number(serviceCharge.toFixed(2)),
            totalAmount: Number(totalAmount.toFixed(2)),
            totalSheets,
            totalPrintedPages,
        });
    }, [files, pricingSettings]);
    // Handle document file upload (PDF or Images)
    const handleFileUpload = async (event) => {
        const selectedFiles = event.target.files;
        if (!selectedFiles || selectedFiles.length === 0)
            return;
        setIsUploading(true);
        setUploadError(null);
        setUploadProgress(10);
        const formData = new FormData();
        for (let i = 0; i < selectedFiles.length; i++) {
            formData.append('files', selectedFiles[i]);
        }
        try {
            const response = await axios.post('/api/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                onUploadProgress: (evt) => {
                    if (evt.total) {
                        const percent = Math.round((evt.loaded * 90) / evt.total);
                        setUploadProgress(percent);
                    }
                },
            });
            setUploadProgress(100);
            const uploadedList = response.data.files || [];
            const newItems = uploadedList.map((uf) => ({
                fileId: uf.fileId,
                originalName: uf.originalName,
                filename: uf.filename,
                storagePath: uf.storagePath,
                fileSize: uf.fileSize,
                mimeType: uf.mimeType,
                pageCount: uf.pageCount || 1,
                orientation: uf.orientation || 'PORTRAIT',
                paperSizeGuess: uf.paperSizeGuess || 'A4',
                copies: 1,
                colorMode: 'BW',
                paperSize: 'A4',
                sideMode: 'SINGLE',
                orientationSetting: 'PORTRAIT',
                fitMode: 'FIT',
                pageSelectionType: 'ALL',
                selectedPages: 'all',
            }));
            setFiles(prev => [...prev, ...newItems]);
            if (orderStep === 'upload' && newItems.length > 0) {
                setOrderStep('options');
            }
        }
        catch (err) {
            setUploadError(err.response?.data?.error || 'File upload failed. Please try again.');
        }
        finally {
            setIsUploading(false);
            if (fileInputRef.current)
                fileInputRef.current.value = '';
            if (cameraInputRef.current)
                cameraInputRef.current.value = '';
        }
    };
    const removeFile = (index) => {
        const target = files[index];
        if (target?.filename) {
            axios.delete(`/api/upload/${target.filename}`).catch(() => { });
        }
        const updated = files.filter((_, i) => i !== index);
        setFiles(updated);
        if (updated.length === 0) {
            setOrderStep('upload');
        }
    };
    const updateFileConfig = (index, updates) => {
        setFiles(prev => {
            const copy = [...prev];
            copy[index] = { ...copy[index], ...updates };
            return copy;
        });
    };
    const applyAutoRecommended = () => {
        setFiles(prev => prev.map(f => ({
            ...f,
            paperSize: (['A4', 'A3', 'LETTER', 'LEGAL'].includes(f.paperSizeGuess) ? f.paperSizeGuess : 'A4'),
            orientationSetting: f.orientation,
            fitMode: 'FIT',
            colorMode: 'BW',
            sideMode: f.pageCount > 4 ? 'DOUBLE' : 'SINGLE',
        })));
    };
    // Submit order & proceed to payment
    const handleProceedToPayment = async (selectedPaymentMethod) => {
        if (!files.length)
            return;
        if (!printerStatus.ready) {
            alert(printerStatus.message || 'Printer is currently unavailable. Please wait before paying.');
            return;
        }
        setIsSubmittingOrder(true);
        try {
            const payload = {
                sessionId,
                shopId,
                customerName: customerName.trim() || 'Counter Customer',
                customerPhone: customerPhone.trim(),
                paymentMethod: selectedPaymentMethod,
                files: files.map(f => ({
                    fileId: f.fileId,
                    originalName: f.originalName,
                    storagePath: f.storagePath,
                    fileSize: f.fileSize,
                    mimeType: f.mimeType,
                    pageCount: f.pageCount,
                    copies: f.copies,
                    colorMode: f.colorMode,
                    paperSize: f.paperSize,
                    sideMode: f.sideMode,
                    orientation: f.orientationSetting,
                    fitMode: f.fitMode,
                    pageSelectionType: f.pageSelectionType,
                    selectedPages: f.pageSelectionType === 'CUSTOM' ? f.selectedPages : 'all',
                })),
            };
            const res = await axios.post('/api/orders', payload);
            const order = res.data;
            setCreatedOrderId(order.orderId);
            setUpiDetails(order.upiDetails);
            setOrderStep('payment');
            if (selectedPaymentMethod === 'CASH') {
                setCashPendingMode(true);
            }
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to initialize order');
        }
        finally {
            setIsSubmittingOrder(false);
        }
    };
    // Notify shopkeeper that customer completed UPI payment
    const handleConfirmUpiPaid = async () => {
        if (!createdOrderId)
            return;
        try {
            await axios.post(`/api/orders/${createdOrderId}/mark-upi-submitted`, {
                utr: upiRefInput.trim(),
            });
            window.location.hash = `#/track/${createdOrderId}`;
        }
        catch (err) {
            alert(err.response?.data?.error || 'Failed to notify shopkeeper');
        }
    };
    return (<div className="min-h-screen bg-slate-50 pb-16 pt-4">
      <div className="max-w-xl mx-auto px-4 space-y-4">
        {/* Clean Shop & Printer Status Strip */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              {t.scan_to_print}
            </h1>
            <p className="text-[11px] text-slate-500">
              Upload PDF/Image, select options, and pay to print directly
            </p>
          </div>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border shrink-0 ${
            printerStatus.ready
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : printerStatus.state === 'BUSY'
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}>
            <span className={`w-2 h-2 rounded-full ${
              printerStatus.ready ? 'bg-emerald-500' : printerStatus.state === 'BUSY' ? 'bg-amber-500' : 'bg-rose-500'
            }`}/>
            {printerStatus.ready ? 'Printer Ready' : printerStatus.state === 'BUSY' ? 'Printer Busy' : 'Printer Offline'}
          </span>
        </div>

        {/* Step Indicator */}
        <div className="bg-white rounded-xl border border-slate-200 p-1.5 grid grid-cols-3 gap-1 text-xs font-semibold">
          <button onClick={() => files.length > 0 && setOrderStep('upload')} className={`py-2 px-3 rounded-lg transition-colors text-center ${orderStep === 'upload' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            1. Upload
          </button>
          <button onClick={() => files.length > 0 && setOrderStep('options')} className={`py-2 px-3 rounded-lg transition-colors text-center ${orderStep === 'options' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            2. Print Options
          </button>
          <button disabled={!createdOrderId} className={`py-2 px-3 rounded-lg transition-colors text-center ${orderStep === 'payment' ? 'bg-slate-900 text-white' : 'text-slate-400'}`}>
            3. Pay & Print
          </button>
        </div>

        {/* STEP 1: UPLOAD DOCUMENTS */}
        {orderStep === 'upload' && (<div className="space-y-4">
            <div className="bg-white rounded-xl p-5 border border-slate-200 text-center">
              <div onClick={() => fileInputRef.current?.click()} className="border-2 border-dashed border-slate-300 hover:border-slate-500 bg-slate-50 hover:bg-slate-100/70 rounded-xl p-6 sm:p-8 cursor-pointer transition-colors flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center mb-3">
                  <UploadCloud className="w-6 h-6"/>
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1">
                  {t.drag_drop_text}
                </h3>
                <p className="text-xs text-slate-500 max-w-xs">
                  {t.drag_drop_sub}
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg">
                  <Plus className="w-4 h-4"/>
                  Choose Files
                </div>
              </div>

              {/* Mobile Camera Option */}
              <div className="mt-3 flex items-center justify-center">
                <button type="button" onClick={() => cameraInputRef.current?.click()} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors">
                  <Camera className="w-4 h-4 text-slate-600"/>
                  {t.camera_btn}
                </button>
              </div>

              {/* Hidden file inputs */}
              <input ref={fileInputRef} type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.svg,.html,.htm,.txt,.dxf,.dwg" onChange={handleFileUpload} className="hidden"/>
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileUpload} className="hidden"/>

              {isUploading && (<div className="mt-4 space-y-2">
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                    <div className="bg-brand-600 h-2 rounded-full transition-all duration-300" style={{ width: `${uploadProgress}%` }}/>
                  </div>
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold text-brand-600">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin"/>
                    <span>Uploading & analyzing document ({uploadProgress}%)...</span>
                  </div>
                </div>)}

              {uploadError && (<div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0"/>
                  <span>{uploadError}</span>
                </div>)}
            </div>

            {/* List of uploaded files */}
            {files.length > 0 && (<div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                    <FileText className="w-4 h-4 text-brand-600"/>
                    Uploaded Documents ({files.length})
                  </h4>
                  <button onClick={() => fileInputRef.current?.click()} className="text-xs font-semibold text-brand-600 hover:text-brand-800 flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5"/>
                    Add More
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {files.map((file, idx) => (<div key={file.fileId || idx} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 overflow-hidden">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-brand-600">
                          <FileText className="w-5 h-5"/>
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {file.originalName}
                          </p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 text-brand-700 border border-brand-100">
                              {file.pageCount} {t.pages_detected}
                            </span>
                            <span className="text-[10px] text-slate-400 uppercase font-mono">
                              {(file.fileSize / 1024).toFixed(0)} KB • {file.paperSizeGuess}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button onClick={() => removeFile(idx)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors shrink-0" title={t.remove_file}>
                        <Trash2 className="w-4 h-4"/>
                      </button>
                    </div>))}
                </div>

                <button onClick={() => setOrderStep('options')} className="w-full mt-3 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm shadow-md shadow-brand-600/25 flex items-center justify-center gap-2 transition-transform active:scale-[0.99]">
                  <span>Customize Print Settings</span>
                  <ArrowRight className="w-4 h-4"/>
                </button>
              </div>)}
          </div>)}

        {/* STEP 2: PRINTING OPTIONS & CUSTOMIZATION */}
        {orderStep === 'options' && (<div className="space-y-4">
            {/* Auto Recommended Button */}
            <div className="flex items-center justify-between bg-brand-50 border border-brand-200 rounded-2xl p-3.5">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-brand-600 shrink-0"/>
                <div>
                  <p className="text-xs font-bold text-brand-900">{t.auto_recommend}</p>
                  <p className="text-[11px] text-brand-700">Detects page sizes and pre-configures best options</p>
                </div>
              </div>
              <button onClick={applyAutoRecommended} className="px-3 py-1.5 bg-brand-600 text-white text-xs font-semibold rounded-xl hover:bg-brand-700 shadow-xs">
                Apply
              </button>
            </div>

            {/* Document Cards */}
            {files.map((file, idx) => (<div key={file.fileId || idx} className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="truncate pr-2">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Document {idx + 1}</span>
                    <h4 className="text-sm font-bold text-slate-900 truncate">{file.originalName}</h4>
                  </div>
                  <span className="bg-slate-100 text-slate-700 text-xs font-bold px-2.5 py-1 rounded-xl shrink-0">
                    {file.pageCount} Page(s)
                  </span>
                </div>

                {/* Copies Selection */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    {t.copies}:
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 5, 10].map((num) => (<button key={num} type="button" onClick={() => updateFileConfig(idx, { copies: num })} className={`py-2 rounded-xl text-xs font-bold border transition-all ${file.copies === num
                        ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'}`}>
                        {num}
                      </button>))}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 font-medium">Or custom quantity:</span>
                    <input type="number" min="1" max="500" value={file.copies} onChange={(e) => updateFileConfig(idx, { copies: Math.max(1, parseInt(e.target.value) || 1) })} className="w-20 px-2 py-1 text-xs border border-slate-300 rounded-lg font-bold text-center"/>
                  </div>
                </div>

                {/* Color Mode Selection */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    {t.color_mode}:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => updateFileConfig(idx, { colorMode: 'BW' })} className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${file.colorMode === 'BW'
                    ? 'border-slate-800 bg-slate-900 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'}`}>
                      <div>
                        <p className="text-xs font-bold">{t.black_white}</p>
                        <p className={`text-[10px] ${file.colorMode === 'BW' ? 'text-slate-300' : 'text-slate-500'}`}>
                          Fast Laser Printing
                        </p>
                      </div>
                      <span className={`text-xs font-extrabold ${file.colorMode === 'BW' ? 'text-white' : 'text-slate-900'}`}>
                        ₹{pricingSettings?.a4_bw_price || 2}/pg
                      </span>
                    </button>

                    <button type="button" onClick={() => updateFileConfig(idx, { colorMode: 'COLOR' })} className={`p-3 rounded-2xl border text-left flex items-center justify-between transition-all ${file.colorMode === 'COLOR'
                    ? 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-brand-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'}`}>
                      <div>
                        <p className="text-xs font-bold">{t.color}</p>
                        <p className={`text-[10px] ${file.colorMode === 'COLOR' ? 'text-indigo-100' : 'text-slate-500'}`}>
                          Vibrant High-Res
                        </p>
                      </div>
                      <span className={`text-xs font-extrabold ${file.colorMode === 'COLOR' ? 'text-white' : 'text-brand-600'}`}>
                        ₹{pricingSettings?.a4_color_price || 10}/pg
                      </span>
                    </button>
                  </div>
                </div>

                {/* Page Selection Range */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    {t.page_selection}:
                  </label>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <button type="button" onClick={() => updateFileConfig(idx, { pageSelectionType: 'ALL', selectedPages: 'all' })} className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${file.pageSelectionType === 'ALL'
                    ? 'bg-brand-50 text-brand-700 border-brand-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                      {t.all_pages} ({file.pageCount})
                    </button>
                    <button type="button" onClick={() => updateFileConfig(idx, { pageSelectionType: 'CUSTOM' })} className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${file.pageSelectionType === 'CUSTOM'
                    ? 'bg-brand-50 text-brand-700 border-brand-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
                      {t.custom_pages}
                    </button>
                  </div>

                  {file.pageSelectionType === 'CUSTOM' && (<div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Enter Page Range:</span>
                        <span className="text-[10px] text-slate-400">Total: {file.pageCount} pages</span>
                      </div>
                      <input type="text" placeholder={t.range_placeholder} value={file.selectedPages === 'all' ? '' : file.selectedPages} onChange={(e) => updateFileConfig(idx, { selectedPages: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-mono focus:border-brand-500 focus:outline-hidden"/>
                      <p className="text-[10px] text-slate-500">{t.range_hint}</p>
                    </div>)}
                </div>

                {/* Paper Size & Sides */}
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {t.paper_size}:
                    </label>
                    <select value={file.paperSize} onChange={(e) => updateFileConfig(idx, { paperSize: e.target.value })} className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold">
                      <option value="A4">A4 (Standard)</option>
                      <option value="A3">A3 (Large Poster)</option>
                      <option value="LETTER">Letter</option>
                      <option value="LEGAL">Legal (Stamps)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {t.sides}:
                    </label>
                    <select value={file.sideMode} onChange={(e) => updateFileConfig(idx, { sideMode: e.target.value })} className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold">
                      <option value="SINGLE">{t.single_side}</option>
                      <option value="DOUBLE">{t.double_side}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Orientation:
                    </label>
                    <select value={file.orientationSetting} onChange={(e) => updateFileConfig(idx, { orientationSetting: e.target.value })} className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold">
                      <option value="PORTRAIT">Portrait (Vertical)</option>
                      <option value="LANDSCAPE">Landscape (Horizontal)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Page Sizing:
                    </label>
                    <select value={file.fitMode} onChange={(e) => updateFileConfig(idx, { fitMode: e.target.value })} className="w-full p-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-semibold">
                      <option value="FIT">Fit to Page (Recommended)</option>
                      <option value="ACTUAL">Actual Size (100%)</option>
                    </select>
                  </div>
                </div>
              </div>))}

            {/* Customer Contact Details */}
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Customer Details (For Counter Calling)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Your Name</label>
                  <input type="text" placeholder="e.g. Rahul Sharma" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:border-brand-500 focus:outline-hidden"/>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Mobile No (Optional)</label>
                  <input type="tel" placeholder="e.g. 9876543210" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:border-brand-500 focus:outline-hidden"/>
                </div>
              </div>
            </div>

            {/* Dynamic Live Price Breakdown Badge */}
            {livePrice && (<div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-3xl p-5 shadow-lg border border-slate-700">
                <div className="flex items-center justify-between mb-3 border-b border-slate-700 pb-2.5">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    {t.price_breakdown}
                  </span>
                  <span className="text-xs font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-800">
                    Live Calculated
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-300">
                  <div className="flex justify-between">
                    <span>Total Printed Pages:</span>
                    <span className="font-bold text-white">{livePrice.totalPrintedPages} page(s)</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{t.total_sheets}:</span>
                    <span className="font-bold text-white">{livePrice.totalSheets} sheet(s)</span>
                  </div>
                  {livePrice.serviceCharge > 0 && (<div className="flex justify-between text-slate-400">
                      <span>{t.service_charge}:</span>
                      <span>₹{livePrice.serviceCharge.toFixed(2)}</span>
                    </div>)}
                  <div className="flex justify-between items-baseline pt-2 border-t border-slate-700 text-base font-extrabold text-white">
                    <span>{t.grand_total}:</span>
                    <span className="text-2xl font-black text-emerald-400">₹{livePrice.totalAmount.toFixed(2)}</span>
                  </div>
                </div>

                {/* Live Printer Readiness Alert */}
                <div className={`mt-4 p-3 rounded-2xl border text-xs flex items-center gap-2 ${
                  printerStatus.ready
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : printerStatus.state === 'BUSY'
                    ? 'bg-amber-500/15 border-amber-400/40 text-amber-300 animate-pulse'
                    : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
                }`}>
                  <Printer className="w-4 h-4 shrink-0"/>
                  <span className="font-semibold">
                    {printerStatus.ready
                      ? `Printer Ready: ${printerStatus.printerName}`
                      : printerStatus.message}
                  </span>
                </div>

                {/* Payment Selection Buttons */}
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button onClick={() => handleProceedToPayment('UPI')} disabled={isSubmittingOrder || !printerStatus.ready} className="py-3 px-4 bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-600 disabled:text-slate-300 disabled:cursor-not-allowed text-slate-950 font-bold rounded-2xl text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-500/20 transition-transform active:scale-[0.98]">
                    <QrCode className="w-4 h-4"/>
                    <span>{printerStatus.ready ? t.pay_upi : 'Printer Unavailable'}</span>
                  </button>

                  <button onClick={() => handleProceedToPayment('CASH')} disabled={isSubmittingOrder || !printerStatus.ready} className="py-3 px-4 bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-2xl text-xs border border-white/20 flex items-center justify-center gap-2 transition-colors">
                    <IndianRupee className="w-4 h-4 text-amber-400"/>
                    <span>{t.pay_cash}</span>
                  </button>
                </div>
              </div>)}
          </div>)}

        {/* STEP 3: PAYMENT SCREEN & PRINT TRIGGER */}
        {orderStep === 'payment' && createdOrderId && (<div className="space-y-4">
            {/* CASH PAYMENT PENDING SCREEN */}
            {cashPendingMode ? (<div className="bg-white rounded-3xl p-6 shadow-sm border border-amber-200 text-center space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto shadow-inner">
                  <IndianRupee className="w-8 h-8"/>
                </div>
                <div>
                  <span className="inline-block px-3 py-1 bg-amber-50 text-amber-700 rounded-full text-xs font-bold uppercase tracking-wider mb-2 border border-amber-200">
                    {t.cash_pending_title}
                  </span>

                  <h3 className="text-xl font-black text-slate-900">
                    Order ID: #{createdOrderId}
                  </h3>
                  <p className="text-3xl font-black text-amber-600 my-2">
                    ₹{livePrice?.totalAmount.toFixed(2)}
                  </p>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                    {t.cash_pending_desc}
                  </p>
                </div>

                <div className="p-4 bg-amber-50/70 rounded-2xl border border-amber-100 text-xs text-amber-800 text-left space-y-1">
                  <p className="font-bold">Next Steps for Customer:</p>
                  <p>1. Go to the Cyber Café counter.</p>
                  <p>2. Show Order ID <span className="font-bold">#{createdOrderId}</span> to the shopkeeper.</p>
                  <p>3. Pay cash of <span className="font-bold">₹{livePrice?.totalAmount.toFixed(2)}</span>.</p>
                  <p>4. Shopkeeper confirms cash and the printer prints your document automatically!</p>
                </div>

                <a href={`#/track/${createdOrderId}`} className="w-full inline-flex items-center justify-center gap-2 py-3 bg-brand-600 hover:bg-brand-700 text-white rounded-2xl text-xs font-bold shadow-md shadow-brand-600/20">
                  <Printer className="w-4 h-4"/>
                  View Live Print Status
                </a>
              </div>) : (
            /* ONLINE UPI PAYMENT SCREEN */
            <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 text-center space-y-4">
                <div>
                  <span className="inline-block px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-bold uppercase tracking-wider mb-2 border border-emerald-200">
                    Scan UPI QR to Pay
                  </span>

                  <h3 className="text-lg font-extrabold text-slate-900">
                    Order #{createdOrderId}
                  </h3>
                  <p className="text-3xl font-black text-emerald-600 my-1">
                    ₹{livePrice?.totalAmount.toFixed(2)}
                  </p>
                </div>

                {/* Guard: If printer went offline or busy right before payment, block UPI QR */}
                {!printerStatus.ready ? (<div className="p-5 bg-rose-50 border-2 border-rose-300 rounded-2xl text-rose-800 space-y-2">
                    <AlertCircle className="w-8 h-8 text-rose-600 mx-auto"/>
                    <p className="text-sm font-black">Payment Paused — Printer Unavailable</p>
                    <p className="text-xs">{printerStatus.message}</p>
                  </div>) : (<>
                {/* Dynamic UPI QR Code */}
                {upiDetails?.upiString ? (<div className="bg-slate-50 p-4 rounded-3xl border border-slate-200 inline-block shadow-inner">
                    <QRCodeSVG value={upiDetails.upiString} size={200} level="M" includeMargin className="rounded-xl mx-auto"/>
                    <p className="text-[11px] text-slate-500 font-medium mt-2">
                      Scan with Google Pay, PhonePe, Paytm or BHIM
                    </p>
                  </div>) : (<div className="p-8 text-xs text-slate-400">Loading UPI QR...</div>)}

                {/* Mobile Intent Button */}
                {upiDetails?.intentUrl && (<div>
                    <a href={upiDetails.intentUrl} className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs rounded-2xl shadow-md shadow-brand-600/25 w-full transition-transform active:scale-95">
                      <IndianRupee className="w-4 h-4"/>
                      Open Google Pay / PhonePe App
                    </a>
                  </div>)}

                {/* Switch to Cash Option */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Want to pay in cash instead?</span>
                  <button onClick={() => {
                    axios.post(`/api/orders/${createdOrderId}/select-cash`).then(() => setCashPendingMode(true));
                }} className="font-bold text-brand-600 hover:underline">
                    Pay Cash at Counter
                  </button>
                </div>

                {/* Real-World UPI Confirmation Step */}
                <div className="pt-3 border-t border-slate-100 bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 space-y-2.5 text-left">
                  <p className="text-xs font-bold text-emerald-900">
                    Paying to: {upiDetails?.payeeName || 'Print Wala Bhai MCA'} ({upiDetails?.upiId})
                  </p>
                  <input type="text" value={upiRefInput} onChange={(e) => setUpiRefInput(e.target.value)} placeholder="Optional: Last 4 digits of UPI Ref / UTR" className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl focus:outline-hidden focus:border-emerald-500"/>
                  <button onClick={handleConfirmUpiPaid} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-2 transition-transform active:scale-95">
                    <CheckCircle className="w-4 h-4"/>
                    I Have Paid ₹{livePrice?.totalAmount.toFixed(2)} (Print Directly Now)
                  </button>
                </div>
                </>)}
              </div>)}
          </div>)}
      </div>
    </div>);
};
