const express = require("express");
const cron = require("node-cron");
const fs = require("fs");
const path = require("path");

const { initDB } = require("./db");
const {
  checkAndEscalate,
  autoAssignPending,
} = require("./services/schedulerService");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

initDB();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  next();
});

app.get("/", (req, res) => {
  res.json({
    name: "涉诈预警处置系统",
    version: "1.0.0",
    status: "running",
    endpoints: {
      clues: "/api/clues",
      disposal: "/api/disposal",
      freezes: "/api/freezes",
      stats: "/api/stats",
      base: "/api/base",
      scheduler: "/api/scheduler",
    },
  });
});

app.use("/api/clues", require("./routes/clues"));
app.use("/api/disposal", require("./routes/disposal"));
app.use("/api/freezes", require("./routes/freezes"));
app.use("/api/stats", require("./routes/stats"));
app.use("/api/base", require("./routes/base"));
app.use("/api/scheduler", require("./routes/scheduler"));

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "服务器内部错误", message: err.message });
});

app.use((req, res) => {
  res.status(404).json({ error: "接口不存在", path: req.path });
});

cron.schedule("*/1 * * * *", () => {
  try {
    const results = checkAndEscalate();
    if (results.length > 0) {
      console.log(`[定时任务] 超时升级检查完成，升级 ${results.length} 条线索`);
    }
  } catch (e) {
    console.error("[定时任务] 超时升级检查失败:", e.message);
  }
});

cron.schedule("*/2 * * * *", () => {
  try {
    const results = autoAssignPending();
    if (results.length > 0) {
      console.log(`[定时任务] 自动派发完成，派发 ${results.length} 条线索`);
    }
  } catch (e) {
    console.error("[定时任务] 自动派发失败:", e.message);
  }
});

app.listen(PORT, () => {
  console.log(`\n=== 涉诈预警处置系统启动成功 ===`);
  console.log(`服务地址: http://localhost:${PORT}`);
  console.log(`定时任务: 超时升级检查(每分钟)、自动派发(每2分钟)`);
  console.log(`\nAPI 接口列表:`);
  console.log(`  GET  /                      - 系统信息`);
  console.log(`  线索管理:`);
  console.log(`    POST /api/clues           - 接入预警线索`);
  console.log(`    GET  /api/clues           - 线索列表`);
  console.log(`    GET  /api/clues/:id       - 线索详情`);
  console.log(`    POST /api/clues/:id/assign - 派发线索`);
  console.log(`    GET  /api/clues/:id/logs  - 状态流转日志`);
  console.log(`  劝阻处置:`);
  console.log(`    POST /api/disposal/:clueId/start   - 开始处置`);
  console.log(`    POST /api/disposal/:clueId/submit  - 提交处置结果`);
  console.log(`    GET  /api/disposal/:clueId/records - 处置记录`);
  console.log(`  资金止付:`);
  console.log(
    `    POST /api/freezes/clue/:clueId         - 发起止付（可含冻结明细）`,
  );
  console.log(`    GET  /api/freezes                       - 止付工单列表`);
  console.log(
    `    GET  /api/freezes/:id                   - 止付工单详情（含明细）`,
  );
  console.log(
    `    GET  /api/freezes/clue/:clueId           - 按线索查止付工单`,
  );
  console.log(`    POST /api/freezes/:id/complete          - 完成止付`);
  console.log(`    GET  /api/freezes/:orderId/tracking     - 止付全流程跟踪`);
  console.log(`    POST /api/freezes/:orderId/items        - 新增冻结明细`);
  console.log(`    GET  /api/freezes/:orderId/items        - 冻结明细列表`);
  console.log(`    GET  /api/freezes/items/:itemId         - 冻结明细详情`);
  console.log(`    POST /api/freezes/items/:itemId/confirm-frozen - 确认冻结`);
  console.log(`    POST /api/freezes/items/:itemId/close   - 结案`);
  console.log(`    POST /api/freezes/items/:itemId/returns - 登记返还`);
  console.log(`    GET  /api/freezes/items/:itemId/returns - 返还记录列表`);
  console.log(`    GET  /api/freezes/items/:itemId/logs    - 冻结明细状态日志`);
  console.log(`  统计报表:`);
  console.log(`    GET  /api/stats/districts               - 各辖区统计`);
  console.log(`    GET  /api/stats/district/:id             - 单辖区统计`);
  console.log(`    GET  /api/stats/overview                 - 状态概览`);
  console.log(
    `    GET  /api/stats/tracking/officer/:id     - 劝阻员全流程跟踪`,
  );
  console.log(`    GET  /api/stats/tracking/district/:id    - 辖区全流程跟踪`);
  console.log(
    `    GET  /api/stats/tracking/districts       - 所有辖区全流程跟踪`,
  );
  console.log(`  基础数据:`);
  console.log(`    GET  /api/base/districts           - 辖区列表`);
  console.log(`    GET  /api/base/officers            - 劝阻员列表`);
  console.log(`  调度任务:`);
  console.log(`    POST /api/scheduler/check-escalate - 手动触发升级检查`);
  console.log(`    POST /api/scheduler/auto-assign    - 手动触发自动派发`);
  console.log(`    GET  /api/scheduler/escalated      - 已升级线索列表`);
  console.log(`\n提示: 运行 'npm run init' 初始化示例数据\n`);
});

module.exports = app;
