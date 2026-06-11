const { db } = require("../db");
const {
  CLUE_DISPOSED_STATUSES,
  CLUE_SUCCESS_STATUSES,
} = require("../utils/stateMachine");

function buildStatusInClause(statuses) {
  return statuses.map((s) => `'${s}'`).join(", ");
}

const DISPOSED_IN = buildStatusInClause(CLUE_DISPOSED_STATUSES);
const SUCCESS_IN = buildStatusInClause(CLUE_SUCCESS_STATUSES);

function getDistrictList() {
  return db.prepare("SELECT * FROM districts ORDER BY name").all();
}

function getDistrictById(id) {
  return db.prepare("SELECT * FROM districts WHERE id = ?").get(id);
}

function getOfficerList(districtId) {
  const where = [];
  const values = [];
  if (districtId) {
    where.push("district_id = ?");
    values.push(districtId);
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  return db
    .prepare(`SELECT * FROM officers ${whereSql} ORDER BY name`)
    .all(...values);
}

function getOfficerById(id) {
  return db.prepare("SELECT * FROM officers WHERE id = ?").get(id);
}

function getOfficerStats(officerId) {
  const officer = getOfficerById(officerId);
  if (!officer) return null;

  const total = db
    .prepare(
      "SELECT COUNT(*) as count FROM clues WHERE assigned_officer_id = ?",
    )
    .get(officerId).count;

  const disposed = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues 
    WHERE assigned_officer_id = ? 
    AND status IN (${DISPOSED_IN})
  `,
    )
    .get(officerId).count;

  const timely = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues 
    WHERE assigned_officer_id = ? 
    AND status IN (${DISPOSED_IN})
    AND is_timely = 1
  `,
    )
    .get(officerId).count;

  const success = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues 
    WHERE assigned_officer_id = ? 
    AND status IN (${SUCCESS_IN})
  `,
    )
    .get(officerId).count;

  const freezeStats = db
    .prepare(
      `
    SELECT
      COUNT(DISTINCT fo.id) as freeze_count,
      COALESCE(SUM(fi.freeze_amount), 0) as total_freeze_amount,
      COALESCE(SUM(fi.returned_amount), 0) as total_returned_amount
    FROM freeze_orders fo
    JOIN clues c ON fo.clue_id = c.id
    LEFT JOIN freeze_items fi ON fi.freeze_order_id = fo.id
    WHERE c.assigned_officer_id = ?
  `,
    )
    .get(officerId);

  return {
    officer,
    total_clues: total,
    disposed_clues: disposed,
    timely_clues: timely,
    timely_rate: disposed > 0 ? ((timely / disposed) * 100).toFixed(2) : "0.00",
    success_clues: success,
    success_rate:
      disposed > 0 ? ((success / disposed) * 100).toFixed(2) : "0.00",
    freeze_count: freezeStats.freeze_count || 0,
    total_freeze_amount: freezeStats.total_freeze_amount || 0,
    total_returned_amount: freezeStats.total_returned_amount || 0,
    unrecovered_amount:
      (freezeStats.total_freeze_amount || 0) -
      (freezeStats.total_returned_amount || 0),
  };
}

module.exports = {
  getDistrictList,
  getDistrictById,
  getOfficerList,
  getOfficerById,
  getOfficerStats,
};
