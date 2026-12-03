import io from 'socket.io-client';
import axios from 'axios';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { getWindowsPrinters } from './printerDetector.js';
import { spoolToWindowsPrinter } from './printSpooler.js';
dotenv.config();
const SERVER_URL = process.env.SERVER_URL || 'http://localhost:5000';
const AGENT_KEY = process.env.AGENT_KEY || 'agent_secret_key_8492019384729102';
const POLL_INTERVAL_MS = 8000;
console.log('================================================================');
console.log(' CYBERPRINT: Windows Laptop Print Agent');
console.log('================================================================');
console.log(` Target Server:  ${SERVER_URL}`);
console.log(` Operating Mode: Background Windows Print Worker`);
console.log('================================================================');
const apiClient = axios.create({
    baseURL: SERVER_URL,
    headers: {
        'x-agent-key': AGENT_KEY,
    },
    timeout: 15000,
});
const socket = io(SERVER_URL, {
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
});
let isProcessingJob = false;
// Authenticate with server over WebSocket
socket.on('connect', () => {
    console.log('[Agent] Connected to CyberPrint server WebSocket. Authenticating...');
    socket.emit('join:agent', { apiKey: AGENT_KEY });
});
socket.on('agent:authenticated', async (res) => {
    if (res.success) {
        console.log('[Agent] Authenticated successfully with CyberPrint server!');
        await syncPrinters();
        await checkAndProcessPendingJobs();
    }
    else {
        console.error('[Agent] Authentication failed:', res.message);
    }
});
socket.on('print_job:new', async (job) => {
    console.log(`[Agent] Received immediate print trigger for Job ID: ${job.id}`);
    await processJob(job);
});
socket.on('print_slip:new', async (slip) => {
    console.log(`[Agent] Printing 2-inch Thermal Token Slip for Token ${slip.tokenNumber} on "${slip.printerName}"`);
    try {
        await spoolToWindowsPrinter({
            filePath: slip.filePath,
            printerName: slip.printerName,
            copies: 1,
            colorMode: 'BW',
            sideMode: 'SINGLE',
            paperSize: '80mm',
        });
    }
    catch (err) {
        console.error(`[Agent] Thermal slip print failed:`, err.message);
    }
});
socket.on('disconnect', () => {
    console.warn('[Agent] Disconnected from server. Reconnecting automatically...');
});
/**
 * Discovers Windows printers on the laptop and syncs with the server database.
 */
async function syncPrinters() {
    try {
        const printers = await getWindowsPrinters();
        console.log(`[Agent] Discovered ${printers.length} Windows printer(s):`, printers.map(p => p.name).join(', '));
        await apiClient.post('/api/agent/sync-printers', { printers });
    }
    catch (err) {
        console.error('[Agent] Failed to sync printers with server:', err.message);
    }
}
/**
 * Updates job status on server.
 */
async function updateJobStatus(jobId, status, errorMessage) {
    try {
        await apiClient.post(`/api/agent/jobs/${jobId}/status`, { status, errorMessage });
        console.log(`[Agent] Reported Job ${jobId} -> ${status}`);
    }
    catch (err) {
        console.error(`[Agent] Error reporting job status (${jobId}):`, err.message);
    }
}
/**
 * Executes the complete print lifecycle for a job.
 */
async function processJob(job) {
    if (isProcessingJob) {
        console.log(`[Agent] Busy with another print job. Job ${job.id} will be picked up in next queue cycle.`);
        return;
    }
    isProcessingJob = true;
    console.log(`[Agent] >>> Starting Print Processing for Job: ${job.id} (Order: ${job.orderId})`);
    try {
        await updateJobStatus(job.id, 'DOWNLOADING');
        const downloadDir = path.resolve(process.cwd(), 'agent_cache');
        if (!fs.existsSync(downloadDir)) {
            fs.mkdirSync(downloadDir, { recursive: true });
        }
        const filesToPrint = [];
        for (const f of job.files) {
            let resolvedLocalPath = f.filePath;
            // Check if file is already on local disk (when agent runs on same machine as server)
            if (!fs.existsSync(resolvedLocalPath)) {
                console.log(`[Agent] Downloading file ${f.fileId} from server...`);
                const targetLocal = path.join(downloadDir, `${f.fileId}_${path.basename(f.originalName)}`);
                const response = await apiClient.get(`/api/agent/download-file/${f.fileId}`, { responseType: 'stream' });
                const writer = fs.createWriteStream(targetLocal);
                response.data.pipe(writer);
                await new Promise((resolve, reject) => {
                    writer.on('finish', () => resolve(undefined));
                    writer.on('error', (err) => reject(err));
                });
                resolvedLocalPath = targetLocal;
            }
            filesToPrint.push({
                localPath: resolvedLocalPath,
                copies: f.copies || 1,
                colorMode: f.colorMode || 'BW',
                sideMode: f.sideMode || 'SINGLE',
                paperSize: f.paperSize || 'A4',
            });
        }
        await updateJobStatus(job.id, 'PREPARING');
        await new Promise((r) => setTimeout(r, 800));
        await updateJobStatus(job.id, 'PRINTING');
        for (const fileItem of filesToPrint) {
            await spoolToWindowsPrinter({
                filePath: fileItem.localPath,
                printerName: job.printerName,
                copies: fileItem.copies,
                colorMode: fileItem.colorMode,
                sideMode: fileItem.sideMode,
                paperSize: fileItem.paperSize,
            });
        }
        // Print 2-inch Thermal Token Slip if configured
        if (job.thermalSlip && fs.existsSync(job.thermalSlip.filePath)) {
            try {
                console.log(`[Agent] Spooling 2-inch Thermal Token Slip (${job.tokenNumber}) to "${job.thermalSlip.printerName}"...`);
                await spoolToWindowsPrinter({
                    filePath: job.thermalSlip.filePath,
                    printerName: job.thermalSlip.printerName,
                    copies: 1,
                    colorMode: 'BW',
                    sideMode: 'SINGLE',
                    paperSize: '80mm',
                });
            }
            catch (slipErr) {
                console.warn(`[Agent] Thermal slip warning:`, slipErr.message);
            }
        }
        await updateJobStatus(job.id, 'COMPLETED');
        console.log(`[Agent] <<< Job ${job.id} PRINT COMPLETED SUCCESSFULLY!`);
    }
    catch (err) {
        console.error(`[Agent] Print job ${job.id} failed:`, err.message);
        const isOffline = /offline|not available|unavailable/i.test(err.message);
        await updateJobStatus(job.id, isOffline ? 'OFFLINE' : 'FAILED', err.message);
    }
    finally {
        isProcessingJob = false;
    }
}
/**
 * Polling fallback worker
 */
async function checkAndProcessPendingJobs() {
    if (isProcessingJob)
        return;
    try {
        const res = await apiClient.get('/api/agent/pending-jobs');
        const jobs = res.data.jobs || [];
        if (jobs.length > 0) {
            console.log(`[Agent Poller] Found ${jobs.length} pending job(s) in queue.`);
            for (const job of jobs) {
                await processJob(job);
            }
        }
    }
    catch (err) {
        // server might be restarting
    }
}
// Start periodic poller
setInterval(checkAndProcessPendingJobs, POLL_INTERVAL_MS);
// Resync printers every 15 seconds for live Online/Offline status & heartbeat
setInterval(syncPrinters, 15000);
