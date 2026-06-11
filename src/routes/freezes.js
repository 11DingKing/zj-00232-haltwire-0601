const express = require("express");
const router = express.Router();
const freezeService = require("../services/freezeService");

router.post("/clue/:clueId", (req, res) => {
  try {
    const { involved_accounts, items, remark, operator } = req.body;
    const order = freezeService.createFreezeOrder(
      req.params.clueId,
      {
        involved_accounts,
        items,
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

router.get("/:orderId/tracking", (req, res) => {
  try {
    const tracking = freezeService.getFullFreezeTracking(req.params.orderId);
    if (!tracking) return res.status(404).json({ error: "止付工单不存在" });
    res.json(tracking);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/:orderId/items", (req, res) => {
  try {
    const {
      account_no,
      account_name,
      bank_name,
      freeze_amount,
      applicant,
      remark,
      operator,
    } = req.body;
    const item = freezeService.addFreezeItem(
      req.params.orderId,
      { account_no, account_name, bank_name, freeze_amount, applicant, remark },
      operator || "admin",
    );
    res.status(201).json(item);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get("/:orderId/items", (req, res) => {
  try {
    const items = freezeService.getFreezeItems(req.params.orderId);
    res.json(items);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/items/:itemId", (req, res) => {
  try {
    const item = freezeService.getFreezeItemById(req.params.itemId);
    if (!item) return res.status(404).json({ error: "冻结明细不存在" });
    res.json(item);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/items/:itemId/confirm-frozen", (req, res) => {
  try {
    const { approver, remark, operator } = req.body;
    const result = freezeService.confirmFrozen(
      req.params.itemId,
      approver,
      remark,
      operator || "admin",
    );
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post("/items/:itemId/close", (req, res) => {
  try {
    const { remark, operator } = req.body;
    const result = freezeService.closeFreezeItem(
      req.params.itemId,
      remark,
      operator || "admin",
    );
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post("/items/:itemId/returns", (req, res) => {
  try {
    const {
      return_amount,
      return_to_name,
      return_to_account,
      return_to_bank,
      remark,
      operator,
    } = req.body;
    const records = freezeService.addReturnRecord(
      req.params.itemId,
      {
        return_amount,
        return_to_name,
        return_to_account,
        return_to_bank,
        remark,
      },
      operator || "admin",
    );
    res.status(201).json(records);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get("/items/:itemId/returns", (req, res) => {
  try {
    const records = freezeService.getReturnRecords(req.params.itemId);
    res.json(records);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/items/:itemId/logs", (req, res) => {
  try {
    const logs = freezeService.getFreezeItemStatusLogs(req.params.itemId);
    res.json(logs);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
