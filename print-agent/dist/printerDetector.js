"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getWindowsPrinters = getWindowsPrinters;
const child_process_1 = require("child_process");
const util_1 = __importDefault(require("util"));
const execPromise = util_1.default.promisify(child_process_1.exec);
/**
 * Executes PowerShell Get-Printer command to discover all installed Windows printers.
 */
async function getWindowsPrinters() {
    try {
        const psScript = `
      Get-CimInstance -ClassName Win32_Printer | Select-Object Name, Default, DriverName, PortName, PrinterStatus, WorkOffline | ConvertTo-Json
    `;
        const { stdout } = await execPromise(`powershell -NoProfile -Command "${psScript.replace(/\r?\n/g, ' ')}"`);
        if (!stdout || stdout.trim() === '') {
            return getFallbackPrinters();
        }
        let parsed;
        try {
            parsed = JSON.parse(stdout);
        }
        catch {
            return getFallbackPrinters();
        }
        const list = Array.isArray(parsed) ? parsed : [parsed];
        return list.map((p) => {
            const isDefault = Boolean(p.Default);
            const isOffline = Boolean(p.WorkOffline);
            const name = p.Name || 'Unknown Printer';
            const isColor = /color|epson|canon|inkjet|laserjet\s+pro\s+cp/i.test(name) || /pdf/i.test(name);
            return {
                name,
                displayName: name,
                isDefault,
                isColor,
                driverName: p.DriverName || '',
                portName: p.PortName || '',
                status: isOffline ? 'OFFLINE' : 'ONLINE',
                supportedSizes: ['A4', 'Letter', 'Legal', 'A3'],
            };
        });
    }
    catch (err) {
        console.warn('[PrinterDetector] PowerShell detection error, using fallback:', err.message);
        return getFallbackPrinters();
    }
}
function getFallbackPrinters() {
    return [
        {
            name: 'Microsoft Print to PDF',
            displayName: 'Microsoft Print to PDF (Virtual)',
            isDefault: true,
            isColor: true,
            driverName: 'Microsoft Print To PDF',
            portName: 'PORTPROMPT:',
            status: 'ONLINE',
            supportedSizes: ['A4', 'Letter', 'Legal'],
        },
        {
            name: 'OneNote for Windows 10',
            displayName: 'OneNote for Windows 10',
            isDefault: false,
            isColor: true,
            driverName: 'Microsoft Software Printer Driver',
            portName: 'Microsoft.Office.OneNote',
            status: 'ONLINE',
            supportedSizes: ['A4', 'Letter'],
        },
    ];
}
