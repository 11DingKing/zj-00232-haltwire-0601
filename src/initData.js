const { v4: uuidv4 } = require("uuid");
const { db, initDB } = require("./db");
const fs = require("fs");
const path = require("path");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

initDB();

const districts = [
  { id: "d001", name: "东城区" },
  { id: "d002", name: "西城区" },
  { id: "d003", name: "朝阳区" },
  { id: "d004", name: "海淀区" },
  { id: "d005", name: "丰台区" },
];

const officers = [
  { id: "o001", name: "张伟", phone: "13800000001", district_id: "d001" },
  { id: "o002", name: "李娜", phone: "13800000002", district_id: "d001" },
  { id: "o003", name: "王芳", phone: "13800000003", district_id: "d002" },
  { id: "o004", name: "刘强", phone: "13800000004", district_id: "d002" },
  { id: "o005", name: "陈静", phone: "13800000005", district_id: "d003" },
  { id: "o006", name: "赵磊", phone: "13800000006", district_id: "d003" },
  { id: "o007", name: "孙丽", phone: "13800000007", district_id: "d004" },
  { id: "o008", name: "周明", phone: "13800000008", district_id: "d004" },
  { id: "o009", name: "吴华", phone: "13800000009", district_id: "d005" },
  { id: "o010", name: "郑涛", phone: "13800000010", district_id: "d005" },
];

const sampleClues = [
  {
    source_type: "transfer",
    source_channel: "银行预警系统",
    urgency_level: "high",
    title: "高频大额转账预警-8.5万元",
    victim_name: "张三",
    victim_phone: "13912345678",
    victim_idcard: "110101199001011234",
    victim_address: "东城区和平里街道XX小区3号楼",
    district_id: "d001",
    risk_amount: 85000,
    content:
      "受害人1小时内向陌生账户转账3笔，累计8.5万元，对方账户为涉诈黑名单账户。转账频率异常高，疑似正在被电信诈骗。",
  },
  {
    source_type: "call",
    source_channel: "通信管理局",
    urgency_level: "high",
    title: "冒充公检法人员长时间通话",
    victim_name: "李四",
    victim_phone: "13923456789",
    victim_idcard: "110102198505052345",
    victim_address: "西城区金融街XX大厦15层",
    district_id: "d002",
    risk_amount: 200000,
    content:
      "受害人与涉诈号码通话已持续45分钟，对方冒充北京市公安局民警，以涉嫌洗钱为由要求配合调查。通话时长异常，高危预警。",
  },
  {
    source_type: "app",
    source_channel: "应用商店监测",
    urgency_level: "high",
    title: "可疑贷款APP安装-虚假贷款平台",
    victim_name: "王五",
    victim_phone: "13934567890",
    victim_idcard: "110105199208083456",
    victim_address: "朝阳区望京SOHO T1",
    district_id: "d003",
    risk_amount: 50000,
    content:
      '受害人安装了名为"速贷宝"的非官方贷款APP，该APP已被标记为虚假贷款诈骗应用。APP要求缴纳保证金、解冻费，典型贷款诈骗特征。',
  },
  {
    source_type: "transfer",
    source_channel: "第三方支付",
    urgency_level: "medium",
    title: "多次小额转账至可疑账户",
    victim_name: "赵六",
    victim_phone: "13945678901",
    victim_idcard: "110108198812124567",
    victim_address: "海淀区中关村软件园XX号楼",
    district_id: "d004",
    risk_amount: 12000,
    content:
      "受害人24小时内向同一陌生账户转账5笔，每笔2000-3000元不等，累计1.2万元。对方账户涉刷单诈骗。",
  },
  {
    source_type: "call",
    source_channel: "运营商反诈平台",
    urgency_level: "medium",
    title: "涉诈号码多次来电",
    victim_name: "钱七",
    victim_phone: "13956789012",
    victim_idcard: "110106199503035678",
    victim_address: "丰台区方庄XX小区5号楼",
    district_id: "d005",
    risk_amount: 5000,
    content:
      "涉诈号码3天内给受害人拨打8次电话，每次通话时长3-8分钟。疑似诱导投资或刷单类诈骗初期接触。",
  },
  {
    source_type: "app",
    source_channel: "安全厂商推送",
    urgency_level: "medium",
    title: "可疑投资APP安装-虚假理财平台",
    victim_name: "孙八",
    victim_phone: "13967890123",
    victim_idcard: "110101198006066789",
    victim_address: "东城区东直门XX公寓",
    district_id: "d001",
    risk_amount: 30000,
    content:
      '受害人安装了名为"财富通"的投资APP，宣称高收益低风险，为典型虚假投资理财诈骗平台。',
  },
  {
    source_type: "transfer",
    source_channel: "银行预警系统",
    urgency_level: "low",
    title: "陌生账户单次转账",
    victim_name: "周九",
    victim_phone: "13978901234",
    victim_idcard: "110102199309097890",
    victim_address: "西城区西单XX胡同12号",
    district_id: "d002",
    risk_amount: 2000,
    content:
      "受害人向陌生账户转账2000元，单次交易，对方账户风险等级一般。需进一步核实。",
  },
  {
    source_type: "call",
    source_channel: "反诈中心",
    urgency_level: "low",
    title: "疑似推销诈骗来电",
    victim_name: "吴十",
    victim_phone: "13989012345",
    victim_idcard: "110105198702028901",
    victim_address: "朝阳区国贸中心XX座",
    district_id: "d003",
    risk_amount: 1000,
    content:
      "受害人接听推销类诈骗电话1次，时长约2分钟，对方推销假冒保健品。低风险预警。",
  },
  {
    source_type: "app",
    source_channel: "应用商店监测",
    urgency_level: "low",
    title: "非官方渠道下载社交APP",
    victim_name: "郑十一",
    victim_phone: "13990123456",
    victim_idcard: "110108199611119012",
    victim_address: "海淀区五道口XX大厦",
    district_id: "d004",
    risk_amount: 0,
    content:
      "受害人从非官方渠道下载了一款社交类APP，该应用存在隐私泄露风险。暂未发现资金交易。",
  },
  {
    source_type: "transfer",
    source_channel: "反诈中心线索",
    urgency_level: "high",
    title: "冒充领导要求转账-高危",
    victim_name: "冯十二",
    victim_phone: "13901234567",
    victim_idcard: "110106198204040123",
    victim_address: "丰台区丽泽商务区XX号楼",
    district_id: "d005",
    risk_amount: 300000,
    content:
      "受害人接到冒充公司领导的电话，要求紧急转账30万元到指定账户。对方准确报出公司信息和领导姓名，冒充熟人诈骗典型特征。",
  },
  {
    source_type: "call",
    source_channel: "通信管理局",
    urgency_level: "low",
    title: "陌生来电短时长",
    victim_name: "陈十三",
    victim_phone: "13611112222",
    victim_idcard: "110101199907071234",
    victim_address: "东城区建国门XX小区",
    district_id: "d001",
    risk_amount: 0,
    content: "陌生号码来电1次，时长28秒即挂断。疑似诈骗试探电话，低风险。",
  },
  {
    source_type: "app",
    source_channel: "安全厂商推送",
    urgency_level: "medium",
    title: "博彩类APP安装",
    victim_name: "褚十四",
    victim_phone: "13622223333",
    victim_idcard: "110102199110102345",
    victim_address: "西城区德胜门XX胡同",
    district_id: "d002",
    risk_amount: 15000,
    content:
      '受害人安装了网络博彩类APP"幸运彩"，已充值1.5万元。该平台为非法博彩诈骗平台。',
  },
];

function initData() {
  console.log("=== 开始初始化数据 ===\n");

  const districtCount = db
    .prepare("SELECT COUNT(*) as c FROM districts")
    .get().c;
  if (districtCount === 0) {
    const insertDistrict = db.prepare(
      "INSERT INTO districts (id, name) VALUES (?, ?)",
    );
    for (const d of districts) {
      insertDistrict.run(d.id, d.name);
    }
    console.log(`✓ 已插入 ${districts.length} 个辖区`);
  } else {
    console.log(`- 辖区数据已存在 (${districtCount}条)，跳过`);
  }

  const officerCount = db.prepare("SELECT COUNT(*) as c FROM officers").get().c;
  if (officerCount === 0) {
    const insertOfficer = db.prepare(
      "INSERT INTO officers (id, name, phone, district_id) VALUES (?, ?, ?, ?)",
    );
    for (const o of officers) {
      insertOfficer.run(o.id, o.name, o.phone, o.district_id);
    }
    console.log(`✓ 已插入 ${officers.length} 名劝阻员`);
  } else {
    console.log(`- 劝阻员数据已存在 (${officerCount}条)，跳过`);
  }

  const clueCount = db.prepare("SELECT COUNT(*) as c FROM clues").get().c;
  if (clueCount === 0) {
    const insertClue = db.prepare(`
      INSERT INTO clues (
        id, clue_no, source_type, source_channel, urgency_level, title,
        victim_name, victim_phone, victim_idcard, victim_address,
        district_id, risk_amount, content, status, deadline_at, created_at, updated_at
      ) VALUES (
        @id, @clue_no, @source_type, @source_channel, @urgency_level, @title,
        @victim_name, @victim_phone, @victim_idcard, @victim_address,
        @district_id, @risk_amount, @content, @status, @deadline_at, @created_at, @updated_at
      )
    `);

    const insertLog = db.prepare(
      `INSERT INTO clue_status_logs (clue_id, from_status, to_status, operator, remark) VALUES (?, NULL, 'pending', ?, ?)`,
    );

    const now = new Date();
    for (let i = 0; i < sampleClues.length; i++) {
      const clue = sampleClues[i];
      const id = uuidv4();
      const date = new Date(
        now.getTime() - (i * 30 + Math.floor(Math.random() * 20)) * 60000,
      );
      const deadlineMinutes =
        clue.urgency_level === "high"
          ? 30
          : clue.urgency_level === "medium"
            ? 120
            : 360;
      const deadline = new Date(date.getTime() + deadlineMinutes * 60000);

      const dateStr = date.toISOString().replace("T", " ").substring(0, 19);
      const deadlineStr = deadline
        .toISOString()
        .replace("T", " ")
        .substring(0, 19);

      const clueNo = `YJ${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}${String(10000 + i).padStart(5, "0")}`;

      insertClue.run({
        id,
        clue_no: clueNo,
        source_type: clue.source_type,
        source_channel: clue.source_channel,
        urgency_level: clue.urgency_level,
        title: clue.title,
        victim_name: clue.victim_name,
        victim_phone: clue.victim_phone,
        victim_idcard: clue.victim_idcard,
        victim_address: clue.victim_address,
        district_id: clue.district_id,
        risk_amount: clue.risk_amount,
        content: clue.content,
        status: "pending",
        deadline_at: deadlineStr,
        created_at: dateStr,
        updated_at: dateStr,
      });

      insertLog.run(id, "system", "线索创建");
    }
    console.log(`✓ 已插入 ${sampleClues.length} 条预警线索`);
  } else {
    console.log(`- 线索数据已存在 (${clueCount}条)，跳过`);
  }

  console.log("\n=== 数据初始化完成 ===\n");

  const stats = {
    districts: db.prepare("SELECT COUNT(*) as c FROM districts").get().c,
    officers: db.prepare("SELECT COUNT(*) as c FROM officers").get().c,
    clues: db.prepare("SELECT COUNT(*) as c FROM clues").get().c,
    pending: db
      .prepare("SELECT COUNT(*) as c FROM clues WHERE status = 'pending'")
      .get().c,
    high: db
      .prepare("SELECT COUNT(*) as c FROM clues WHERE urgency_level = 'high'")
      .get().c,
    medium: db
      .prepare("SELECT COUNT(*) as c FROM clues WHERE urgency_level = 'medium'")
      .get().c,
    low: db
      .prepare("SELECT COUNT(*) as c FROM clues WHERE urgency_level = 'low'")
      .get().c,
  };

  console.log("当前数据统计:");
  console.log(`  辖区: ${stats.districts} 个`);
  console.log(`  劝阻员: ${stats.officers} 名`);
  console.log(`  预警线索: ${stats.clues} 条`);
  console.log(`    待派发: ${stats.pending} 条`);
  console.log(`    高危: ${stats.high} 条`);
  console.log(`    中危: ${stats.medium} 条`);
  console.log(`    低危: ${stats.low} 条`);
}

initData();

module.exports = { initData };
