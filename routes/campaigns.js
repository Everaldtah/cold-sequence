/**
 * Campaigns routes — create campaigns, enroll leads, activate.
 */
const express = require("express");
const { db } = require("../db");
const { enrollLeads } = require("../sequencer");

const router = express.Router();

router.get("/", (req, res) => {
  const campaigns = db.prepare(`
    SELECT c.*, s.name as sequence_name,
      (SELECT COUNT(*) FROM campaign_leads WHERE campaign_id = c.id) as lead_count,
      (SELECT COUNT(*) FROM outbox o JOIN campaign_leads cl ON o.campaign_lead_id = cl.id
       WHERE cl.campaign_id = c.id AND o.status = 'sent') as emails_sent,
      (SELECT COUNT(*) FROM outbox o JOIN campaign_leads cl ON o.campaign_lead_id = cl.id
       WHERE cl.campaign_id = c.id AND o.opened_at IS NOT NULL) as emails_opened
    FROM campaigns c LEFT JOIN sequences s ON c.sequence_id = s.id
    ORDER BY c.created_at DESC
  `).all();
  res.json(campaigns);
});

router.get("/:id", (req, res) => {
  const campaign = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(req.params.id);
  if (!campaign) return res.status(404).json({ error: "Not found" });
  const leads = db.prepare(`
    SELECT l.email, l.first_name, l.company, cl.status, cl.current_step, cl.next_send_at
    FROM campaign_leads cl JOIN leads l ON cl.lead_id = l.id
    WHERE cl.campaign_id = ?
  `).all(req.params.id);
  res.json({ ...campaign, leads });
});

router.post("/", (req, res) => {
  const { name, sequence_id, lead_ids = [], from_name, reply_to } = req.body;
  if (!name || !sequence_id) return res.status(400).json({ error: "name and sequence_id required" });

  const seq = db.prepare("SELECT id FROM sequences WHERE id = ?").get(sequence_id);
  if (!seq) return res.status(404).json({ error: "Sequence not found" });

  const r = db.prepare(
    "INSERT INTO campaigns (name, sequence_id, from_name, reply_to) VALUES (?,?,?,?)"
  ).run(name, sequence_id, from_name || process.env.FROM_NAME || "Your Name", reply_to || process.env.REPLY_TO || "");

  const campaignId = r.lastInsertRowid;

  if (lead_ids.length > 0) {
    const insertLead = db.prepare("INSERT OR IGNORE INTO campaign_leads (campaign_id, lead_id) VALUES (?,?)");
    db.transaction(() => lead_ids.forEach((lid) => insertLead.run(campaignId, lid)))();
  }

  res.status(201).json({ id: campaignId });
});

router.post("/:id/leads", (req, res) => {
  const { lead_ids = [] } = req.body;
  const insertLead = db.prepare("INSERT OR IGNORE INTO campaign_leads (campaign_id, lead_id) VALUES (?,?)");
  db.transaction(() => lead_ids.forEach((lid) => insertLead.run(req.params.id, lid)))();
  res.json({ message: `Added ${lead_ids.length} leads` });
});

router.post("/:id/activate", (req, res) => {
  const campaign = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(req.params.id);
  if (!campaign) return res.status(404).json({ error: "Not found" });
  if (campaign.status === "active") return res.status(400).json({ error: "Already active" });

  db.prepare("UPDATE campaigns SET status = 'active', activated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), req.params.id);

  enrollLeads(req.params.id);
  res.json({ message: "Campaign activated", campaign_id: req.params.id });
});

router.post("/:id/pause", (req, res) => {
  db.prepare("UPDATE campaigns SET status = 'paused' WHERE id = ?").run(req.params.id);
  res.json({ message: "Paused" });
});

router.get("/:id/stats", (req, res) => {
  const stats = db.prepare(`
    SELECT
      COUNT(*) as total_enrolled,
      SUM(CASE WHEN cl.status = 'completed' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN cl.status = 'unsubscribed' THEN 1 ELSE 0 END) as unsubscribed,
      (SELECT COUNT(*) FROM outbox o JOIN campaign_leads cl2 ON o.campaign_lead_id = cl2.id
       WHERE cl2.campaign_id = ? AND o.status = 'sent') as sent,
      (SELECT COUNT(*) FROM outbox o JOIN campaign_leads cl2 ON o.campaign_lead_id = cl2.id
       WHERE cl2.campaign_id = ? AND o.opened_at IS NOT NULL) as opened,
      (SELECT COUNT(*) FROM outbox o JOIN campaign_leads cl2 ON o.campaign_lead_id = cl2.id
       WHERE cl2.campaign_id = ? AND o.replied_at IS NOT NULL) as replied
    FROM campaign_leads cl WHERE cl.campaign_id = ?
  `).get(req.params.id, req.params.id, req.params.id, req.params.id);

  res.json({
    ...stats,
    open_rate: stats.sent > 0 ? ((stats.opened / stats.sent) * 100).toFixed(1) + "%" : "0%",
    reply_rate: stats.sent > 0 ? ((stats.replied / stats.sent) * 100).toFixed(1) + "%" : "0%",
  });
});

module.exports = { router };
