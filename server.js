// server.js
require('dotenv').config();
const path = require('path');
const express = require('express');
const { sendVisitEmail, sendContactEmail } = require('./lib/email');
const { getVisitContext, getGeoData, shouldSendForIp } = require('./lib/utils');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (req, res) => res.json({ ok: true }));

// Track visit on page load
app.post('/track', async (req, res) => {
  try {
    const ctx = getVisitContext(req);
    const geo = await getGeoData(ctx.clientIP);
    const payload = { note: 'Auto track on page open' };
    const throttled = !shouldSendForIp(ctx.clientIP);
    if (throttled) return res.status(200).json({ ok: true, throttled: true });
    const info = await sendVisitEmail({ payload, context: { ...ctx, geo } });
    console.log('Visit email sent:', info && info.messageId);
    return res.status(200).json({ ok: true, messageId: info.messageId });
  } catch (err) {
    console.error('Track error:', err.message || err);
    return res.status(500).json({ ok: false, error: 'Server error' });
  }
});

// Contact form submission
app.post('/contact', async (req, res) => {
  try {
    const { name, email, message } = req.body || {};
    if (!name || !email || !message) {
      return res.status(400).json({ ok: false, error: 'Missing fields' });
    }
    const ctx = getVisitContext(req);
    const info = await sendContactEmail({ name, email, message, context: ctx });
    console.log('Contact email sent:', info && info.messageId);
    return res.status(200).json({ ok: true, messageId: info.messageId });
  } catch (err) {
    console.error('Contact error:', err.message || err);
    return res.status(500).json({ ok: false, error: 'Server error' });
  }
});

// Fallback to index
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
