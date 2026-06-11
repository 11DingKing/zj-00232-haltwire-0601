const express = require("express");
const router = express.Router();
const statsService = require("../services/statsService");

router.get("/district/:districtId", (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const stats = statsService.getDistrictStats(
      req.params.districtId,
      start_date,
      end_date,
    );
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/districts", (req, res) => {
  try {
    const { start_date, end_date } = req.query;
    const stats = statsService.getAllDistrictsStats(start_date, end_date);
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/urgency", (req, res) => {
  try {
    const { district_id } = req.query;
    const stats = statsService.getUrgencyStats(district_id);
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/source", (req, res) => {
  try {
    const { district_id } = req.query;
    const stats = statsService.getSourceStats(district_id);
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/overview", (req, res) => {
  try {
    const { district_id } = req.query;
    const overview = statsService.getStatusOverview(district_id);
    res.json(overview);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
