const { db } = require("../db");
const { transitionClue, canTransition } = require("../utils/stateMachine");

function startProcessing(clueId, officerId, operator) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) throw new Error("线索不存在");

  if (clue.escalated === 1) {
    if (!clue.escalated_officer_id) {
      throw new Error("线索已升级上报，尚未指派接收人，暂不可处置");
    }
    if (clue.escalated_officer_id !== officerId) {
      const receiver = db
        .prepare("SELECT name FROM officers WHERE id = ?")
        .get(clue.escalated_officer_id);
      throw new Error(
        `线索已升级上报，仅接收人${receiver ? receiver.name : ""}可处置`,
      );
    }
  } else if (
    clue.assigned_officer_id &&
    clue.assigned_officer_id !== officerId
  ) {
    const officer = db
      .prepare("SELECT name FROM officers WHERE id = ?")
      .get(clue.assigned_officer_id);
    throw new Error(
      `该线索已派发给 ${officer ? officer.name : ""}，非指派人员不可处置`,
    );
  }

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

  if (clue.escalated === 1) {
    if (!clue.escalated_officer_id) {
      throw new Error("线索已升级上报，尚未指派接收人，暂不可处置");
    }
    if (clue.escalated_officer_id !== officerId) {
      const receiver = db
        .prepare("SELECT name FROM officers WHERE id = ?")
        .get(clue.escalated_officer_id);
      throw new Error(
        `线索已升级上报，仅接收人${receiver ? receiver.name : ""}可处置`,
      );
    }
  } else if (
    clue.assigned_officer_id &&
    clue.assigned_officer_id !== officerId
  ) {
    const officer = db
      .prepare("SELECT name FROM officers WHERE id = ?")
      .get(clue.assigned_officer_id);
    throw new Error(
      `该线索已派发给 ${officer ? officer.name : ""}，非指派人员不可处置`,
    );
  }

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

    db.prepare(
      `UPDATE clues SET 
              disposal_result = ?, disposal_remark = ?, updated_at = ?
              WHERE id = ?`,
    ).run(result, remark || null, now, clueId);

    transitionClue(clueId, result, officerId, remark || `处置结果: ${result}`);

    db.prepare(
      `INSERT INTO disposal_records (clue_id, officer_id, method, result, remark, contact_time)
              VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(clueId, officerId, method || "phone", result, remark || null, now);

    const updated = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
    return {
      ...clue,
      status: updated.status,
      disposal_result: updated.disposal_result,
      is_timely: updated.is_timely,
      disposed_at: updated.disposed_at,
      first_processing_at: updated.first_processing_at,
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
