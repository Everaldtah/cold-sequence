/**
 * SQLite database setup using better-sqlite3.
 */
const Database = require("better-sqlite3");
const path = require("path");

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "cold_sequence.db");
const db = new Database(DB_PATH);

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      first_name TEXT,
      last_name TEXT,
      company TEXT,
      title TEXT,
      website TEXT,
      custom1 TEXT,
      custom2 TEXT,
      status TEXT DEFAULT 'active',
      unsubscribed_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sequences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sequence_steps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sequence_id INTEGER NOT NULL,
      step_number INTEGER NOT NULL,
      day_offset INTEGER NOT NULL DEFAULT 0,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      FOREIGN KEY (sequence_id) REFERENCES sequences(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sequence_id INTEGER NOT NULL,
      status TEXT DEFAULT 'draft',
      from_name TEXT,
      reply_to TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      activated_at TIMESTAMP,
      FOREIGN KEY (sequence_id) REFERENCES sequences(id)
    );

    CREATE TABLE IF NOT EXISTS campaign_leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL,
      lead_id INTEGER NOT NULL,
      current_step INTEGER DEFAULT 0,
      status TEXT DEFAULT 'enrolled',
      next_send_at TIMESTAMP,
      UNIQUE(campaign_id, lead_id),
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id),
      FOREIGN KEY (lead_id) REFERENCES leads(id)
    );

    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_lead_id INTEGER NOT NULL,
      step_number INTEGER NOT NULL,
      tracking_id TEXT UNIQUE NOT NULL,
      to_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      scheduled_at TIMESTAMP NOT NULL,
      sent_at TIMESTAMP,
      opened_at TIMESTAMP,
      replied_at TIMESTAMP,
      error TEXT,
      FOREIGN KEY (campaign_lead_id) REFERENCES campaign_leads(id)
    );

    CREATE INDEX IF NOT EXISTS idx_outbox_scheduled ON outbox(scheduled_at, status);
    CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
    CREATE INDEX IF NOT EXISTS idx_campaign_leads_next ON campaign_leads(next_send_at, status);
  `);

  // Seed demo data
  const count = db.prepare("SELECT COUNT(*) as n FROM sequences").get().n;
  if (count === 0) {
    const seq = db.prepare("INSERT INTO sequences (name, description) VALUES (?, ?)").run(
      "Agency New Client Outreach",
      "3-step sequence for prospecting new agency clients"
    );
    db.prepare("INSERT INTO sequence_steps (sequence_id, step_number, day_offset, subject, body) VALUES (?, ?, ?, ?, ?)").run(
      seq.lastInsertRowid, 1, 0,
      "Quick question about {{company}}'s marketing",
      `Hi {{first_name}},

I came across {{company}} and noticed you're doing some interesting work in your space.

I run a small agency that helps companies like yours increase qualified leads by 30-50% in 90 days. We've done it for 3 similar companies this quarter.

Worth a 15-minute call this week to see if there's a fit?

Best,
{{sender_name}}`
    );
    db.prepare("INSERT INTO sequence_steps (sequence_id, step_number, day_offset, subject, body) VALUES (?, ?, ?, ?, ?)").run(
      seq.lastInsertRowid, 2, 3,
      "Re: Quick question about {{company}}'s marketing",
      `Hi {{first_name}},

Just following up on my last note — wanted to make sure it didn't get buried.

Happy to send over a short case study from a company similar to {{company}} if that would help.

Still open for a quick call?

Best,
{{sender_name}}`
    );
    db.prepare("INSERT INTO sequence_steps (sequence_id, step_number, day_offset, subject, body) VALUES (?, ?, ?, ?, ?)").run(
      seq.lastInsertRowid, 3, 7,
      "Last note — {{company}}",
      `Hi {{first_name}},

I'll keep this short — last message from me on this.

If the timing isn't right, totally understand. Feel free to reach out whenever it makes sense.

Either way, best of luck with {{company}}!

{{sender_name}}

P.S. If you'd prefer not to hear from me, just reply "unsubscribe" and I'll remove you immediately.`
    );
  }
}

module.exports = { db, initDb };
