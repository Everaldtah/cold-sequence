/**
 * Cold Sequence — CSV-based cold outreach email sequencer for freelancers and small agencies.
 * Upload a CSV of leads, configure multi-step email sequences, and automate personalized outreach.
 */
require("dotenv").config();
const express = require("express");
const cron = require("node-cron");
const path = require("path");
const { router: leadsRouter } = require("./routes/leads");
const { router: sequencesRouter } = require("./routes/sequences");
const { router: campaignsRouter } = require("./routes/campaigns");
const { processQueue } = require("./sequencer");
const { initDb } = require("./db");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve tracking pixel
app.get("/t/:trackingId.gif", (req, res) => {
  const { trackingId } = req.params;
  const { db } = require("./db");
  db.prepare("UPDATE outbox SET opened_at = COALESCE(opened_at, ?) WHERE tracking_id = ?")
    .run(new Date().toISOString(), trackingId);
  res.setHeader("Content-Type", "image/gif");
  res.setHeader("Cache-Control", "no-store");
  // 1x1 transparent GIF
  res.send(Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64"));
});

app.use("/api/leads", leadsRouter);
app.use("/api/sequences", sequencesRouter);
app.use("/api/campaigns", campaignsRouter);

app.get("/health", (req, res) => res.json({ status: "ok", service: "cold-sequence" }));

app.get("/api/stats", (req, res) => {
  const { db } = require("./db");
  const stats = {
    leads: db.prepare("SELECT COUNT(*) as n FROM leads").get().n,
    sequences: db.prepare("SELECT COUNT(*) as n FROM sequences").get().n,
    campaigns: db.prepare("SELECT COUNT(*) as n FROM campaigns").get().n,
    emails_sent: db.prepare("SELECT COUNT(*) as n FROM outbox WHERE status = 'sent'").get().n,
    emails_opened: db.prepare("SELECT COUNT(*) as n FROM outbox WHERE opened_at IS NOT NULL").get().n,
    replies: db.prepare("SELECT COUNT(*) as n FROM outbox WHERE replied_at IS NOT NULL").get().n,
  };
  stats.open_rate = stats.emails_sent > 0
    ? ((stats.emails_opened / stats.emails_sent) * 100).toFixed(1) + "%"
    : "0%";
  res.json(stats);
});

app.get("/", (req, res) => {
  const { db } = require("./db");
  const stats = {
    leads: db.prepare("SELECT COUNT(*) as n FROM leads").get().n,
    campaigns: db.prepare("SELECT COUNT(*) as n FROM campaigns").get().n,
    sent: db.prepare("SELECT COUNT(*) as n FROM outbox WHERE status='sent'").get().n,
    opened: db.prepare("SELECT COUNT(*) as n FROM outbox WHERE opened_at IS NOT NULL").get().n,
  };
  const campaigns = db.prepare("SELECT c.*, s.name as sequence_name FROM campaigns c LEFT JOIN sequences s ON c.sequence_id = s.id ORDER BY c.created_at DESC LIMIT 10").all();

  const campaignRows = campaigns.map(c => `
    <tr>
      <td style="padding:10px 14px"><strong>${c.name}</strong></td>
      <td style="padding:10px 14px;color:#64748b;font-size:13px">${c.sequence_name || '-'}</td>
      <td style="padding:10px 14px"><span style="background:${c.status==='active'?'#dcfce7':'#f1f5f9'};color:${c.status==='active'?'#166534':'#475569'};padding:2px 10px;border-radius:20px;font-size:12px">${c.status}</span></td>
      <td style="padding:10px 14px;color:#64748b;font-size:13px">${c.created_at?.slice(0,10) || ''}</td>
    </tr>`).join("");

  res.setHeader("Content-Type", "text/html");
  res.send(`<!DOCTYPE html>
<html><head><title>Cold Sequence</title>
<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui;background:#f8fafc;color:#1e293b}
.header{background:linear-gradient(135deg,#0f172a,#1e3a5f);color:white;padding:24px 40px}
.container{max-width:1100px;margin:0 auto;padding:30px 40px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-bottom:30px}
.stat{background:white;border-radius:12px;padding:20px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.stat h3{margin:0;font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:.05em}
.stat p{margin:8px 0 0;font-size:28px;font-weight:700}
table{width:100%;border-collapse:collapse;background:white;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.08);overflow:hidden}
th{background:#f8fafc;padding:10px 14px;text-align:left;font-size:11px;color:#94a3b8;text-transform:uppercase}
tr:hover{background:#fafafa}
code{background:#f1f5f9;padding:2px 8px;border-radius:4px;font-size:13px}
</style></head>
<body>
<div class="header">
<h1 style="margin:0">✉️ Cold Sequence</h1>
<p style="margin:6px 0 0;opacity:.7;font-size:14px">CSV-powered cold outreach sequencer for freelancers & agencies</p>
</div>
<div class="container">
<div class="stats">
<div class="stat"><h3>Leads</h3><p>${stats.leads}</p></div>
<div class="stat"><h3>Emails Sent</h3><p>${stats.sent}</p></div>
<div class="stat"><h3>Opened</h3><p style="color:#4F46E5">${stats.opened}</p></div>
<div class="stat"><h3>Campaigns</h3><p>${stats.campaigns}</p></div>
</div>
<h2 style="margin:0 0 16px">Recent Campaigns</h2>
<table>
<thead><tr><th>Campaign</th><th>Sequence</th><th>Status</th><th>Created</th></tr></thead>
<tbody>${campaignRows || '<tr><td colspan="4" style="padding:40px;text-align:center;color:#94a3b8">No campaigns yet — use the API to create one</td></tr>'}</tbody>
</table>
<div style="background:white;border-radius:12px;padding:24px;margin-top:24px;box-shadow:0 1px 3px rgba(0,0,0,.08)">
<h3 style="margin:0 0 16px;font-size:16px">Quick Start</h3>
<pre style="background:#f8fafc;padding:16px;border-radius:8px;font-size:13px;overflow:auto">
# 1. Upload leads CSV
curl -X POST /api/leads/import -F "file=@leads.csv"

# 2. Create a sequence
curl -X POST /api/sequences -H "Content-Type: application/json" \\
  -d '{"name":"Agency Outreach","steps":[
    {"day_offset":0,"subject":"Quick question about {{company}}","body":"Hi {{first_name}},..."},
    {"day_offset":3,"subject":"Following up","body":"Hi {{first_name}}, just checking in..."},
    {"day_offset":7,"subject":"Last note","body":"Hi {{first_name}}, last message..."}
  ]}'

# 3. Create a campaign
curl -X POST /api/campaigns -H "Content-Type: application/json" \\
  -d '{"name":"April Outreach","sequence_id":1,"lead_ids":[1,2,3]}'

# 4. Activate
curl -X POST /api/campaigns/1/activate
</pre>
</div>
</div></body></html>`);
});

// Process email queue every 5 minutes
cron.schedule("*/5 * * * *", () => processQueue());

initDb();
app.listen(PORT, () => {
  console.log(`Cold Sequence running on http://localhost:${PORT}`);
});
