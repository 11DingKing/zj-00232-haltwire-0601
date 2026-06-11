const { db } = require("../db");
const { transitionClue, canTransition } = require("../utils/stateMachine");

function startProcessing(clueId, officerId, operator) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) throw new Error("线索不存在");

  const result = transitionClue(
    clueId,
    "processing",
    operator,
    "劝阻员开始处置",
  );

  db.prepare(
    `INSERT INTO disposal_records (clue_id, officer_id, method, result, remark)
              VALUES (?, ?, ?, ?, ?)`,
  ).run(clueId, officerId, "contact_start", null, "开始接触劝阻");

  return result;
}

function submitDisposal(clueId, officerId, result, remark, method) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) throw new Error("线索不存在");

  const validResults = [
    "met_success",
    "phone_success",
    "not_found",
    "defrauded",
  ];
  if (!validResults.includes(result)) {
    throw new Error("无效的处置结果");
  }

  if (!canTransition(clue.status, result)) {
    throw new Error(`当前状态 ${clue.status} 不能跳转到 ${result}`);
  }

  const submitTx = db.transaction(() => {
    const now = new Date().toISOString().replace("T", " ").substring(0, 19);

    const deadline = new Date(clue.deadline_at);
    const disposedAt = new Date(now);
    const isTimely = disposedAt <= deadline ? 1 : 0;

    db.prepare(
      `UPDATE clues SET 
              disposal_result = ?, disposal_remark = ?, disposed_at = ?,
              is_timely = ?, updated_at = ?
              WHERE id = ?`,
    ).run(result, remark || null, now, isTimely, now, clueId);

    transitionClue(clueId, result, officerId, remark || `处置结果: ${result}`);

    db.prepare(
      `INSERT INTO disposal_records (clue_id, officer_id, method, result, remark, contact_time)
              VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(clueId, officerId, method || "phone", result, remark || null, now);

    return {
      ...clue,
      status: result,
      disposal_result: result,
      is_timely: isTimely,
      disposed_at: now,
    };
  });

  return submitTx();
}

function getDisposalRecords(clueId) {
  return db
    .prepare(
      `SELECT dr.*, o.name as officer_name
                     FROM disposal_records dr
                     LEFT JOIN officers o ON dr.officer_id = o.id
                     WHERE dr.clue_id = ?
                     ORDER BY dr.created_at DESC`,
    )
    .all(clueId);
}

module.exports = {
  startProcessing,
  submitDisposal,
  getDisposalRecords,
};
