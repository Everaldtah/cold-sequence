# ✉️ Cold Sequence

**CSV-powered cold outreach email sequencer for freelancers and small agencies.**

## Problem It Solves

Freelancers and small agencies manually write one-off cold emails or pay $200+/month for tools like Outreach or Apollo that are overkill for a 5-person shop. Cold Sequence lets you upload a CSV of leads, define a multi-step email sequence once, and automatically send personalized follow-ups on a schedule — with open tracking built in. No CRM required.

## Features

- **CSV lead import** — paste any spreadsheet export; auto-maps common column names
- **Multi-step sequences** — define N steps with day offsets (send day 0, 3, 7...)
- **Liquid-style personalization** — `{{first_name}}`, `{{company}}`, `{{title}}`, custom fields
- **Open tracking** — 1x1 pixel tracks when recipients open emails
- **Unsubscribe handling** — instant unsubscribe halts further emails for that lead
- **Campaign analytics** — open rate, reply rate, leads completed per campaign
- **Auto-scheduler** — queue runs every 5 minutes; sequences send on schedule automatically
- **Demo data included** — 3-step agency outreach sequence pre-loaded
- **REST API** — full control via API; integrates with Zapier or n8n

## Tech Stack

- **Node.js 18+**
- **Express** — HTTP server and API
- **better-sqlite3** — embedded SQLite with synchronous API
- **Nodemailer** — SMTP email delivery
- **multer** — CSV file uploads
- **csv-parse** — CSV parsing with auto column detection
- **node-cron** — queue processing every 5 minutes

## Installation

```bash
git clone https://github.com/Everaldtah/cold-sequence
cd cold-sequence
npm install
cp .env.example .env
# Edit .env with your SMTP credentials
npm start
```

## Usage

### 1. Start the server

```bash
npm start
# Server at http://localhost:3001
```

### 2. Import leads from CSV

```bash
# Use the included sample, or your own CSV
curl -X POST http://localhost:3001/api/leads/import \
  -F "file=@sample_leads.csv"
```

CSV columns: `email, first_name, last_name, company, title, website, custom1, custom2`

### 3. Create a sequence (or use the pre-loaded demo)

```bash
curl -X POST http://localhost:3001/api/sequences \
  -H "Content-Type: application/json" \
  -d '{
    "name": "My Outreach",
    "steps": [
      { "day_offset": 0, "subject": "Quick question for {{company}}", "body": "Hi {{first_name}}, ..." },
      { "day_offset": 3, "subject": "Following up", "body": "Hi {{first_name}}, just checking in..." },
      { "day_offset": 7, "subject": "Last note", "body": "Hi {{first_name}}, last message..." }
    ]
  }'
```

### 4. Create a campaign and activate

```bash
# Create campaign
curl -X POST http://localhost:3001/api/campaigns \
  -H "Content-Type: application/json" \
  -d '{"name": "April Outreach", "sequence_id": 1, "lead_ids": [1,2,3,4,5]}'

# Activate (starts the sequence)
curl -X POST http://localhost:3001/api/campaigns/1/activate
```

### 5. Monitor stats

```bash
curl http://localhost:3001/api/campaigns/1/stats
curl http://localhost:3001/api/stats
```

## API Reference

| Endpoint | Method | Description |
|---|---|---|
| `GET /` | GET | Dashboard |
| `GET /api/leads` | GET | List leads |
| `POST /api/leads` | POST | Add a lead |
| `POST /api/leads/import` | POST | Import CSV |
| `POST /api/leads/:id/unsubscribe` | POST | Unsubscribe lead |
| `GET /api/sequences` | GET | List sequences |
| `POST /api/sequences` | POST | Create sequence |
| `POST /api/sequences/:id/steps` | POST | Add step |
| `GET /api/campaigns` | GET | List campaigns |
| `POST /api/campaigns` | POST | Create campaign |
| `POST /api/campaigns/:id/activate` | POST | Activate campaign |
| `POST /api/campaigns/:id/pause` | POST | Pause campaign |
| `GET /api/campaigns/:id/stats` | GET | Campaign stats |
| `GET /api/stats` | GET | Global stats |

## Personalization Variables

| Variable | Description |
|---|---|
| `{{first_name}}` | Lead's first name |
| `{{last_name}}` | Lead's last name |
| `{{full_name}}` | Full name |
| `{{company}}` | Company name |
| `{{title}}` | Job title |
| `{{email}}` | Email address |
| `{{sender_name}}` | Campaign's from_name |
| `{{custom1}}` / `{{custom2}}` | Custom CSV fields |

## Monetization Model

- **Free** — 1 campaign, 25 leads, 3-step sequences
- **Solo** — $19/month — unlimited campaigns + leads, open tracking, unsubscribe management
- **Agency** — $49/month — multi-seat, custom domain tracking pixel, reply detection, CSV export
- **White-label** — $99/month — rebrand for client delivery

Target: freelancers and boutique agencies (10–100 person shops) doing outbound. They won't pay $200+/month for Outreach but they need more than Gmail. Strong PLG potential via word-of-mouth within freelancer communities.

## License

MIT
