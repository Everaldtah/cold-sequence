/**
 * Leads routes — CRUD + CSV import.
 */
const express = require("express");
const multer = require("multer");
const { parse } = require("csv-parse/sync");
const fs = require("fs");
const { db } = require("../db");

const router = express.Router();
const upload = multer({ dest: "/tmp/uploads/" });

// List leads
router.get("/", (req, res) => {
  const { status, limit = 50, offset = 0 } = req.query;
  let query = "SELECT * FROM leads WHERE 1=1";
  const params = [];
  if (status) { query += " AND status = ?"; params.push(status); }
  query += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
  params.push(parseInt(limit), parseInt(offset));
  const leads = db.prepare(query).all(...params);
  const total = db.prepare("SELECT COUNT(*) as n FROM leads").get().n;
  res.json({ leads, total });
});

// Get one lead
router.get("/:id", (req, res) => {
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(req.params.id);
  if (!lead) return res.status(404).json({ error: "Not found" });
  res.json(lead);
});

// Create one lead
router.post("/", (req, res) => {
  const { email, first_name, last_name, company, title, website, custom1, custom2 } = req.body;
  if (!email) return res.status(400).json({ error: "email required" });
  try {
    const result = db.prepare(
      "INSERT INTO leads (email, first_name, last_name, company, title, website, custom1, custom2) VALUES (?,?,?,?,?,?,?,?)"
    ).run(email, first_name, last_name, company, title, website, custom1, custom2);
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (e) {
    if (e.message.includes("UNIQUE")) return res.status(409).json({ error: "Email already exists" });
    res.status(500).json({ error: e.message });
  }
});

// CSV import
router.post("/import", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });

  const content = fs.readFileSync(req.file.path, "utf-8");
  fs.unlinkSync(req.file.path);

  let records;
  try {
    records = parse(content, { columns: true, skip_empty_lines: true, trim: true });
  } catch (e) {
    return res.status(400).json({ error: `CSV parse error: ${e.message}` });
  }

  const insert = db.prepare(
    "INSERT OR IGNORE INTO leads (email, first_name, last_name, company, title, website, custom1, custom2) VALUES (?,?,?,?,?,?,?,?)"
  );
  const insertMany = db.transaction((rows) => {
    let imported = 0, skipped = 0;
    for (const row of rows) {
      const email = row.email || row.Email || row.EMAIL;
      if (!email) { skipped++; continue; }
      const r = insert.run(
        email.trim(),
        row.first_name || row["First Name"] || row.firstname || "",
        row.last_name || row["Last Name"] || row.lastname || "",
        row.company || row.Company || "",
        row.title || row.Title || row["Job Title"] || "",
        row.website || row.Website || "",
        row.custom1 || row.Custom1 || "",
        row.custom2 || row.Custom2 || ""
      );
      if (r.changes > 0) imported++; else skipped++;
    }
    return { imported, skipped };
  });

  const result = insertMany(records);
  res.json({ message: "Import complete", ...result, total_rows: records.length });
});

// Unsubscribe a lead
router.post("/:id/unsubscribe", (req, res) => {
  db.prepare("UPDATE leads SET status = 'unsubscribed', unsubscribed_at = ? WHERE id = ?")
    .run(new Date().toISOString(), req.params.id);
  res.json({ message: "Unsubscribed" });
});

// Delete lead
router.delete("/:id", (req, res) => {
  db.prepare("DELETE FROM leads WHERE id = ?").run(req.params.id);
  res.json({ message: "Deleted" });
});

module.exports = { router };
