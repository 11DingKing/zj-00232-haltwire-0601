const { v4: uuidv4 } = require("uuid");
const { db } = require("../db");
const {
  URGENCY_LEVELS,
  SOURCE_TYPES,
  STATUS_LABELS,
  transitionClue,
} = require("../utils/stateMachine");

const DEDUP_WINDOW_MINUTES = 120;

const ACTIVE_STATUSES = ["pending", "assigned", "processing", "escalated"];

function findDuplicateClue(data) {
  const conditions = [];
  const values = {};

  if (data.victim_phone) {
    conditions.push("victim_phone = @victim_phone");
    values.victim_phone = data.victim_phone;
  }
  if (data.victim_idcard) {
    conditions.push("victim_idcard = @victim_idcard");
    values.victim_idcard = data.victim_idcard;
  }

  if (conditions.length === 0) return null;

  const placeholders = conditions.join(" OR ");

  const now = new Date();
  const windowStart = new Date(now.getTime() - DEDUP_WINDOW_MINUTES * 60000);
  values.window_start = windowStart
    .toISOString()
    .replace("T", " ")
    .substring(0, 19);

  const statusPlaceholders = ACTIVE_STATUSES.map((_, i) => `@status${i}`).join(
    ", ",
  );
  ACTIVE_STATUSES.forEach((s, i) => {
    values[`status${i}`] = s;
  });

  const sql = `
    SELECT * FROM clues
    WHERE (${placeholders})
      AND created_at >= @window_start
      AND status IN (${statusPlaceholders})
      AND merged_into_id IS NULL
    ORDER BY created_at ASC
    LIMIT 1
  `;

  return db.prepare(sql).get(values) || null;
}

function mergeClue(primaryClue, duplicateData) {
  const duplicateId = uuidv4();
  const duplicateClueNo = generateClueNo();
  const now = new Date().toISOString().replace("T", " ").substring(0, 19);
  const urgencyLevel =
    duplicateData.urgency_level ||
    determineUrgency(duplicateData.source_type, duplicateData.content);
  const deadlineMinutes = URGENCY_LEVELS[urgencyLevel].deadlineMinutes;
  const deadline = new Date(new Date(now).getTime() + deadlineMinutes * 60000);
  const deadlineStr = deadline.toISOString().replace("T", " ").substring(0, 19);

  const mergeTx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO clues (
        id, clue_no, source_type, source_channel, urgency_level, title,
        victim_name, victim_phone, victim_idcard, victim_address,
        district_id, risk_amount, content, status, deadline_at,
        merged_into_id, created_at, updated_at
      ) VALUES (
        @id, @clue_no, @source_type, @source_channel, @urgency_level, @title,
        @victim_name, @victim_phone, @victim_idcard, @victim_address,
        @district_id, @risk_amount, @content, 'merged', @deadline_at,
        @merged_into_id, @created_at, @updated_at
      )
    `,
    ).run({
      id: duplicateId,
      clue_no: duplicateClueNo,
      source_type: duplicateData.source_type,
      source_channel: duplicateData.source_channel || null,
      urgency_level: urgencyLevel,
      title: duplicateData.title,
      victim_name: duplicateData.victim_name || null,
      victim_phone: duplicateData.victim_phone || null,
      victim_idcard: duplicateData.victim_idcard || null,
      victim_address: duplicateData.victim_address || null,
      district_id: duplicateData.district_id || null,
      risk_amount: duplicateData.risk_amount || 0,
      content: duplicateData.content || null,
      deadline_at: deadlineStr,
      merged_into_id: primaryClue.id,
      created_at: now,
      updated_at: now,
    });

    db.prepare(
      `
      INSERT INTO clue_merges (primary_clue_id, merged_clue_id, merged_at)
      VALUES (?, ?, ?)
    `,
    ).run(primaryClue.id, duplicateId, now);

    db.prepare(
      `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark)
                VALUES (?, NULL, 'merged', ?, ?)`,
    ).run(duplicateId, "system", `合并至主线索 ${primaryClue.clue_no}`);

    db.prepare(
      `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark)
                VALUES (?, ?, ?, ?, ?)`,
    ).run(
      primaryClue.id,
      primaryClue.status,
      primaryClue.status,
      "system",
      `接入重复线索并合并（来源: ${duplicateData.source_type}${duplicateData.source_channel ? "/" + duplicateData.source_channel : ""}，线索号: ${duplicateClueNo}）`,
    );

    if (urgencyLevel === "high" && primaryClue.urgency_level !== "high") {
      db.prepare(
        `UPDATE clues SET urgency_level = 'high', updated_at = ? WHERE id = ?`,
      ).run(now, primaryClue.id);
    }

    const newRisk = Math.max(
      primaryClue.risk_amount || 0,
      duplicateData.risk_amount || 0,
    );
    if (newRisk > (primaryClue.risk_amount || 0)) {
      db.prepare(
        `UPDATE clues SET risk_amount = ?, updated_at = ? WHERE id = ?`,
      ).run(newRisk, now, primaryClue.id);
    }
  });

  mergeTx();

  const result = getClueById(primaryClue.id);
  result.is_merged = true;
  result.merged_clue_no = duplicateClueNo;
  result.merged_count = (getMergedClues(primaryClue.id) || []).length;
  return result;
}

function getMergedClues(primaryClueId) {
  return db
    .prepare(
      `SELECT c.* FROM clues c
       JOIN clue_merges cm ON c.id = cm.merged_clue_id
       WHERE cm.primary_clue_id = ?
       ORDER BY cm.merged_at ASC`,
    )
    .all(primaryClueId);
}

function generateClueNo() {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  const rand = Math.floor(Math.random() * 900 + 100);
  return `YJ${y}${m}${d}${hh}${mm}${ss}${ms}${rand}`;
}

function determineUrgency(sourceType, content) {
  let level = "low";
  const text = (content || "").toLowerCase();

  if (sourceType === "transfer") {
    const amountMatch = text.match(/(\d+(?:\.\d+)?)\s*(万|元|块)/);
    if (amountMatch) {
      const num = parseFloat(amountMatch[1]);
      const unit = amountMatch[2];
      const amountYuan = unit === "万" ? num * 10000 : num;
      if (amountYuan >= 50000) return "high";
      if (amountYuan >= 10000) return "medium";
    }
    if (
      text.includes("高频") ||
      text.includes("多次") ||
      text.includes("频繁")
    ) {
      level = "medium";
    }
  }

  if (sourceType === "call") {
    if (
      text.includes("冒充") ||
      text.includes("公检法") ||
      text.includes("领导")
    ) {
      return "high";
    }
    if (text.includes("多次") || text.includes("时长")) {
      level = "medium";
    }
  }

  if (sourceType === "app") {
    if (
      text.includes("贷款") ||
      text.includes("刷单") ||
      text.includes("投资") ||
      text.includes("博彩")
    ) {
      return "high";
    }
    if (text.includes("陌生") || text.includes("非官方")) {
      level = "medium";
    }
  }

  return level;
}

function createClue(data) {
  const duplicate = findDuplicateClue(data);
  if (duplicate) {
    return mergeClue(duplicate, data);
  }

  const id = uuidv4();
  const clueNo = generateClueNo();
  const urgencyLevel =
    data.urgency_level || determineUrgency(data.source_type, data.content);
  const deadlineMinutes = URGENCY_LEVELS[urgencyLevel].deadlineMinutes;

  const now = new Date();
  const deadline = new Date(now.getTime() + deadlineMinutes * 60000);
  const deadlineStr = deadline.toISOString().replace("T", " ").substring(0, 19);
  const nowStr = now.toISOString().replace("T", " ").substring(0, 19);

  const stmt = db.prepare(`
    INSERT INTO clues (
      id, clue_no, source_type, source_channel, urgency_level, title,
      victim_name, victim_phone, victim_idcard, victim_address,
      district_id, risk_amount, content, status, deadline_at, created_at, updated_at
    ) VALUES (
      @id, @clue_no, @source_type, @source_channel, @urgency_level, @title,
      @victim_name, @victim_phone, @victim_idcard, @victim_address,
      @district_id, @risk_amount, @content, 'pending', @deadline_at, @created_at, @updated_at
    )
  `);

  stmt.run({
    id,
    clue_no: clueNo,
    source_type: data.source_type,
    source_channel: data.source_channel || null,
    urgency_level: urgencyLevel,
    title: data.title,
    victim_name: data.victim_name || null,
    victim_phone: data.victim_phone || null,
    victim_idcard: data.victim_idcard || null,
    victim_address: data.victim_address || null,
    district_id: data.district_id || null,
    risk_amount: data.risk_amount || 0,
    content: data.content || null,
    deadline_at: deadlineStr,
    created_at: nowStr,
    updated_at: nowStr,
  });

  db.prepare(
    `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark)
              VALUES (?, NULL, 'pending', ?, ?)`,
  ).run(id, "system", "线索创建");

  return getClueById(id);
}

function getClueById(id) {
  return db.prepare("SELECT * FROM clues WHERE id = ?").get(id);
}

function getClueList(params = {}) {
  const where = ["status != 'merged'"];
  const values = {};

  if (params.status) {
    where.push("status = @status");
    values.status = params.status;
  }
  if (params.urgency_level) {
    where.push("urgency_level = @urgency_level");
    values.urgency_level = params.urgency_level;
  }
  if (params.source_type) {
    where.push("source_type = @source_type");
    values.source_type = params.source_type;
  }
  if (params.district_id) {
    where.push("district_id = @district_id");
    values.district_id = params.district_id;
  }

  const whereSql = "WHERE " + where.join(" AND ");
  const orderBy = params.order_by || "created_at DESC";
  const limit = params.limit ? "LIMIT @limit" : "";
  if (params.limit) values.limit = params.limit;

  const sql = `SELECT * FROM clues ${whereSql} ORDER BY ${orderBy} ${limit}`;
  return db.prepare(sql).all(values);
}

function assignClue(clueId, officerId, operator) {
  const officer = db
    .prepare("SELECT * FROM officers WHERE id = ?")
    .get(officerId);
  if (!officer) throw new Error("劝阻员不存在");

  const clue = getClueById(clueId);
  if (!clue) throw new Error("线索不存在");

  if (clue.status === "merged") {
    throw new Error("该线索已合并至其他线索，不可派发");
  }

  if (clue.status !== "pending") {
    throw new Error(`当前状态为${STATUS_LABELS[clue.status]}，不可派发`);
  }

  if (officer.district_id !== clue.district_id) {
    throw new Error("劝阻员不在该线索所属辖区，不可跨辖区派单");
  }

  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const assignTx = db.transaction(() => {
    db.prepare(
      `UPDATE clues SET assigned_officer_id = ?, assigned_at = ?, updated_at = ?
                WHERE id = ?`,
    ).run(officerId, now, now, clueId);

    return transitionClue(
      clueId,
      "assigned",
      operator,
      `派发给劝阻员 ${officer.name}`,
    );
  });

  return assignTx();
}

function getClueStatusLogs(clueId) {
  return db
    .prepare(
      "SELECT * FROM clue_status_logs WHERE clue_id = ? ORDER BY created_at ASC",
    )
    .all(clueId);
}

module.exports = {
  createClue,
  getClueById,
  getClueList,
  assignClue,
  getClueStatusLogs,
  determineUrgency,
  generateClueNo,
  findDuplicateClue,
  getMergedClues,
};
