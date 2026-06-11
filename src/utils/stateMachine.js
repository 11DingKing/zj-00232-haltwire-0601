const { db } = require("../db");
const { formatNow, formatDate } = require("./helpers");

const CLUE_TRANSITIONS = {
  pending: ["assigned", "escalated", "merged"],
  assigned: ["processing", "escalated", "merged"],
  processing: [
    "met_success",
    "phone_success",
    "not_found",
    "defrauded",
    "escalated",
    "merged",
  ],
  escalated: [
    "processing",
    "met_success",
    "phone_success",
    "not_found",
    "defrauded",
  ],
  merged: [],
  defrauded: ["freezing"],
  freezing: ["frozen"],
  met_success: [],
  phone_success: [],
  not_found: [],
  frozen: [],
};

const FREEZE_ITEM_TRANSITIONS = {
  apply_frozen: ["frozen"],
  frozen: ["partial_returned", "closed"],
  partial_returned: ["partial_returned", "closed"],
  closed: [],
};

const CLUE_STATUS_LABELS = {
  pending: "待派发",
  assigned: "已派发",
  processing: "处置中",
  escalated: "已升级",
  merged: "已合并",
  met_success: "见面成功",
  phone_success: "电话成功",
  not_found: "查无此人",
  defrauded: "已被骗",
  freezing: "止付中",
  frozen: "已止付",
};

const FREEZE_ITEM_STATUS_LABELS = {
  apply_frozen: "申请冻结",
  frozen: "已冻结",
  partial_returned: "部分返还",
  closed: "已结案",
};

const URGENCY_LEVELS = {
  high: { label: "高危", deadlineMinutes: 30 },
  medium: { label: "中危", deadlineMinutes: 120 },
  low: { label: "低危", deadlineMinutes: 360 },
};

const SOURCE_TYPES = {
  transfer: "陌生高频转账",
  call: "涉诈号码通话",
  app: "可疑应用安装",
};

const CLUE_ACTIVE_STATUSES = ["pending", "assigned", "processing", "escalated"];

const CLUE_DISPOSAL_TERMINAL_STATUSES = [
  "met_success",
  "phone_success",
  "not_found",
  "defrauded",
];

const CLUE_DISPOSED_STATUSES = [
  "met_success",
  "phone_success",
  "not_found",
  "defrauded",
  "freezing",
  "frozen",
];

const CLUE_SUCCESS_STATUSES = ["met_success", "phone_success"];

const CLUE_DEFRAUDED_STATUSES = ["defrauded", "freezing", "frozen"];

function canTransition(transitionsMap, from, to) {
  const validTos = transitionsMap[from];
  return validTos && validTos.includes(to);
}

function isTerminal(transitionsMap, status) {
  const validTos = transitionsMap[status];
  return !validTos || validTos.length === 0;
}

function canTransitionClue(from, to) {
  return canTransition(CLUE_TRANSITIONS, from, to);
}

function canTransitionFreezeItem(from, to) {
  return canTransition(FREEZE_ITEM_TRANSITIONS, from, to);
}

function isClueTerminal(status) {
  return isTerminal(CLUE_TRANSITIONS, status);
}

function isFreezeItemTerminal(status) {
  return isTerminal(FREEZE_ITEM_TRANSITIONS, status);
}

function transitionClue(clueId, toStatus, operator, remark) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) {
    throw new Error("线索不存在");
  }
  if (!canTransitionClue(clue.status, toStatus)) {
    throw new Error(
      `状态不可逆向跳转: ${CLUE_STATUS_LABELS[clue.status]} → ${CLUE_STATUS_LABELS[toStatus]}`,
    );
  }

  const now = formatNow();

  const updateFields = { status: toStatus, updated_at: now };
  const setClauses = ["status = @status", "updated_at = @updated_at"];

  if (toStatus === "processing" && !clue.first_processing_at) {
    updateFields.first_processing_at = now;
    setClauses.push("first_processing_at = @first_processing_at");
  }

  if (CLUE_DISPOSAL_TERMINAL_STATUSES.includes(toStatus)) {
    updateFields.disposed_at = now;
    setClauses.push("disposed_at = @disposed_at");

    const effectiveTime = clue.first_processing_at
      ? new Date(clue.first_processing_at)
      : new Date(now);
    const deadline = new Date(clue.deadline_at);
    const isTimely = effectiveTime <= deadline ? 1 : 0;
    updateFields.is_timely = isTimely;
    setClauses.push("is_timely = @is_timely");
  }

  const sql = `UPDATE clues SET ${setClauses.join(", ")} WHERE id = @id`;
  db.prepare(sql).run({ ...updateFields, id: clueId });

  db.prepare(
    `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark)
              VALUES (?, ?, ?, ?, ?)`,
  ).run(clueId, clue.status, toStatus, operator, remark || null);

  return { ...clue, ...updateFields, id: clueId };
}

function transitionFreezeItem(itemId, toStatus, operator, remark) {
  const item = db
    .prepare("SELECT * FROM freeze_items WHERE id = ?")
    .get(itemId);
  if (!item) throw new Error("冻结明细不存在");

  if (!canTransitionFreezeItem(item.status, toStatus)) {
    throw new Error(
      `状态不可跳转: ${FREEZE_ITEM_STATUS_LABELS[item.status]} → ${FREEZE_ITEM_STATUS_LABELS[toStatus]}`,
    );
  }

  const now = formatNow();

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

  return db.prepare("SELECT * FROM freeze_items WHERE id = ?").get(itemId);
}

module.exports = {
  CLUE_TRANSITIONS,
  FREEZE_ITEM_TRANSITIONS,
  CLUE_STATUS_LABELS,
  FREEZE_ITEM_STATUS_LABELS,
  URGENCY_LEVELS,
  SOURCE_TYPES,
  CLUE_ACTIVE_STATUSES,
  CLUE_DISPOSAL_TERMINAL_STATUSES,
  CLUE_DISPOSED_STATUSES,
  CLUE_SUCCESS_STATUSES,
  CLUE_DEFRAUDED_STATUSES,
  canTransition,
  isTerminal,
  canTransitionClue,
  canTransitionFreezeItem,
  isClueTerminal,
  isFreezeItemTerminal,
  transitionClue,
  transitionFreezeItem,
};
