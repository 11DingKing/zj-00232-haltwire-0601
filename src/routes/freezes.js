const express = require("express");
const router = express.Router();
const freezeService = require("../services/freezeService");

router.post("/clue/:clueId", (req, res) => {
  try {
    const { involved_accounts, freeze_amount, remark, operator } = req.body;
    const order = freezeService.createFreezeOrder(
      req.params.clueId,
      {
        involved_accounts,
        freeze_amount,
        remark,
      },
      operator || "admin",
    );
    res.status(201).json(order);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get("/", (req, res) => {
  try {
    const { status, district_id } = req.query;
    const orders = freezeService.getFreezeOrderList({ status, district_id });
    res.json(orders);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/:id", (req, res) => {
  try {
    const order = freezeService.getFreezeOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: "止付工单不存在" });
    res.json(order);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/clue/:clueId", (req, res) => {
  try {
    const order = freezeService.getFreezeOrderByClueId(req.params.clueId);
    if (!order) return res.status(404).json({ error: "该线索暂无止付工单" });
    res.json(order);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/:id/complete", (req, res) => {
  try {
    const { recovered_amount, approver, remark } = req.body;
    const result = freezeService.completeFreeze(
      req.params.id,
      parseFloat(recovered_amount) || 0,
      approver,
      remark,
    );
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
