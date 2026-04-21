/**
 * Email sender using Nodemailer.
 */
const nodemailer = require("nodemailer");

let transport = null;

function getTransport() {
  if (transport) return transport;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT || "587"),
    secure: false,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transport;
}

async function sendEmail({ to, subject, html }) {
  const t = getTransport();
  if (!t) {
    console.log(`[EMAIL MOCK] To: ${to} | Subject: ${subject}`);
    return true;
  }
  try {
    await t.sendMail({
      from: `${process.env.FROM_NAME || "Cold Sequence"} <${process.env.SMTP_USER}>`,
      to,
      subject,
      html,
    });
    return true;
  } catch (e) {
    console.error(`Email error to ${to}: ${e.message}`);
    return false;
  }
}

module.exports = { sendEmail };
