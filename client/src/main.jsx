import React from 'react';
import ReactDOM from 'react-dom/client';
import axios from 'axios';
import App from './App';
import './index.css';

// Configure Cloud Backend API URL (for Cloudflare Pages deployment)
const apiBaseUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
if (apiBaseUrl) {
    axios.defaults.baseURL = apiBaseUrl;
}
window.__PRINTORA_API_URL__ = apiBaseUrl;

// Auto-logout if admin JWT token is invalid or expired
axios.interceptors.response.use((response) => response, (error) => {
    if (error.response?.status === 401 && localStorage.getItem('cyberprint_admin_token')) {
        localStorage.removeItem('cyberprint_admin_token');
        localStorage.removeItem('cyberprint_admin_user');
        window.location.reload();
    }
    return Promise.reject(error);
});
ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode>
    <App />
  </React.StrictMode>);
