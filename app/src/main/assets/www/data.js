// =========================================================
// Static Plan Data: Advanced 5-Day Strength + Air Fryer Recipes
// =========================================================

const DOW_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const EXERCISE_VIDEO_KEYWORDS = {
  floor_press: '哑铃地板卧推 标准动作 护肩教学',
  one_arm_row: '单臂哑铃划船 扶椅 支撑 标准教学',
  shoulder_press: '坐姿哑铃推举 靠背 护腰 标准教学',
  bicep_curl: '坐姿哑铃弯举 标准动作 教学',
  chair_squat_v2: '箱式深蹲 椅子深蹲 护膝 标准动作 教学',
  glute_bridge_v2: '徒手臀桥 标准动作 不顶腰 教学',
  standing_calf_v2: '扶椅站姿提踵 哑铃提踵 标准动作 教学',
  bird_dog_v2: '鸟狗式 核心稳定 护腰 标准动作 教学',
  incline_pushup: '上斜俯卧撑 标准动作 教学',
  lat_raise: '坐姿哑铃侧平举 标准动作 不耸肩 教学',
  rev_fly_seated: '坐姿俯身哑铃反向飞鸟 肩后束 教学',
  floor_triceps_v2: '仰卧哑铃臂屈伸 标准动作 教学',
  side_lying_leg_v2: '侧卧抬腿 臀中肌 标准动作 教学',
  dead_bug_v2: '死虫式 简化版 交替脚跟点地 护腰 教学',
  wall_sit_plank: '靠墙静蹲 平板支撑 标准动作 护膝护腰 教学'
};

function biliSearchUrl(kw) {
  return 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(kw);
}

const WEEKLY_WORKOUTS = {
  1: {
    title: '周一 · 上肢推（胸、肩、三头）',
    short: '上肢推',
    morningMin: 30,
    morningTask: '室内小空间无跳跃走步操',
    morningVideo: '无跳跃 室内走步操 小空间 30分钟 跟练',
    morningTip: '站在 1 平米瑜伽垫上原地抬腿摆臂，先慢走 5 分钟暖身，以能说短句、唱不了歌为度；天晴可换下楼快走。',
    afternoonMin: 15,
    afternoonTask: '站姿无跳跃拳击燃脂操（收尾）',
    afternoonVideo: '无跳跃 拳击燃脂操 15分钟 站姿 跟练',
    exercises: [
      { id: 'floor_press', name: '哑铃地板卧推', sets: '4组 × 10–12次', totalSets: 4, restSec: 60, defaultW: 6, tip: '仰卧屈膝，手肘微内收 45° 护肩，大臂轻触地后稳推，保留 1–2 次余力。' },
      { id: 'incline_pushup', name: '上斜俯卧撑（扶稳桌/床沿）', sets: '3组 × 10–15次', totalSets: 3, restSec: 60, defaultW: 0, tip: '身体成一条直线收紧腹部，别塌腰；若腰不适改做墙壁俯卧撑。' },
      { id: 'shoulder_press', name: '坐姿靠背哑铃推举', sets: '4组 × 10–12次', totalSets: 4, restSec: 60, defaultW: 4, tip: '椅子靠墙、后背紧贴椅背支撑，绝不后仰顶腰。' },
      { id: 'floor_triceps_v2', name: '仰卧哑铃臂屈伸', sets: '3组 × 12–15次', totalSets: 3, restSec: 45, defaultW: 3, tip: '仰卧屈膝，大臂垂直地面保持不动，小臂慢下慢起，瘦大臂后侧。' }
    ]
  },
  2: {
    title: '周二 · 下肢与核心 A（护腰护膝）',
    short: '下肢A',
    morningMin: 20,
    morningTask: '站姿无跳跃拳击燃脂操',
    morningVideo: '无跳跃 拳击燃脂操 20分钟 站姿 跟练',
    morningTip: '下午练下肢，早上用挥拳为主的拳击操热身刷脂，不提前累腿，只占 1 平米。',
    afternoonMin: 15,
    afternoonTask: '室内慢速原地踏步排酸＋拉伸',
    afternoonVideo: '大基数 练后 腿部拉伸 15分钟 跟练',
    exercises: [
      { id: 'chair_squat_v2', name: '高脚杯箱式深蹲（椅子辅助）', sets: '4组 × 12–15次', totalSets: 4, restSec: 60, defaultW: 6, tip: '胸前抱 1 只哑铃，屁股向后坐轻点椅子立刻站起，膝盖与脚尖同向，零膝盖压力。' },
      { id: 'glute_bridge_v2', name: '徒手臀桥（顶峰停 2 秒）', sets: '4组 × 15次', totalSets: 4, restSec: 45, defaultW: 0, tip: '仰卧屈膝，脚跟发力夹臀顶起，最高点停 2 秒，绝不靠反弓腰代偿。' },
      { id: 'standing_calf_v2', name: '扶椅站姿提踵（单手拎哑铃）', sets: '3组 × 20次', totalSets: 3, restSec: 45, defaultW: 4, tip: '一手扶椅背稳住身体，另一手拎哑铃慢慢踮脚停 1 秒慢落，左右手轮换。' },
      { id: 'bird_dog_v2', name: '鸟狗式（护腰核心稳定）', sets: '3组 × 每侧8–10次', totalSets: 3, restSec: 45, defaultW: 0, tip: '四点跪撑，对侧手脚缓慢伸平停 2 秒，全程腰背平直不塌腰不晃动。' }
    ]
  },
  3: {
    title: '周三 · 适度休息日（关节回血）',
    short: '轻休',
    morningMin: 0,
    morningTask: '休息',
    morningVideo: '',
    morningTip: '',
    afternoonMin: 20,
    afternoonTask: '可选：轻松室内走步或全身拉伸放松',
    afternoonVideo: '全身拉伸 放松 20分钟 久坐 缓解腰痛',
    exercises: []
  },
  4: {
    title: '周四 · 上肢拉（背、肩、二头）',
    short: '上肢拉',
    morningMin: 30,
    morningTask: '室内小空间无跳跃走步操',
    morningVideo: '无跳跃 室内走步操 小空间 30分钟 跟练',
    morningTip: '原地高抬膝踏步＋自然摆臂，避免快速甩腰；不落雪可换下楼快走 35 分钟。',
    afternoonMin: 15,
    afternoonTask: '站姿无跳跃拳击燃脂操（收尾）',
    afternoonVideo: '无跳跃 拳击燃脂操 15分钟 站姿 跟练',
    exercises: [
      { id: 'one_arm_row', name: '单臂支撑哑铃划船', sets: '4组 × 每侧10–12次', totalSets: 4, restSec: 60, defaultW: 6, tip: '一手撑稳固床沿或椅面支撑体重，腰背中立，用手肘往腰际拉，专治久坐驼背。' },
      { id: 'lat_raise', name: '坐姿哑铃侧平举', sets: '4组 × 12–15次', totalSets: 4, restSec: 45, defaultW: 3, tip: '背靠椅背支撑，手肘微屈抬至与肩平齐，沉肩不耸肩，显肩宽腰细。' },
      { id: 'rev_fly_seated', name: '坐姿俯身哑铃反向飞鸟', sets: '3组 × 12–15次', totalSets: 3, restSec: 45, defaultW: 2.5, tip: '坐在椅子前缘微俯身、胸贴近大腿护腰，轻重量向两侧打开练肩后束改善圆肩。' },
      { id: 'bicep_curl', name: '坐姿靠背哑铃弯举', sets: '3组 × 12–15次', totalSets: 3, restSec: 45, defaultW: 4, tip: '背贴椅背，大臂贴紧身体两侧，慢下放 3 秒绝不晃腰借力。' }
    ]
  },
  5: {
    title: '周五 · 下肢与核心 B（巩固）',
    short: '下肢B',
    morningMin: 20,
    morningTask: '站姿无跳跃拳击燃脂操',
    morningVideo: '无跳跃 拳击燃脂操 20分钟 站姿 跟练',
    morningTip: '上肢出拳刷脂热身，留足下肢体力给下午力量。',
    afternoonMin: 15,
    afternoonTask: '室内慢速原地踏步排酸＋拉伸',
    afternoonVideo: '大基数 练后 腿部拉伸 15分钟 跟练',
    exercises: [
      { id: 'chair_squat_v2', name: '高脚杯箱式深蹲（椅子辅助）', sets: '4组 × 12–15次', totalSets: 4, restSec: 60, defaultW: 6, tip: '与周二隔满 72 小时恢复，保持动作标准稳定，无痛后逐步小幅加重。' },
      { id: 'glute_bridge_v2', name: '徒手臀桥（慢控夹臀）', sets: '4组 × 15次', totalSets: 4, restSec: 45, defaultW: 0, tip: '臀部主导发力，腰背保持自然中立，绝不顶腰。' },
      { id: 'side_lying_leg_v2', name: '侧卧抬腿（强化臀中肌护膝）', sets: '3组 × 每侧15次', totalSets: 3, restSec: 45, defaultW: 0, tip: '侧卧垫上，下侧腿微屈稳定，上侧腿伸直慢抬慢落，不翻骨盆。' },
      { id: 'dead_bug_v2', name: '简化死虫式（交替脚跟点地护腰）', sets: '3组 × 每侧8–10次', totalSets: 3, restSec: 45, defaultW: 0, tip: '仰卧屈膝 90°，腰部轻贴垫面不悬空，缓慢交替脚跟轻点地面，腰痛即停。' }
    ]
  },
  6: {
    title: '周六 · 上肢综合与核心强化',
    short: '上肢综合',
    morningMin: 30,
    morningTask: '室内小空间无跳跃走步操',
    morningVideo: '无跳跃 室内走步操 小空间 30分钟 跟练',
    morningTip: '周六不练重腿避免连着两天伤下背，用上肢推拉复合＋较长有氧拉高全周消耗。',
    afternoonMin: 20,
    afternoonTask: '站姿无跳跃拳击燃脂操（天晴可换户外快走）',
    afternoonVideo: '无跳跃 拳击燃脂操 20分钟 站姿 跟练',
    exercises: [
      { id: 'floor_press', name: '哑铃地板卧推', sets: '4组 × 10–12次', totalSets: 4, restSec: 60, defaultW: 6, tip: '距周一恢复充足，保持匀速控制推起。' },
      { id: 'one_arm_row', name: '单臂支撑哑铃划船', sets: '4组 × 每侧10–12次', totalSets: 4, restSec: 60, defaultW: 6, tip: '与地板卧推组成推拉平衡，一手支撑稳住腰背。' },
      { id: 'shoulder_press', name: '坐姿靠背哑铃推举', sets: '3组 × 10–12次', totalSets: 3, restSec: 60, defaultW: 4, tip: '靠墙坐稳，垂直推举不顶腰。' },
      { id: 'wall_sit_plank', name: '靠墙静蹲 ＋ 平板支撑（计时）', sets: '各3组 × 40秒', totalSets: 3, restSec: 45, timedSec: 40, defaultW: 0, tip: '经典医学护膝＋核心组合，背贴墙大腿微酸即可，平板支撑收腹不塌腰。' }
    ]
  },
  0: {
    title: '周日 · 完整休息与超市备餐',
    short: '全休',
    morningMin: 0,
    morningTask: '休息',
    morningVideo: '',
    morningTip: '',
    afternoonMin: 0,
    afternoonTask: '休息；采买分装下周食材',
    afternoonVideo: '',
    exercises: []
  }
};

const RECIPES = {
  breakfast: [
    { name: '烤红薯＋鸡蛋＋纯牛奶', kcal: 425, protein: 19, ingredients: '红薯200g、鸡蛋1个、纯牛奶300ml', how: '①红薯洗净对半切，190℃烤20–25分钟至筷子扎透（建议一次多烤2个放冰箱，早上复热3分钟）；②生鸡蛋冷水冲一下直接放炸篮，150℃烤12分钟后立刻泡冷水2分钟极好剥壳；③配纯牛奶。' },
    { name: '杂粮馒头＋鸡蛋＋纯牛奶', kcal: 450, protein: 22, ingredients: '杂粮/普通馒头90g、鸡蛋1个、纯牛奶300ml', how: '①生鸡蛋150℃烤12分钟（烤完泡冷水2分钟）；②最后4分钟把切厚片的馒头放入165℃复热（冷冻馒头表面拍点水烤6–8分钟）；③配纯牛奶。' },
    { name: '【拔智齿】嫩蛋羹＋牛奶＋红薯泥', kcal: 430, protein: 20, ingredients: '鸡蛋1个、纯牛奶300ml、红薯200g', how: '①耐热陶瓷碗打1蛋加约75ml温开水和少许盐搅匀撇沫，盖锡纸155℃烤15分钟至凝固；②红薯烤软去皮压泥；③放温凉用勺吃，不用吸管。' }
  ],
  lunch: [
    { name: '孜然鸡胸＋土豆＋西兰花/包菜', kcal: 575, protein: 52, ingredients: '去皮鸡胸200g、土豆250g、蔬菜250g、油8g、生抽1.5勺、蚝油半勺、孜然粉、淀粉半勺', how: '①鸡胸切2cm小块，加生抽1.5勺+蚝油半勺+淀粉半勺（不柴秘诀）+孜然粉+蒜末抓匀腌15分钟；土豆切麻将块拌4g油盐；蔬菜甩干拌4g油盐。②垫油纸先烤土豆185℃ 10分钟→铺入鸡胸烤6分钟→翻面加蔬菜再烤6–8分钟，咬开全白即熟！' },
    { name: '蒜香去皮鸡腿肉＋红薯＋包菜', kcal: 585, protein: 43, ingredients: '去皮鸡腿肉200g、红薯200g、包菜250g、油8g、生抽1.5勺、料酒1勺、蒜末、孜然粉', how: '①鸡腿去皮去骨切厚片，加生抽1.5勺+料酒1勺+蒜末+孜然粉+半勺淀粉抓匀腌15分钟；红薯切块拌3g油；包菜手撕拌5g油盐。②垫油纸先烤红薯185℃ 10分钟→放鸡腿肉烤8分钟→翻面加包菜再烤6–8分钟。' },
    { name: '五香猪瘦肉＋杂粮馒头＋菜花', kcal: 585, protein: 45, ingredients: '猪里脊/前腿瘦肉180g、杂粮馒头90g、菜花/包菜250g、油8g、生抽1.5勺、蚝油半勺、五香粉、淀粉半勺', how: '①瘦肉切3–4mm厚片，加生抽1.5勺+蚝油半勺+五香粉+半勺淀粉+4g油腌15分钟；菜花拌4g油盐。②垫油纸平铺肉片和菜花185℃烤8分钟→翻面放入馒头块再烤5–6分钟，静置2分钟开吃。' },
    { name: '【拔智齿】嫩豆腐蛋羹＋土豆泥', kcal: 590, protein: 30, ingredients: '鸡蛋2个、嫩豆腐250g、土豆250g、纯牛奶100ml', how: '①土豆削皮切小块190℃烤20分钟至软烂，加温牛奶压成细泥；②嫩豆腐压碎和2蛋+50ml温水+少许盐拌匀，盖锡纸155℃烤16–18分钟至凝固，放温凉进食。' }
  ],
  snack: [
    { name: '无糖酸奶＋时令水果＋少量坚果', kcal: 220, protein: 7, ingredients: '无糖酸奶150g、橘子/苹果/香蕉200g、原味坚果5g（约5–6粒）', how: '免开火直接吃，水果按去皮去核可食部分称重。' },
    { name: '低盐/五香豆干＋时令水果', kcal: 240, protein: 14, ingredients: '超市即食豆干80g、时令水果200g', how: '免开火拆袋直接吃，性价比最高、啃着解馋。' },
    { name: '纯牛奶＋时令水果', kcal: 250, protein: 8, ingredients: '盒装纯牛奶250ml、时令水果200g', how: '开盒即食，练前 30 分钟或练后都很合适。' },
    { name: '【拔智齿】无糖酸奶＋香蕉泥', kcal: 220, protein: 8, ingredients: '无糖酸奶200g、熟香蕉100g', how: '香蕉压细泥拌酸奶，用勺吃不用吸管。' }
  ],
  dinner: [
    { name: '烤老豆腐＋鸡胸＋土豆＋包菜', kcal: 550, protein: 43, ingredients: '老豆腐200g、鸡胸100g、土豆180g、包菜250g、油8g、生抽1.5勺、五香粉', how: '①老豆腐厨房纸吸干水切2cm块拌半勺生抽+五香粉+3g油；鸡胸切块加1勺生抽+少许淀粉腌10分钟；土豆切小块拌2g油；包菜拌3g油盐。②先烤土豆185℃ 10分钟→铺鸡胸豆腐烤8分钟→翻面加包菜再烤6分钟。' },
    { name: '蒜香烤鱼柳（或鸡腿肉）＋豆腐＋红薯＋蔬菜', kcal: 560, protein: 42, ingredients: '去刺白肉鱼柳170g（或去皮鸡腿肉160g平替）、老豆腐150g、红薯180g、蔬菜250g、油8g', how: '①鱼柳提前冷藏解冻擦干水，抹生抽+料酒+姜蒜+五香粉腌10分钟；红薯切块先185℃烤12分钟；②铺入豆腐和鱼柳喷4g油180℃烤10–12分钟（中途轻翻面），蔬菜拌4g油烤6分钟。' },
    { name: '烤瘦肉＋豆腐＋杂粮馒头＋蔬菜', kcal: 595, protein: 40, ingredients: '猪瘦肉120g、老豆腐150g、杂粮馒头80g、蔬菜250g、油8g、生抽1.5勺、五香粉', how: '①瘦肉切片加1勺生抽+五香粉+少许淀粉+3g油腌15分钟；豆腐吸干切块拌半勺生抽+2g油；蔬菜拌3g油盐。②先烤瘦肉豆腐185℃ 8分钟→翻面加蔬菜和馒头块烤6分钟。' },
    { name: '【拔智齿】嫩豆腐＋嫩蛋羹＋红薯泥', kcal: 530, protein: 27, ingredients: '嫩豆腐250g、鸡蛋2个、红薯200g', how: '①红薯190℃烤25分钟压泥；②嫩豆腐压碎和2蛋+80ml温水+少许盐拌匀，盖锡纸155℃烤16–18分钟至凝固，放温凉进食。' }
  ]
};

const WEEKLY_MEALS = [
  { breakfast: 0, lunch: 0, snack: 0, dinner: 2 },
  { breakfast: 0, lunch: 0, snack: 1, dinner: 0 },
  { breakfast: 1, lunch: 1, snack: 0, dinner: 1 },
  { breakfast: 0, lunch: 2, snack: 2, dinner: 0 },
  { breakfast: 1, lunch: 0, snack: 1, dinner: 2 },
  { breakfast: 0, lunch: 1, snack: 0, dinner: 1 },
  { breakfast: 1, lunch: 2, snack: 1, dinner: 0 }
];

const SOFT_MEALS = { breakfast: 2, lunch: 3, snack: 3, dinner: 3 };

const GROCERY_LIST = [
  { cat: '肉蛋奶豆（约 100–130 元/周）', items: ['去皮鸡胸肉 900g（切块分装 3×200g + 3×100g 冻）', '去皮去骨鸡腿肉 400g（买1.2斤琵琶腿去骨分2×200g）', '猪里脊/前腿瘦肉 600g（切片分 2×180g + 2×120g）', '白肉鱼柳 340g（超市不好买可直接多买350g鸡腿/瘦肉平替）', '老豆腐 1200g（分周日、周三两次买）＋ 低盐/五香豆干 240g', '鸡蛋 10–15 枚', '纯牛奶 10 盒（250ml装）＋ 无糖酸奶 450g（可换纯牛奶）'] },
  { cat: '平价主食与果蔬（约 45–65 元/周）', items: ['土豆 1.3kg ＋ 红薯 1.6kg', '杂粮/普通馒头 1 袋（约 600g，可冷冻）', '包菜、大白菜、菜花、西兰花共 3.5kg（分周日、周三买）', '苹果、橘子、香蕉等当季水果 1.4kg', '原味花生/坚果 1 小包（50g）'] },
  { cat: '空气炸锅耗材与调料', items: ['硅油纸盘（底径20cm）、锡纸、分装保鲜袋、厨房纸', '食用油、盐、生抽、蚝油、料酒、玉米淀粉、孜然粉、五香粉、大蒜'] }
];

const MILESTONES = [
  { id: 'm1', text: '第1周（12月底）：体面离职，确保离职证明与社保减员为“非本人意愿”' },
  { id: 'm2', text: '第2周（1月初）：智慧人社办失业登记 + 领失业金（锁定18个月免费医保）' },
  { id: 'm3', text: '第2周（1月初）：趁医保正常拔完智齿，平稳度过5天软食恢复期' },
  { id: 'm4', text: '第2–6周（1月）：摸底长沙岗位 + 每日学转型技能 + 试水AI创作30天' },
  { id: 'm5', text: '第7周（2月5日年前）：体重降至约 75 kg（参考74–76 kg），之后向71 kg推进' },
  { id: 'm6', text: '第8–9周（2月中下旬）：年后突击考完摩托车 D 照（先拿证再做手术）' },
  { id: 'm7', text: '第10周（3月初）：长沙 10–18℃ 最佳窗口做狐臭手术 + 转型作品上线' },
  { id: 'm8', text: '第11–14周（3月中–4月）：术后居家线上初面卡位金三银四，4月拿 Offer' }
];

const IRON_RULES = [
  { key: 'noSugarDrink', label: '零奶茶、甜饮料与酒' },
  { key: 'dinnerBefore19', label: '规律进餐、晚餐适量' },
  { key: 'oilControl', label: '烹调用油按克称量' },
  { key: 'noLateSnack', label: '零夜宵与高糖零食' }
];

const MODE_NOTICES = {
  wisdom_tooth: '拔智齿静养模式：遵医嘱暂停力量和剧烈运动；饮食选用温凉软食，禁吸管、烫食与辛辣。',
  armpit_surgery: '狐臭术后静养模式：严禁抬臂、提重物与大汗运动，经医生允许后再温和散步，保证充足蛋白促愈合。',
  moto_license: '考摩托车 D 照练车日：白天安心练车，守住 4 条饮食红线并晚间刷科一/科四题库即可。',
  cny_break: '春节放松日：不喝甜饮料、先吃菜和瘦肉、不暴食到撑，下一餐恢复正常搭配。'
};
