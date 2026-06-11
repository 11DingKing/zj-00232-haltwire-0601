const express = require("express");
const router = express.Router();
const disposalService = require("../services/disposalService");

router.post("/:clueId/start", (req, res) => {
  try {
    const { officer_id, operator } = req.body;
    const result = disposalService.startProcessing(
      req.params.clueId,
      officer_id,
      operator || officer_id || "officer",
    );
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post("/:clueId/submit", (req, res) => {
  try {
    const { officer_id, result, remark, method } = req.body;
    if (!result) return res.status(400).json({ error: "缺少 result 参数" });
    const data = disposalService.submitDisposal(
      req.params.clueId,
      officer_id,
      result,
      remark,
      method,
    );
    res.json(data);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get("/:clueId/records", (req, res) => {
  try {
    const records = disposalService.getDisposalRecords(req.params.clueId);
    res.json(records);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
