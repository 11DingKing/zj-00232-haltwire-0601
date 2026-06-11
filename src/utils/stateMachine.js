const { db } = require("../db");

const VALID_TRANSITIONS = {
  pending: ["assigned", "escalated"],
  assigned: ["processing", "escalated"],
  processing: [
    "met_success",
    "phone_success",
    "not_found",
    "defrauded",
    "escalated",
  ],
  escalated: [
    "processing",
    "met_success",
    "phone_success",
    "not_found",
    "defrauded",
  ],
  defrauded: ["freezing"],
  freezing: ["frozen"],
  met_success: [],
  phone_success: [],
  not_found: [],
  frozen: [],
};

const STATUS_LABELS = {
  pending: "待派发",
  assigned: "已派发",
  processing: "处置中",
  escalated: "已升级",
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

function canTransition(from, to) {
  const validTos = VALID_TRANSITIONS[from];
  return validTos && validTos.includes(to);
}

function transitionClue(clueId, toStatus, operator, remark) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) {
    throw new Error("线索不存在");
  }
  if (!canTransition(clue.status, toStatus)) {
    throw new Error(
      `状态不可逆向跳转: ${STATUS_LABELS[clue.status]} → ${STATUS_LABELS[toStatus]}`,
    );
  }

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const updateFields = { status: toStatus, updated_at: now };
  const setClauses = ["status = @status", "updated_at = @updated_at"];

  if (
    ["met_success", "phone_success", "not_found", "defrauded"].includes(
      toStatus,
    )
  ) {
    updateFields.disposed_at = now;
    setClauses.push("disposed_at = @disposed_at");
  }

  const sql = `UPDATE clues SET ${setClauses.join(", ")} WHERE id = @id`;
  db.prepare(sql).run({ ...updateFields, id: clueId });

  db.prepare(
    `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark)
              VALUES (?, ?, ?, ?, ?)`,
  ).run(clueId, clue.status, toStatus, operator, remark || null);

  return { ...clue, status: toStatus, updated_at: now };
}

module.exports = {
  VALID_TRANSITIONS,
  STATUS_LABELS,
  FREEZE_ITEM_STATUS_LABELS,
  URGENCY_LEVELS,
  SOURCE_TYPES,
  canTransition,
  transitionClue,
};
