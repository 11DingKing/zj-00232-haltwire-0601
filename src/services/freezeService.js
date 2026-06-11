const { v4: uuidv4 } = require("uuid");
const { db } = require("../db");
const { transitionClue, canTransition } = require("../utils/stateMachine");

const FREEZE_ITEM_TRANSITIONS = {
  apply_frozen: ["frozen"],
  frozen: ["partial_returned", "closed"],
  partial_returned: ["partial_returned", "closed"],
  closed: [],
};

const FREEZE_ITEM_STATUS_LABELS = {
  apply_frozen: "申请冻结",
  frozen: "已冻结",
  partial_returned: "部分返还",
  closed: "已结案",
};

function canTransitionItem(from, to) {
  const validTos = FREEZE_ITEM_TRANSITIONS[from];
  return validTos && validTos.includes(to);
}

function generateFreezeNo() {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const rand = Math.floor(Math.random() * 90000 + 10000);
  return `ZF${y}${m}${d}${rand}`;
}

function syncFreezeOrderSummary(orderId) {
  const summary = db
    .prepare(
      `
    SELECT
      COALESCE(SUM(fi.freeze_amount), 0) as total_freeze_amount,
      COALESCE(SUM(fi.returned_amount), 0) as total_returned_amount,
      COUNT(fi.id) as item_count,
      SUM(CASE WHEN fi.status = 'closed' THEN 1 ELSE 0 END) as closed_count
    FROM freeze_items fi WHERE fi.freeze_order_id = ?
  `,
    )
    .get(orderId);

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);
  const newStatus =
    summary.item_count > 0 && summary.closed_count === summary.item_count
      ? "frozen"
      : "freezing";

  db.prepare(
    `
    UPDATE freeze_orders
    SET freeze_amount = ?, recovered_amount = ?, status = ?, updated_at = ?
    WHERE id = ?
  `,
  ).run(
    summary.total_freeze_amount,
    summary.total_returned_amount,
    newStatus,
    now,
    orderId,
  );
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

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO freeze_orders (
      id, clue_id, freeze_no, involved_accounts, freeze_amount,
      status, applicant, remark, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, 'freezing', ?, ?, ?, ?)`,
    ).run(
      id,
      clueId,
      freezeNo,
      data.involved_accounts || null,
      operator || "system",
      data.remark || null,
      now,
      now,
    );

    if (data.items && data.items.length > 0) {
      for (const item of data.items) {
        addFreezeItemInner(id, item, operator);
      }
    }

    transitionClue(clueId, "freezing", operator, `发起止付工单 ${freezeNo}`);
  });

  tx();
  return getFreezeOrderById(id);
}

function addFreezeItemInner(orderId, itemData, operator) {
  const id = uuidv4();
  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  db.prepare(
    `
    INSERT INTO freeze_items (
      id, freeze_order_id, account_no, account_name, bank_name,
      freeze_amount, returned_amount, status, applicant, remark,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, 'apply_frozen', ?, ?, ?, ?)
  `,
  ).run(
    id,
    orderId,
    itemData.account_no,
    itemData.account_name || null,
    itemData.bank_name || null,
    itemData.freeze_amount || 0,
    itemData.applicant || operator || null,
    itemData.remark || null,
    now,
    now,
  );

  db.prepare(
    `
    INSERT INTO freeze_item_status_logs (freeze_item_id, from_status, to_status, operator, remark)
    VALUES (?, NULL, 'apply_frozen', ?, ?)
  `,
  ).run(id, operator || "system", "登记冻结明细");

  syncFreezeOrderSummary(orderId);

  return db.prepare("SELECT * FROM freeze_items WHERE id = ?").get(id);
}

function addFreezeItem(orderId, itemData, operator) {
  const order = db
    .prepare("SELECT * FROM freeze_orders WHERE id = ?")
    .get(orderId);
  if (!order) throw new Error("止付工单不存在");

  return addFreezeItemInner(orderId, itemData, operator);
}

function getFreezeItems(orderId) {
  return db
    .prepare(
      "SELECT * FROM freeze_items WHERE freeze_order_id = ? ORDER BY created_at ASC",
    )
    .all(orderId);
}

function getFreezeItemById(itemId) {
  return db.prepare("SELECT * FROM freeze_items WHERE id = ?").get(itemId);
}

function transitionFreezeItem(itemId, toStatus, operator, remark) {
  const item = db
    .prepare("SELECT * FROM freeze_items WHERE id = ?")
    .get(itemId);
  if (!item) throw new Error("冻结明细不存在");

  if (!canTransitionItem(item.status, toStatus)) {
    throw new Error(
      `状态不可跳转: ${FREEZE_ITEM_STATUS_LABELS[item.status]} → ${FREEZE_ITEM_STATUS_LABELS[toStatus]}`,
    );
  }

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const tx = db.transaction(() => {
    const updateFields = { status: toStatus, updated_at: now, id: itemId };
    const setClauses = ["status = @status", "updated_at = @updated_at"];

    if (toStatus === "frozen") {
      updateFields.freeze_at = now;
      setClauses.push("freeze_at = @freeze_at");
    }
    if (toStatus === "closed") {
      updateFields.close_at = now;
      setClauses.push("close_at = @close_at");
    }

    db.prepare(
      `UPDATE freeze_items SET ${setClauses.join(", ")} WHERE id = @id`,
    ).run(updateFields);

    db.prepare(
      `
      INSERT INTO freeze_item_status_logs (freeze_item_id, from_status, to_status, operator, remark)
      VALUES (?, ?, ?, ?, ?)
    `,
    ).run(itemId, item.status, toStatus, operator || "system", remark || null);

    syncFreezeOrderSummary(item.freeze_order_id);
  });

  tx();
  return getFreezeItemById(itemId);
}

function confirmFrozen(itemId, approver, remark, operator) {
  const item = getFreezeItemById(itemId);
  if (!item) throw new Error("冻结明细不存在");
  if (item.status !== "apply_frozen")
    throw new Error("只有申请冻结状态可确认冻结");

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);
  db.prepare("UPDATE freeze_items SET approver = ? WHERE id = ?").run(
    approver || null,
    itemId,
  );

  return transitionFreezeItem(
    itemId,
    "frozen",
    operator,
    remark || "确认冻结成功",
  );
}

function closeFreezeItem(itemId, remark, operator) {
  const item = getFreezeItemById(itemId);
  if (!item) throw new Error("冻结明细不存在");
  if (!["frozen", "partial_returned"].includes(item.status)) {
    throw new Error("只有已冻结或部分返还状态可结案");
  }

  return transitionFreezeItem(itemId, "closed", operator, remark || "结案");
}

function addReturnRecord(itemId, returnData, operator) {
  const item = getFreezeItemById(itemId);
  if (!item) throw new Error("冻结明细不存在");
  if (!["frozen", "partial_returned"].includes(item.status)) {
    throw new Error("当前状态不允许登记返还");
  }

  const returnAmount = parseFloat(returnData.return_amount) || 0;
  if (returnAmount <= 0) throw new Error("返还金额必须大于0");

  const newReturnedTotal = item.returned_amount + returnAmount;
  if (newReturnedTotal > item.freeze_amount) {
    throw new Error(
      `返还金额合计 ${newReturnedTotal} 超过冻结金额 ${item.freeze_amount}`,
    );
  }

  const id = uuidv4();
  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const tx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO freeze_returns (
        id, freeze_item_id, return_amount, return_to_name,
        return_to_account, return_to_bank, remark, operator, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      id,
      itemId,
      returnAmount,
      returnData.return_to_name || null,
      returnData.return_to_account || null,
      returnData.return_to_bank || null,
      returnData.remark || null,
      operator || "system",
      now,
    );

    db.prepare(
      "UPDATE freeze_items SET returned_amount = ?, updated_at = ? WHERE id = ?",
    ).run(newReturnedTotal, now, itemId);

    const newStatus =
      newReturnedTotal >= item.freeze_amount ? "closed" : "partial_returned";
    if (newStatus !== item.status) {
      const remarkText =
        newStatus === "closed" ? "返还金额已足额，自动结案" : "登记部分返还";
      transitionFreezeItem(itemId, newStatus, operator, remarkText);
    } else {
      syncFreezeOrderSummary(item.freeze_order_id);
    }
  });

  tx();
  return getReturnRecords(itemId);
}

function getReturnRecords(itemId) {
  return db
    .prepare(
      "SELECT * FROM freeze_returns WHERE freeze_item_id = ? ORDER BY created_at ASC",
    )
    .all(itemId);
}

function getFreezeItemStatusLogs(itemId) {
  return db
    .prepare(
      "SELECT * FROM freeze_item_status_logs WHERE freeze_item_id = ? ORDER BY created_at ASC",
    )
    .all(itemId);
}

function getFreezeOrderById(id) {
  const order = db.prepare("SELECT * FROM freeze_orders WHERE id = ?").get(id);
  if (!order) return null;
  const items = db
    .prepare(
      "SELECT * FROM freeze_items WHERE freeze_order_id = ? ORDER BY created_at ASC",
    )
    .all(id);
  return { ...order, items };
}

function getFreezeOrderByClueId(clueId) {
  const order = db
    .prepare("SELECT * FROM freeze_orders WHERE clue_id = ?")
    .get(clueId);
  if (!order) return null;
  const items = db
    .prepare(
      "SELECT * FROM freeze_items WHERE freeze_order_id = ? ORDER BY created_at ASC",
    )
    .all(order.id);
  return { ...order, items };
}

function getFreezeOrderList(params = {}) {
  const where = [];
  const values = {};

  if (params.status) {
    where.push("fo.status = @status");
    values.status = params.status;
  }
  if (params.district_id) {
    where.push(
      "fo.clue_id IN (SELECT id FROM clues WHERE district_id = @district_id)",
    );
    values.district_id = params.district_id;
  }

  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  const orders = db
    .prepare(
      `SELECT fo.* FROM freeze_orders fo ${whereSql} ORDER BY fo.created_at DESC`,
    )
    .all(values);

  return orders.map((order) => {
    const items = db
      .prepare(
        "SELECT * FROM freeze_items WHERE freeze_order_id = ? ORDER BY created_at ASC",
      )
      .all(order.id);
    return { ...order, items };
  });
}

function completeFreeze(id, recoveredAmount, approver, remark) {
  const order = db.prepare("SELECT * FROM freeze_orders WHERE id = ?").get(id);
  if (!order) throw new Error("止付工单不存在");
  if (order.status !== "freezing") throw new Error("当前状态不能完成止付");

  const items = db
    .prepare("SELECT * FROM freeze_items WHERE freeze_order_id = ?")
    .all(id);
  const allFrozen =
    items.length > 0 && items.every((i) => i.status !== "apply_frozen");

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  db.prepare(
    `UPDATE freeze_orders SET 
              status = 'frozen', recovered_amount = ?, approver = ?, remark = ?,
              updated_at = ? WHERE id = ?`,
  ).run(recoveredAmount || 0, approver || null, remark || null, now, id);

  if (!allFrozen) {
    for (const item of items) {
      if (item.status === "apply_frozen") {
        transitionFreezeItem(
          item.id,
          "frozen",
          approver || "system",
          "止付完成，批量确认冻结",
        );
      }
    }
  }

  transitionClue(
    order.clue_id,
    "frozen",
    approver || "system",
    remark || "止付完成",
  );

  return getFreezeOrderById(id);
}

function getFullFreezeTracking(orderId) {
  const order = db
    .prepare(
      `
    SELECT fo.*, c.clue_no, c.title as clue_title, c.victim_name, c.victim_phone,
           c.risk_amount, c.status as clue_status, c.district_id,
           d.name as district_name, o.name as officer_name
    FROM freeze_orders fo
    JOIN clues c ON fo.clue_id = c.id
    LEFT JOIN districts d ON c.district_id = d.id
    LEFT JOIN officers o ON c.assigned_officer_id = o.id
    WHERE fo.id = ?
  `,
    )
    .get(orderId);

  if (!order) return null;

  const items = db
    .prepare(
      "SELECT * FROM freeze_items WHERE freeze_order_id = ? ORDER BY created_at ASC",
    )
    .all(orderId);

  for (const item of items) {
    item.returns = db
      .prepare(
        "SELECT * FROM freeze_returns WHERE freeze_item_id = ? ORDER BY created_at ASC",
      )
      .all(item.id);
    item.status_logs = db
      .prepare(
        "SELECT * FROM freeze_item_status_logs WHERE freeze_item_id = ? ORDER BY created_at ASC",
      )
      .all(item.id);
  }

  const totalFreezeAmount = items.reduce((s, i) => s + i.freeze_amount, 0);
  const totalReturnedAmount = items.reduce((s, i) => s + i.returned_amount, 0);
  const unrecoveredAmount = totalFreezeAmount - totalReturnedAmount;

  return {
    order,
    items,
    summary: {
      total_freeze_amount: totalFreezeAmount,
      total_returned_amount: totalReturnedAmount,
      unrecovered_amount: unrecoveredAmount,
      item_count: items.length,
      apply_frozen_count: items.filter((i) => i.status === "apply_frozen")
        .length,
      frozen_count: items.filter((i) => i.status === "frozen").length,
      partial_returned_count: items.filter(
        (i) => i.status === "partial_returned",
      ).length,
      closed_count: items.filter((i) => i.status === "closed").length,
    },
  };
}

module.exports = {
  createFreezeOrder,
  getFreezeOrderById,
  getFreezeOrderByClueId,
  getFreezeOrderList,
  completeFreeze,
  addFreezeItem,
  getFreezeItems,
  getFreezeItemById,
  confirmFrozen,
  closeFreezeItem,
  addReturnRecord,
  getReturnRecords,
  getFreezeItemStatusLogs,
  getFullFreezeTracking,
  generateFreezeNo,
  FREEZE_ITEM_TRANSITIONS,
  FREEZE_ITEM_STATUS_LABELS,
  canTransitionItem,
  syncFreezeOrderSummary,
};
