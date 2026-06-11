const { db } = require("../db");
const { transitionClue, URGENCY_LEVELS } = require("../utils/stateMachine");

function assignEscalatedClue(clueId, officerId, operator) {
  const clue = db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
  if (!clue) throw new Error("线索不存在");
  if (clue.escalated !== 1) {
    throw new Error("该线索未处于升级状态，不可指派升级接收人");
  }

  const officer = db
    .prepare("SELECT * FROM officers WHERE id = ?")
    .get(officerId);
  if (!officer) throw new Error("接收人不存在");

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const assignTx = db.transaction(() => {
    db.prepare(
      `UPDATE clues SET escalated_officer_id = ?, updated_at = ? WHERE id = ?`,
    ).run(officerId, now, clueId);

    db.prepare(
      `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark)
                VALUES (?, ?, ?, ?, ?)`,
    ).run(
      clueId,
      clue.status,
      clue.status,
      operator || "admin",
      `升级线索指派给 ${officer.name} 处置`,
    );
  });

  assignTx();
  return db.prepare("SELECT * FROM clues WHERE id = ?").get(clueId);
}

function checkAndEscalate() {
  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const overdueClues = db
    .prepare(
      `
    SELECT c.*, d.name as district_name, o.name as officer_name
    FROM clues c
    LEFT JOIN districts d ON c.district_id = d.id
    LEFT JOIN officers o ON c.assigned_officer_id = o.id
    WHERE c.status IN ('pending', 'assigned', 'processing')
      AND c.deadline_at < ?
      AND c.escalated = 0
  `,
    )
    .all(now);

  const results = [];

  for (const clue of overdueClues) {
    try {
      const escalateTx = db.transaction(() => {
        db.prepare(
          `UPDATE clues SET escalated = 1, escalated_at = ?, escalated_to = 'district_leader',
                    escalated_officer_id = NULL, updated_at = ?
                    WHERE id = ?`,
        ).run(now, now, clue.id);

        transitionClue(
          clue.id,
          "escalated",
          "system",
          `超时未处置，自动升级上报（限时 ${URGENCY_LEVELS[clue.urgency_level].deadlineMinutes} 分钟），原处置权已收回，请指派接收人`,
        );
      });

      escalateTx();

      results.push({
        clue_id: clue.id,
        clue_no: clue.clue_no,
        urgency_level: clue.urgency_level,
        district: clue.district_name,
        officer: clue.officer_name,
        deadline_at: clue.deadline_at,
        escalated_at: now,
      });
    } catch (e) {
      console.error("升级失败:", clue.id, e.message);
    }
  }

  return results;
}

function autoAssignPending() {
  const pendingClues = db
    .prepare(
      `
    SELECT * FROM clues
    WHERE status = 'pending' AND district_id IS NOT NULL AND status != 'merged'
    ORDER BY 
      CASE urgency_level 
        WHEN 'high' THEN 1 
        WHEN 'medium' THEN 2 
        WHEN 'low' THEN 3 
      END,
      created_at ASC
  `,
    )
    .all();

  const assigned = [];

  for (const clue of pendingClues) {
    const officer = db
      .prepare(
        `
      SELECT o.* FROM officers o
      WHERE o.district_id = ? AND o.status = 'online'
      ORDER BY (SELECT COUNT(*) FROM clues c WHERE c.assigned_officer_id = o.id AND c.status IN ('assigned', 'processing')) ASC
      LIMIT 1
    `,
      )
      .get(clue.district_id);

    if (officer) {
      try {
        const now = new Date().toISOString().replace("T", " ").substring(0, 19);

        const assignTx = db.transaction(() => {
          db.prepare(
            `UPDATE clues SET assigned_officer_id = ?, assigned_at = ?, updated_at = ?
                      WHERE id = ?`,
          ).run(officer.id, now, now, clue.id);

          transitionClue(
            clue.id,
            "assigned",
            "system",
            `自动派发给 ${officer.name}`,
          );
        });

        assignTx();
        assigned.push({
          clue_id: clue.id,
          officer_id: officer.id,
          officer_name: officer.name,
        });
      } catch (e) {
        console.error("自动派发失败:", clue.id, e.message);
      }
    }
  }

  return assigned;
}

function getEscalatedList(districtId) {
  const where = ["escalated = 1"];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const sql = `SELECT * FROM clues WHERE ${where.join(" AND ")} ORDER BY escalated_at DESC`;
  return db.prepare(sql).all(values);
}

module.exports = {
  checkAndEscalate,
  autoAssignPending,
  getEscalatedList,
  assignEscalatedClue,
};
