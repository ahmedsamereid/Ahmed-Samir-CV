
// lib/email.js
// Nodemailer transport + email composers for visit/contact, showing Egypt & UTC time.

const nodemailer = require('nodemailer');
const { escapeHTML } = require('./utils');

function tr(label, value) {
  return `<tr><td style="padding:6px 10px;font-weight:600;">${escapeHTML(label)}</td><td style="padding:6px 10px;color:#6b7280;">${escapeHTML(value ?? '-')}</td></tr>`;
}

function composeVisitHtml(payload, ctx) {
  const head = `
    <h3 style="margin:0 0 8px;">New site visit</h3>
    <table style="border-collapse:collapse;border:1px solid #1f2937;border-radius:8px;width:100%;">
      ${tr('Full URL', ctx.fullUrl)}
      ${tr('Protocol', ctx.proto)}
      ${tr('Host', ctx.host)}
      ${tr('Server Port', String(ctx.serverPort))}
      ${tr('Path', ctx.path)}
      ${tr('Referer', ctx.referer || 'none')}
      ${tr('Client IP', ctx.clientIP)}
      ${tr('User-Agent', ctx.ua)}
      ${tr('Time (Egypt)', ctx.timeEgypt)}
      ${tr('Time (UTC)', ctx.timeUTC)}
    </table>`;
  const geo = ctx.geo ? `
    <h4 style="margin:16px 0 6px;">GeoIP</h4>
    <table style="border-collapse:collapse;border:1px solid #1f2937;border-radius:8px;width:100%;">
      ${tr('Country', ctx.geo.country)}
      ${tr('Region', ctx.geo.region)}
      ${tr('City', ctx.geo.city)}
      ${tr('ISP / Org', ctx.geo.org)}
      ${tr('Latitude', String(ctx.geo.latitude))}
      ${tr('Longitude', String(ctx.geo.longitude))}
    </table>` : '';
  const prettyPayload = `<pre style="background:#0f172a;color:#e5e7eb;padding:12px;border-radius:8px;overflow:auto;">${escapeHTML(JSON.stringify(payload, null, 2))}</pre>`;
  return `${head}${geo}<h4 style="margin:16px 0 6px;">Backend Payload</h4>${prettyPayload}`;
}

function composeContactHtml(data, ctx) {
  const head = `
    <h3 style="margin:0 0 8px;">New contact submission</h3>
    <table style="border-collapse:collapse;border:1px solid #1f2937;border-radius:8px;width:100%;">
      ${tr('Name', data.name)}
      ${tr('Email', data.email)}
      ${tr('Message', data.message)}
    </table>`;
  const meta = `
    <h4 style="margin:16px 0 6px;">Request Context</h4>
    <table style="border-collapse:collapse;border:1px solid #1f2937;border-radius:8px;width:100%;">
      ${tr('Client IP', ctx.clientIP)}
      ${tr('User-Agent', ctx.ua)}
      ${tr('Path', ctx.path)}
      ${tr('Time (Egypt)', ctx.timeEgypt)}
      ${tr('Time (UTC)', ctx.timeUTC)}
    </table>`;
  return `${head}${meta}`;
}

/** Remove spaces from Gmail App Password (some UIs show it spaced) */
function sanitizePassword(pwd) {
  if (!pwd) return pwd;
  return String(pwd).replace(/\s+/g, '');
}

async function makeTransport() {
  const required = ['EMAIL_USER', 'EMAIL_APP_PASSWORD', 'EMAIL_TO'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length) throw new Error(`Missing ENV vars: ${missing.join(', ')}`);

  const appPwd = sanitizePassword(process.env.EMAIL_APP_PASSWORD);

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: process.env.EMAIL_USER, pass: appPwd }
  });
}

async function sendVisitEmail({ payload, context }) {
  const transporter = await makeTransport();
  const subject = `New visit: ${context.path} (${context.host}:${context.serverPort})`;
  const fromName = process.env.APP_NAME || 'App';

  const text = [
    'New visit',
    `Full URL: ${context.fullUrl}`,
    `Protocol: ${context.proto}`,
    `Host: ${context.host}`,
    `Server Port: ${context.serverPort}`,
    `Path: ${context.path}`,
    `Referer: ${context.referer || 'none'}`,
    `Client IP: ${context.clientIP}`,
    `User-Agent: ${context.ua}`,
    `Time (Egypt): ${context.timeEgypt}`,
    `Time (UTC): ${context.timeUTC}`,
    'GeoIP:',
    `Country: ${context.geo?.country}`,
    `Region: ${context.geo?.region}`,
    `City: ${context.geo?.city}`,
    `ISP: ${context.geo?.org}`,
    `Latitude: ${context.geo?.latitude}`,
    `Longitude: ${context.geo?.longitude}`,
    'Payload:',
    JSON.stringify(payload, null, 2)
  ].join('\n');

  const mailOptions = {
    from: `"${fromName}" <${process.env.EMAIL_USER}>`,
    to: process.env.EMAIL_TO,
    subject,
    text,
    html: composeVisitHtml(payload, context)
  };

  return transporter.sendMail(mailOptions);
}

async function sendContactEmail({ name, email, message, context }) {
  const transporter = await makeTransport();
  const subject = `Contact: ${name} <${email}>`;
  const fromName = process.env.APP_NAME || 'App';

  const text = `Name: ${name}\nEmail: ${email}\nMessage: ${message}\nTime (Egypt): ${context.timeEgypt}\nTime (UTC): ${context.timeUTC}`;

  const mailOptions = {
    from: `"${fromName}" <${process.env.EMAIL_USER}>`,
    to: process.env.EMAIL_TO,
    subject,
    text,
    html: composeContactHtml({ name, email, message }, context)
  };

  return transporter.sendMail(mailOptions);
}

module.exports = { sendVisitEmail, sendContactEmail };
