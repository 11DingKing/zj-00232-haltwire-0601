const { db } = require("../db");
const { STATUS_LABELS } = require("../utils/stateMachine");

function getDistrictStats(districtId, startDate, endDate) {
  const where = ["c.status != 'merged'"];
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

  const whereSql = "WHERE " + where.join(" AND ");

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
      COUNT(DISTINCT fo.id) as freeze_count,
      COALESCE(SUM(fi.freeze_amount), 0) as total_freeze_amount,
      COALESCE(SUM(fi.returned_amount), 0) as total_returned_amount
    FROM freeze_orders fo
    JOIN clues c ON fo.clue_id = c.id
    LEFT JOIN freeze_items fi ON fi.freeze_order_id = fo.id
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
    total_returned_amount: freezeStats.total_returned_amount,
    unrecovered_amount:
      freezeStats.total_freeze_amount - freezeStats.total_returned_amount,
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
  const where = ["status != 'merged'"];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const whereSql = "WHERE " + where.join(" AND ");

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
  const where = ["status != 'merged'"];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const whereSql = "WHERE " + where.join(" AND ");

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
  const where = ["status != 'merged'"];
  const values = {};
  if (districtId) {
    where.push("district_id = @district_id");
    values.district_id = districtId;
  }
  const whereSql = "WHERE " + where.join(" AND ");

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

function getOfficerFullTracking(officerId, startDate, endDate) {
  const officer = db
    .prepare("SELECT * FROM officers WHERE id = ?")
    .get(officerId);
  if (!officer) return null;

  const where = ["c.assigned_officer_id = ?", "c.status != 'merged'"];
  const values = [officerId];
  if (startDate) {
    where.push("c.created_at >= ?");
    values.push(startDate);
  }
  if (endDate) {
    where.push("c.created_at <= ?");
    values.push(endDate);
  }
  const whereSql = "WHERE " + where.join(" AND ");

  const clueStats = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_clues,
      SUM(CASE WHEN c.status IN ('met_success','phone_success','not_found','defrauded','freezing','frozen') THEN 1 ELSE 0 END) as disposed_clues,
      SUM(CASE WHEN c.status IN ('met_success','phone_success','not_found','defrauded','freezing','frozen') AND c.is_timely = 1 THEN 1 ELSE 0 END) as timely_clues,
      SUM(CASE WHEN c.status IN ('met_success','phone_success') THEN 1 ELSE 0 END) as success_clues,
      SUM(CASE WHEN c.status IN ('defrauded','freezing','frozen') THEN 1 ELSE 0 END) as defrauded_clues
    FROM clues c
    ${whereSql}
  `,
    )
    .get(...values);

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
    ${whereSql}
  `,
    )
    .get(...values);

  const clues = db
    .prepare(
      `
    SELECT c.id, c.clue_no, c.title, c.status, c.victim_name, c.risk_amount,
           c.created_at, c.disposed_at,
           (SELECT COUNT(*) FROM freeze_orders fo WHERE fo.clue_id = c.id) as has_freeze
    FROM clues c
    ${whereSql}
    ORDER BY c.created_at DESC
  `,
    )
    .all(...values);

  for (const clue of clues) {
    if (clue.has_freeze) {
      const freezeOrder = db
        .prepare(
          `
        SELECT fo.id, fo.freeze_no, fo.status as freeze_status
        FROM freeze_orders fo WHERE fo.clue_id = ?
      `,
        )
        .get(clue.id);

      if (freezeOrder) {
        const items = db
          .prepare(
            `
          SELECT fi.id, fi.account_no, fi.account_name, fi.freeze_amount,
                 fi.returned_amount, fi.status, fi.created_at, fi.freeze_at, fi.close_at
          FROM freeze_items fi WHERE fi.freeze_order_id = ?
          ORDER BY fi.created_at ASC
        `,
          )
          .all(freezeOrder.id);

        const returns = db
          .prepare(
            `
          SELECT fr.* FROM freeze_returns fr
          JOIN freeze_items fi ON fr.freeze_item_id = fi.id
          JOIN freeze_orders fo ON fi.freeze_order_id = fo.id
          WHERE fo.id = ?
          ORDER BY fr.created_at ASC
        `,
          )
          .all(freezeOrder.id);

        clue.freeze_detail = {
          ...freezeOrder,
          items,
          returns,
        };
      }
    }
    delete clue.has_freeze;
  }

  return {
    officer: {
      id: officer.id,
      name: officer.name,
      district_id: officer.district_id,
    },
    stats: {
      total_clues: clueStats.total_clues || 0,
      disposed_clues: clueStats.disposed_clues || 0,
      timely_clues: clueStats.timely_clues || 0,
      success_clues: clueStats.success_clues || 0,
      defrauded_clues: clueStats.defrauded_clues || 0,
      freeze_count: freezeStats.freeze_count || 0,
      total_freeze_amount: freezeStats.total_freeze_amount || 0,
      total_returned_amount: freezeStats.total_returned_amount || 0,
      unrecovered_amount:
        (freezeStats.total_freeze_amount || 0) -
        (freezeStats.total_returned_amount || 0),
    },
    clues,
  };
}

function getDistrictFullTracking(districtId, startDate, endDate) {
  const district = db
    .prepare("SELECT * FROM districts WHERE id = ?")
    .get(districtId);
  if (!district) return null;

  const where = ["c.district_id = ?", "c.status != 'merged'"];
  const values = [districtId];
  if (startDate) {
    where.push("c.created_at >= ?");
    values.push(startDate);
  }
  if (endDate) {
    where.push("c.created_at <= ?");
    values.push(endDate);
  }
  const whereSql = "WHERE " + where.join(" AND ");

  const clueStats = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_clues,
      SUM(CASE WHEN c.status IN ('met_success','phone_success','not_found','defrauded','freezing','frozen') THEN 1 ELSE 0 END) as disposed_clues,
      SUM(CASE WHEN c.status IN ('met_success','phone_success','not_found','defrauded','freezing','frozen') AND c.is_timely = 1 THEN 1 ELSE 0 END) as timely_clues,
      SUM(CASE WHEN c.status IN ('met_success','phone_success') THEN 1 ELSE 0 END) as success_clues,
      SUM(CASE WHEN c.status IN ('defrauded','freezing','frozen') THEN 1 ELSE 0 END) as defrauded_clues
    FROM clues c
    ${whereSql}
  `,
    )
    .get(...values);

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
    ${whereSql}
  `,
    )
    .get(...values);

  const officers = db
    .prepare("SELECT * FROM officers WHERE district_id = ?")
    .all(districtId);
  const officerStats = [];

  for (const officer of officers) {
    const tracking = getOfficerFullTracking(officer.id, startDate, endDate);
    if (tracking && tracking.stats.total_clues > 0) {
      officerStats.push(tracking);
    }
  }

  const clues = db
    .prepare(
      `
    SELECT c.id, c.clue_no, c.title, c.status, c.victim_name, c.risk_amount,
           c.created_at, c.disposed_at, c.assigned_officer_id,
           o.name as officer_name,
           (SELECT COUNT(*) FROM freeze_orders fo WHERE fo.clue_id = c.id) as has_freeze
    FROM clues c
    LEFT JOIN officers o ON c.assigned_officer_id = o.id
    ${whereSql}
    ORDER BY c.created_at DESC
  `,
    )
    .all(...values);

  for (const clue of clues) {
    if (clue.has_freeze) {
      const freezeOrder = db
        .prepare(
          `
        SELECT fo.id, fo.freeze_no, fo.status as freeze_status
        FROM freeze_orders fo WHERE fo.clue_id = ?
      `,
        )
        .get(clue.id);

      if (freezeOrder) {
        const items = db
          .prepare(
            `
          SELECT fi.id, fi.account_no, fi.account_name, fi.freeze_amount,
                 fi.returned_amount, fi.status, fi.created_at, fi.freeze_at, fi.close_at
          FROM freeze_items fi WHERE fi.freeze_order_id = ?
          ORDER BY fi.created_at ASC
        `,
          )
          .all(freezeOrder.id);

        const returns = db
          .prepare(
            `
          SELECT fr.* FROM freeze_returns fr
          JOIN freeze_items fi ON fr.freeze_item_id = fi.id
          JOIN freeze_orders fo ON fi.freeze_order_id = fo.id
          WHERE fo.id = ?
          ORDER BY fr.created_at ASC
        `,
          )
          .all(freezeOrder.id);

        clue.freeze_detail = {
          ...freezeOrder,
          items,
          returns,
        };
      }
    }
    delete clue.has_freeze;
  }

  return {
    district: {
      id: district.id,
      name: district.name,
    },
    stats: {
      total_clues: clueStats.total_clues || 0,
      disposed_clues: clueStats.disposed_clues || 0,
      timely_clues: clueStats.timely_clues || 0,
      success_clues: clueStats.success_clues || 0,
      defrauded_clues: clueStats.defrauded_clues || 0,
      freeze_count: freezeStats.freeze_count || 0,
      total_freeze_amount: freezeStats.total_freeze_amount || 0,
      total_returned_amount: freezeStats.total_returned_amount || 0,
      unrecovered_amount:
        (freezeStats.total_freeze_amount || 0) -
        (freezeStats.total_returned_amount || 0),
    },
    officers: officerStats,
    clues,
  };
}

function getAllDistrictsFullTracking(startDate, endDate) {
  const districts = db.prepare("SELECT * FROM districts ORDER BY name").all();
  const results = [];

  for (const district of districts) {
    const tracking = getDistrictFullTracking(district.id, startDate, endDate);
    if (tracking) results.push(tracking);
  }

  return results;
}

module.exports = {
  getDistrictStats,
  getAllDistrictsStats,
  getUrgencyStats,
  getSourceStats,
  getStatusOverview,
  getOfficerFullTracking,
  getDistrictFullTracking,
  getAllDistrictsFullTracking,
};
