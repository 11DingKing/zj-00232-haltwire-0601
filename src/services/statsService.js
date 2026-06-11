const { db } = require("../db");
const { STATUS_LABELS } = require("../utils/stateMachine");

function getDistrictStats(districtId, startDate, endDate) {
  const where = [];
  const values = {};

  if (districtId) {
    where.push("c.district_id = @district_id");
    values.district_id = districtId;
  }
  if (startDate) {
    where.push("c.created_at >= @start_date");
    values.start_date = startDate;
  }
  if (endDate) {
    where.push("c.created_at <= @end_date");
    values.end_date = endDate;
  }

  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";

  const total = db
    .prepare(`SELECT COUNT(*) as count FROM clues c ${whereSql}`)
    .get(values).count;

  const timelyDisposed = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues c
    ${whereSql}
    AND c.status IN ('met_success', 'phone_success', 'not_found', 'defrauded', 'freezing', 'frozen')
    AND c.is_timely = 1
  `,
    )
    .get(values).count;

  const totalDisposed = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues c
    ${whereSql}
    AND c.status IN ('met_success', 'phone_success', 'not_found', 'defrauded', 'freezing', 'frozen')
  `,
    )
    .get(values).count;

  const successDisposed = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues c
    ${whereSql}
    AND c.status IN ('met_success', 'phone_success')
  `,
    )
    .get(values).count;

  const defraudedCount = db
    .prepare(
      `
    SELECT COUNT(*) as count FROM clues c
    ${whereSql}
    AND c.status IN ('defrauded', 'freezing', 'frozen')
  `,
    )
    .get(values).count;

  const freezeStats = db
    .prepare(
      `
    SELECT 
      COUNT(*) as freeze_count,
      COALESCE(SUM(fo.freeze_amount), 0) as total_freeze_amount,
      COALESCE(SUM(fo.recovered_amount), 0) as total_recovered_amount
    FROM freeze_orders fo
    JOIN clues c ON fo.clue_id = c.id
    ${whereSql}
  `,
    )
    .get(values);

  const timelyRate =
    totalDisposed > 0
      ? ((timelyDisposed / totalDisposed) * 100).toFixed(2)
      : "0.00";
  const successRate =
    totalDisposed > 0
      ? ((successDisposed / totalDisposed) * 100).toFixed(2)
      : "0.00";

  return {
    total_clues: total,
    total_disposed: totalDisposed,
    timely_disposed: timelyDisposed,
    timely_rate: parseFloat(timelyRate),
    success_disposed: successDisposed,
    success_rate: parseFloat(successRate),
    defrauded_count: defraudedCount,
    freeze_count: freezeStats.freeze_count,
    total_freeze_amount: freezeStats.total_freeze_amount,
    total_recovered_amount: freezeStats.total_recovered_amount,
  };
}

function getAllDistrictsStats(startDate, endDate) {
  const districts = db.prepare("SELECT * FROM districts ORDER BY name").all();
  const results = [];

  for (const district of districts) {
    const stats = getDistrictStats(district.id, startDate, endDate);
    results.push({
      district_id: district.id,
      district_name: district.name,
      ...stats,
    });
  }

  return results;
}

function getUrgencyStats(districtId) {
  const where = [];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";

  return db
    .prepare(
      `
    SELECT urgency_level, COUNT(*) as count,
      SUM(CASE WHEN status IN ('met_success','phone_success','not_found','defrauded','freezing','frozen') THEN 1 ELSE 0 END) as disposed
    FROM clues
    ${whereSql}
    GROUP BY urgency_level
    ORDER BY 
      CASE urgency_level WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END
  `,
    )
    .all(values);
}

function getSourceStats(districtId) {
  const where = [];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";

  return db
    .prepare(
      `
    SELECT source_type, COUNT(*) as count,
      SUM(CASE WHEN status IN ('met_success','phone_success','not_found','defrauded','freezing','frozen') THEN 1 ELSE 0 END) as disposed
    FROM clues
    ${whereSql}
    GROUP BY source_type
  `,
    )
    .all(values);
}

function getStatusOverview(districtId) {
  const where = [];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";

  const rows = db
    .prepare(
      `
    SELECT status, COUNT(*) as count FROM clues
    ${whereSql}
    GROUP BY status
  `,
    )
    .all(values);

  const result = {};
  for (const row of rows) {
    result[row.status] = row.count;
  }
  return result;
}

module.exports = {
  getDistrictStats,
  getAllDistrictsStats,
  getUrgencyStats,
  getSourceStats,
  getStatusOverview,
};
