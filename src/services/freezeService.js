const { v4: uuidv4 } = require("uuid");
const { db } = require("../db");
const { transitionClue, canTransition } = require("../utils/stateMachine");

function generateFreezeNo() {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const rand = Math.floor(Math.random() * 90000 + 10000);
  return `ZF${y}${m}${d}${rand}`;
}

function createFreezeOrder(clueId, data, operator) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) throw new Error("线索不存在");

  if (!canTransition(clue.status, "freezing")) {
    throw new Error(`当前状态 ${clue.status} 不能发起止付`);
  }

  const existing = db
    .prepare("SELECT * FROM freeze_orders WHERE clue_id = ?")
    .get(clueId);
  if (existing) throw new Error("该线索已有止付工单");

  const id = uuidv4();
  const freezeNo = generateFreezeNo();
  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  db.prepare(
    `INSERT INTO freeze_orders (
    id, clue_id, freeze_no, involved_accounts, freeze_amount,
    status, applicant, remark, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, 'freezing', ?, ?, ?, ?)`,
  ).run(
    id,
    clueId,
    freezeNo,
    data.involved_accounts || null,
    data.freeze_amount || 0,
    operator || "system",
    data.remark || null,
    now,
    now,
  );

  transitionClue(clueId, "freezing", operator, `发起止付工单 ${freezeNo}`);

  return getFreezeOrderById(id);
}

function getFreezeOrderById(id) {
  return db.prepare("SELECT * FROM freeze_orders WHERE id = ?").get(id);
}

function getFreezeOrderByClueId(clueId) {
  return db
    .prepare("SELECT * FROM freeze_orders WHERE clue_id = ?")
    .get(clueId);
}

function getFreezeOrderList(params = {}) {
  const where = [];
  const values = {};

  if (params.status) {
    where.push("status = @status");
    values.status = params.status;
  }
  if (params.district_id) {
    where.push(
      "clue_id IN (SELECT id FROM clues WHERE district_id = @district_id)",
    );
    values.district_id = params.district_id;
  }

  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  const sql = `SELECT * FROM freeze_orders ${whereSql} ORDER BY created_at DESC`;
  return db.prepare(sql).all(values);
}

function completeFreeze(id, recoveredAmount, approver, remark) {
  const order = db.prepare("SELECT * FROM freeze_orders WHERE id = ?").get(id);
  if (!order) throw new Error("止付工单不存在");
  if (order.status !== "freezing") throw new Error("当前状态不能完成止付");

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  db.prepare(
    `UPDATE freeze_orders SET 
              status = 'frozen', recovered_amount = ?, approver = ?, remark = ?,
              updated_at = ? WHERE id = ?`,
  ).run(recoveredAmount || 0, approver || null, remark || null, now, id);

  transitionClue(
    order.clue_id,
    "frozen",
    approver || "system",
    remark || "止付完成",
  );

  return {
    ...order,
    status: "frozen",
    recovered_amount: recoveredAmount || 0,
    updated_at: now,
  };
}

module.exports = {
  createFreezeOrder,
  getFreezeOrderById,
  getFreezeOrderByClueId,
  getFreezeOrderList,
  completeFreeze,
  generateFreezeNo,
};
