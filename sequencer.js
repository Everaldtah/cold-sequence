/**
 * Sequencer — enrolls leads and processes the email outbox queue.
 */
const { db } = require("./db");
const { sendEmail } = require("./emailer");
const crypto = require("crypto");

function personalize(template, lead, campaign) {
  const vars = {
    "{{first_name}}": lead.first_name || "there",
    "{{last_name}}": lead.last_name || "",
    "{{full_name}}": [lead.first_name, lead.last_name].filter(Boolean).join(" ") || "there",
    "{{company}}": lead.company || "your company",
    "{{title}}": lead.title || "",
    "{{email}}": lead.email,
    "{{sender_name}}": campaign.from_name || "The Team",
    "{{custom1}}": lead.custom1 || "",
    "{{custom2}}": lead.custom2 || "",
  };
  return Object.entries(vars).reduce((t, [k, v]) => t.replaceAll(k, v), template);
}

function enrollLeads(campaignId) {
  const campaign = db.prepare("SELECT * FROM campaigns WHERE id = ?").get(campaignId);
  const steps = db.prepare(
    "SELECT * FROM sequence_steps WHERE sequence_id = ? ORDER BY step_number"
  ).all(campaign.sequence_id);

  if (!steps.length) return;

  const campaignLeads = db.prepare(
    "SELECT cl.*, l.* FROM campaign_leads cl JOIN leads l ON cl.lead_id = l.id WHERE cl.campaign_id = ? AND cl.status = 'enrolled'"
  ).all(campaignId);

  const now = new Date();
  const insertOutbox = db.prepare(`
    INSERT OR IGNORE INTO outbox
    (campaign_lead_id, step_number, tracking_id, to_email, subject, body, scheduled_at)
    VALUES (?,?,?,?,?,?,?)
  `);

  db.transaction(() => {
    for (const cl of campaignLeads) {
      for (const step of steps) {
        const scheduledAt = new Date(now.getTime() + step.day_offset * 24 * 60 * 60 * 1000);
        const subject = personalize(step.subject, cl, campaign);
        const trackingId = crypto.randomUUID();
        const baseUrl = process.env.BASE_URL || "http://localhost:3001";
        const pixel = `<img src="${baseUrl}/t/${trackingId}.gif" width="1" height="1" style="display:none">`;
        const body = personalize(step.body, cl, campaign).replace(/\n/g, "<br>") + pixel;
        insertOutbox.run(cl.id, step.step_number, trackingId, cl.email, subject, body, scheduledAt.toISOString());
      }

      db.prepare("UPDATE campaign_leads SET next_send_at = ?, status = 'active' WHERE id = ?")
        .run(now.toISOString(), cl.id);
    }
  })();

  console.log(`Enrolled ${campaignLeads.length} leads in campaign ${campaignId}`);
}

async function processQueue() {
  const now = new Date().toISOString();
  const pending = db.prepare(`
    SELECT o.*, cl.campaign_id FROM outbox o
    JOIN campaign_leads cl ON o.campaign_lead_id = cl.id
    JOIN campaigns c ON cl.campaign_id = c.id
    WHERE o.status = 'pending' AND o.scheduled_at <= ? AND c.status = 'active'
    ORDER BY o.scheduled_at ASC LIMIT 50
  `).all(now);

  if (!pending.length) return;

  console.log(`Processing ${pending.length} queued emails...`);
  for (const email of pending) {
    const lead = db.prepare(`
      SELECT l.* FROM leads l
      JOIN campaign_leads cl ON cl.lead_id = l.id
      WHERE cl.id = ?
    `).get(email.campaign_lead_id);

    if (!lead || lead.status === "unsubscribed") {
      db.prepare("UPDATE outbox SET status = 'skipped' WHERE id = ?").run(email.id);
      continue;
    }

    const success = await sendEmail({
      to: email.to_email,
      subject: email.subject,
      html: email.body,
    });

    db.prepare("UPDATE outbox SET status = ?, sent_at = ?, error = ? WHERE id = ?").run(
      success ? "sent" : "failed",
      success ? new Date().toISOString() : null,
      success ? null : "Send failed",
      email.id
    );
  }
}

module.exports = { enrollLeads, processQueue };
