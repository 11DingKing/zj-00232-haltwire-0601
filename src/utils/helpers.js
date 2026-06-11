const { db } = require("../db");

function formatNow() {
  return new Date().toISOString().replace("T", " ").substring(0, 19);
}

function formatDate(date) {
  return date.toISOString().replace("T", " ").substring(0, 19);
}

function calculateDeadline(urgencyLevel, fromTime) {
  const { URGENCY_LEVELS } = require("./stateMachine");
  const from = fromTime ? new Date(fromTime) : new Date();
  const deadlineMinutes = URGENCY_LEVELS[urgencyLevel].deadlineMinutes;
  const deadline = new Date(from.getTime() + deadlineMinutes * 60000);
  return formatDate(deadline);
}

function checkOfficerPermission(clue, officerId) {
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
}

function checkDistrictMatch(officer, clue) {
  if (officer.district_id !== clue.district_id) {
    throw new Error("劝阻员不在该线索所属辖区，不可跨辖区派单");
  }
}

module.exports = {
  formatNow,
  formatDate,
  calculateDeadline,
  checkOfficerPermission,
  checkDistrictMatch,
};
