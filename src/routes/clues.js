const express = require("express");
const router = express.Router();
const clueService = require("../services/clueService");

router.post("/", (req, res) => {
  try {
    const {
      source_type,
      title,
      content,
      victim_name,
      victim_phone,
      victim_address,
      district_id,
      risk_amount,
      urgency_level,
      source_channel,
      victim_idcard,
    } = req.body;
    if (!source_type || !title) {
      return res
        .status(400)
        .json({ error: "缺少必填参数: source_type, title" });
    }
    const clue = clueService.createClue({
      source_type,
      title,
      content,
      victim_name,
      victim_phone,
      victim_address,
      district_id,
      risk_amount,
      urgency_level,
      source_channel,
      victim_idcard,
    });
    res.status(201).json(clue);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/", (req, res) => {
  try {
    const { status, urgency_level, source_type, district_id, order_by, limit } =
      req.query;
    const clues = clueService.getClueList({
      status,
      urgency_level,
      source_type,
      district_id,
      order_by,
      limit: limit ? parseInt(limit) : undefined,
    });
    res.json(clues);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/:id", (req, res) => {
  try {
    const clue = clueService.getClueById(req.params.id);
    if (!clue) return res.status(404).json({ error: "线索不存在" });
    res.json(clue);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/:id/assign", (req, res) => {
  try {
    const { officer_id, operator } = req.body;
    if (!officer_id) return res.status(400).json({ error: "缺少 officer_id" });
    const result = clueService.assignClue(
      req.params.id,
      officer_id,
      operator || "admin",
    );
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get("/:id/logs", (req, res) => {
  try {
    const logs = clueService.getClueStatusLogs(req.params.id);
    res.json(logs);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/:id/merged", (req, res) => {
  try {
    const merged = clueService.getMergedClues(req.params.id);
    res.json(merged);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/check-duplicate", (req, res) => {
  try {
    const duplicate = clueService.findDuplicateClue(req.body || {});
    res.json({ is_duplicate: !!duplicate, clue: duplicate });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
