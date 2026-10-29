"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateUpiPayment = generateUpiPayment;
const qrcode_1 = __importDefault(require("qrcode"));
/**
 * Generates an NPCI-compliant UPI payment intent string and dynamic QR Code Data URL.
 */
async function generateUpiPayment(upiId, payeeName, amount, orderId) {
    const cleanAmount = amount.toFixed(2);
    const note = `Print_Order_${orderId}`;
    // Standard NPCI UPI URI Specification:
    // upi://pay?pa=...&pn=...&am=...&cu=INR&tr=...&tn=...
    const params = new URLSearchParams({
        pa: upiId,
        pn: payeeName,
        am: cleanAmount,
        cu: 'INR',
        tr: orderId,
        tn: note,
    });
    const upiString = `upi://pay?${params.toString()}`;
    const qrCodeDataUrl = await qrcode_1.default.toDataURL(upiString, {
        errorCorrectionLevel: 'M',
        margin: 2,
        scale: 8,
        color: {
            dark: '#0f172a',
            light: '#ffffff',
        },
    });
    return {
        upiString,
        qrCodeDataUrl,
        upiId,
        payeeName,
        amount,
        orderId,
        intentUrl: upiString,
    };
}
