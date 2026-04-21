/**
 * Sequences routes — CRUD for email sequences and steps.
 */
const express = require("express");
const { db } = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const sequences = db.prepare("SELECT * FROM sequences ORDER BY created_at DESC").all();
  const result = sequences.map((s) => {
    const steps = db.prepare("SELECT * FROM sequence_steps WHERE sequence_id = ? ORDER BY step_number").all(s.id);
    return { ...s, steps, step_count: steps.length };
  });
  res.json(result);
});

router.get("/:id", (req, res) => {
  const seq = db.prepare("SELECT * FROM sequences WHERE id = ?").get(req.params.id);
  if (!seq) return res.status(404).json({ error: "Not found" });
  const steps = db.prepare("SELECT * FROM sequence_steps WHERE sequence_id = ? ORDER BY step_number").all(seq.id);
  res.json({ ...seq, steps });
});

router.post("/", (req, res) => {
  const { name, description, steps = [] } = req.body;
  if (!name) return res.status(400).json({ error: "name required" });

  const insertSeq = db.transaction(() => {
    const r = db.prepare("INSERT INTO sequences (name, description) VALUES (?, ?)").run(name, description || "");
    const seqId = r.lastInsertRowid;
    steps.forEach((step, i) => {
      db.prepare(
        "INSERT INTO sequence_steps (sequence_id, step_number, day_offset, subject, body) VALUES (?,?,?,?,?)"
      ).run(seqId, i + 1, step.day_offset || 0, step.subject, step.body);
    });
    return seqId;
  });

  const id = insertSeq();
  res.status(201).json({ id });
});

router.patch("/:id", (req, res) => {
  const { name, description } = req.body;
  if (name) db.prepare("UPDATE sequences SET name = ? WHERE id = ?").run(name, req.params.id);
  if (description) db.prepare("UPDATE sequences SET description = ? WHERE id = ?").run(description, req.params.id);
  res.json({ message: "Updated" });
});

router.post("/:id/steps", (req, res) => {
  const { day_offset, subject, body } = req.body;
  if (!subject || !body) return res.status(400).json({ error: "subject and body required" });
  const maxStep = db.prepare("SELECT MAX(step_number) as m FROM sequence_steps WHERE sequence_id = ?").get(req.params.id);
  const nextStep = (maxStep.m || 0) + 1;
  const r = db.prepare(
    "INSERT INTO sequence_steps (sequence_id, step_number, day_offset, subject, body) VALUES (?,?,?,?,?)"
  ).run(req.params.id, nextStep, day_offset || 0, subject, body);
  res.status(201).json({ id: r.lastInsertRowid, step_number: nextStep });
});

router.delete("/:id", (req, res) => {
  db.prepare("DELETE FROM sequence_steps WHERE sequence_id = ?").run(req.params.id);
  db.prepare("DELETE FROM sequences WHERE id = ?").run(req.params.id);
  res.json({ message: "Deleted" });
});

module.exports = { router };
