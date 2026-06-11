const express = require("express");
const router = express.Router();
const districtService = require("../services/districtService");

router.get("/districts", (req, res) => {
  try {
    const districts = districtService.getDistrictList();
    res.json(districts);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/districts/:id", (req, res) => {
  try {
    const district = districtService.getDistrictById(req.params.id);
    if (!district) return res.status(404).json({ error: "辖区不存在" });
    res.json(district);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/officers", (req, res) => {
  try {
    const { district_id } = req.query;
    const officers = districtService.getOfficerList(district_id);
    res.json(officers);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/officers/:id", (req, res) => {
  try {
    const officer = districtService.getOfficerById(req.params.id);
    if (!officer) return res.status(404).json({ error: "劝阻员不存在" });
    res.json(officer);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/officers/:id/stats", (req, res) => {
  try {
    const stats = districtService.getOfficerStats(req.params.id);
    if (!stats) return res.status(404).json({ error: "劝阻员不存在" });
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
