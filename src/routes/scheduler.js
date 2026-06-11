const express = require("express");
const router = express.Router();
const schedulerService = require("../services/schedulerService");

router.post("/check-escalate", (req, res) => {
  try {
    const results = schedulerService.checkAndEscalate();
    res.json({ escalated_count: results.length, items: results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/auto-assign", (req, res) => {
  try {
    const results = schedulerService.autoAssignPending();
    res.json({ assigned_count: results.length, items: results });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/escalated", (req, res) => {
  try {
    const { district_id } = req.query;
    const list = schedulerService.getEscalatedList(district_id);
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
