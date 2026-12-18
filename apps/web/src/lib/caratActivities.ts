import type { Income, Resources } from './caratPlanner';

const cnNotice = (id: string) => 'https://www.taptap.cn/moment/' + id;
const twNotice = (id: string) => 'https://uma.komoejoy.com/news/detail?id=' + id;
const rewardTable = 'https://uma.guide/pull-planner/';
const legendRewards = 'https://game8.jp/umamusume/376819';
const g1Rewards = 'https://gamewith.jp/uma-musume/article/show/441268';
const anniversaryMissions = 'https://game8.jp/umamusume/594358';
const characterStoryRewards = 'https://game8.jp/umamusume/375464';
export const CN_THIRD_ANNIVERSARY = cnNotice('877592462380500865');
const cnG1 = cnNotice('880423179116348016');
const cnLegend = cnNotice('880422934647147356');

function cnActivity(id: string, name: string, at: string, source: string, carats: number, rewardSource?: string): Income {
  return { id, name, at, source, resources: { carats }, rewardSource, estimated: true };
}

const milestones = {
  rubyClose: ['ruby-ballroom', 'close', '第一红宝石池'],
  vivlosOpen: ['vivlos-speed', 'open', '维普露斯池'],
  vivlosClose: ['vivlos-speed', 'close', '维普露斯池'],
  harvestOpen: ['harvest', 'open', '大丰食祭池'],
  harvestClose: ['harvest', 'close', '大丰食祭池'],
  falconOpen: ['falcon-speed', 'open', '醒目飞鹰池'],
  falconClose: ['falcon-speed', 'close', '醒目飞鹰池'],
  stillOpen: ['still-speed', 'open', '3.5 周年池'],
  stillClose: ['still-speed', 'close', '3.5 周年池'],
  halloweenOpen: ['halloween-mayano', 'open', '万圣节重炮池'],
  halloweenClose: ['halloween-mayano', 'close', '万圣节重炮池'],
  mechaOpen: ['mecha-shakur', 'open', '机械剧本池'],
  mechaClose: ['mecha-shakur', 'close', '机械剧本池'],
  rudolfOpen: ['rudolf-wisdom', 'open', '鲁道夫象征池'],
  rudolfClose: ['rudolf-wisdom', 'close', '鲁道夫象征池'],
  fourthOpen: ['almond-eye-speed', 'open', '4 周年池'],
  fourthClose: ['almond-eye-speed', 'close', '4 周年池'],
  paradeOpen: ['parade-rickey-falcon', 'open', '游行小林历奇池'],
  paradeClose: ['parade-rickey-falcon', 'close', '游行小林历奇池'],
} as const;

type Milestone = keyof typeof milestones;

function twActivity(id: string, name: string, milestone: Milestone, noticeId: string,
  resources: Partial<Resources>, rewardSource?: string, note?: string): Income {
  const [bannerId, timing, banner] = milestones[milestone];
  return { id, name, at: '', source: twNotice(noticeId), resources, estimated: true, rewardSource, note,
    byPool: { bannerId, timing, label: `按繁中服活动顺序，于${banner}${timing === 'open' ? '开池' : '关池'}前计入` } };
}

type EventDate = [date: string, milestone: Milestone, noticeId: string];
const legendEvents: EventDate[] = [
  ['2025-07', 'rubyClose', 'ce340c4be71a4494bea12dda68fca1ba'],
  ['2025-08', 'vivlosOpen', 'd78652edc1754e7faab9be7c1619a413'],
  ['2025-09', 'vivlosOpen', '4b25023c98c34fa1965a4a2d3e09a33f'],
  ['2025-10', 'harvestOpen', '183099b2d93c40f298d260900b9cea8c'],
  ['2025-11', 'harvestClose', '00301a46b4ed4521a66d7adb77225aa7'],
  ['2025-12', 'falconClose', 'c01a0482305a442898477db47b7522ad'],
  ['2026-01', 'stillClose', 'e105bd11615c44a486b288ef672b49f7'],
  ['2026-02', 'mechaOpen', '75d4091a49fb4e98be0c3e112d435693'],
  ['2026-03', 'mechaClose', 'c5af93ff807f43a6953b2dade49356e5'],
  ['2026-04', 'rudolfOpen', 'a554e77493444b09ba65878f26823e12'],
  ['2026-05', 'fourthOpen', 'ccd72fc9cc4348c084d2b1e5cdcab40f'],
  ['2026-06', 'fourthOpen', '6de78ddf2d14435db0990f11b5095a7a'],
  ['2026-07', 'fourthClose', '7e9f4b4a208a4080a4d5a4bb6a358f7d'],
  ['2026-08', 'paradeOpen', '473f6923087d4e6782ec3b7195a5bb05'],
  ['2026-09', 'paradeClose', '95bcc122c38c4d48a120d142dc78a4d1'],
];

const factorEvents: EventDate[] = [
  ['2025-07', 'rubyClose', '4a3d5ff02baa484680ebfbb9a985ebb7'],
  ['2025-09 剧场版纪念', 'vivlosOpen', '4c7cbb7615ca408eadde20411cb1aee6'],
  ['2025-11', 'falconOpen', '3cd46ce150b742819c5d1c17fd74884c'],
  ['2026-01', 'halloweenOpen', '8dfe47be65a24bd2accd24f69e7aa16d'],
  ['2026-03', 'mechaClose', 'fa7463b106a24ab5a2752f565e4c5d3d'],
  ['2026-05', 'fourthOpen', '54ea2e7419f34a44bd3b49d2988f2af9'],
  ['2026-07', 'fourthClose', '7387559b838a496ea1a7fab138891735'],
];

const examEvents: EventDate[] = [
  ['2025-10 大丰食祭', 'harvestClose', 'bbca8729d6784186b11ac1d56fe2538c'],
  ['2026-03 机械剧本', 'mechaClose', 'c7e30d5db439415ca85c6f67a14d2bc1'],
  ['2026-06 4 周年', 'fourthClose', '7aee4e969c424f8b91262614c0663eb8'],
];

function g1(id: string, name: string, milestone: Milestone, noticeId: string, count: number): Income {
  return twActivity('tw-g1-' + id, '一级赛事纪念任务 · ' + name, milestone, noticeId, { carats: count * 150 },
    g1Rewards, `按 ${count} 组任务，每组全清参考 150 萝卜。声援礼物按公告中的实际奖励另计。`);
}

export const EXTRA_ACTIVITY_GROUPS: Readonly<Record<string, readonly Income[]>> = {
  '限时赛事与养成': [
    cnActivity('cn-master-202611', '大师挑战赛 · 中山大奖赛、天王奖（春）、皋月奖',
      '2027-01-18T11:59', cnNotice('865274642242209723'), 2700, rewardTable),
    cnActivity('cn-legend-202612-pearl', '传奇赛事 · VS 采珠首胜', '2026-12-16T04:59', cnLegend, 150, legendRewards),
    cnActivity('cn-legend-202612-king', '传奇赛事 · VS 帝王光辉首胜', '2026-12-19T04:59', cnLegend, 150, legendRewards),
    cnActivity('cn-uaf-trainer-exam', '训练员技能考试 · U.A.F.', '2027-01-01T11:59', CN_THIRD_ANNIVERSARY, 450, rewardTable),
    ...examEvents.map(([date, milestone, id]) => twActivity('tw-exam-' + id, '训练员技能考试 · 繁中 ' + date, milestone, id,
      { carats: 450 }, rewardTable, '按兑换完宝石档估算。')),
    ...legendEvents.map(([date, milestone, id]) => twActivity('tw-legend-' + date, '传奇赛事 · 繁中 ' + date, milestone, id,
      { carats: 300 }, legendRewards, '按两位对手首次获胜各 150 萝卜估算。')),
    ...factorEvents.map(([date, milestone, id]) => twActivity('tw-factor-' + id, '爱丽速子的因子研究 · 繁中 ' + date,
      milestone, id, { carats: 1200 }, rewardTable, '按活动任务全部完成的奖励估算。')),
    twActivity('tw-masters-summer-2025', '大师挑战赛 · 繁中 2025-07', 'rubyClose', '5866c3c2651b41d1a25efb2e824fa24b', { carats: 4500 }, rewardTable),
    twActivity('tw-masters-autumn-2025', '大师挑战赛 · 繁中 2025-11', 'falconClose', '57508cb073804d3b923a6b535b025fb8', { carats: 4500 }, rewardTable),
    twActivity('tw-masters-spring-2026', '大师挑战赛 · 繁中 2026-04', 'rudolfClose', '726cbacea1bb440cac85aee86df33f4a', { carats: 4500 }, rewardTable),
    twActivity('tw-masters-summer-2026', '大师挑战赛 · 繁中 2026-08', 'paradeOpen', 'ec8cb5438e49485187f839fc131e0fb0', { carats: 4500 }, rewardTable),
    twActivity('tw-carnival-202602', '竞速狂欢节 · 首胜及兑换招募券', 'mechaOpen', 'c74320e184994194ade82c7107058e53',
      { carats: 1000, character: 3, support: 3 }, rewardTable),
    ...([
      ['2025-08', 'vivlosOpen', 'dac1abee1ffa434e9d6636ee4111cc2d'],
      ['2025-12', 'stillOpen', 'f453505f1b2343c5bc7044b8caed8ed5'],
      ['2026-04', 'rudolfOpen', 'ded500da624f48318959578257c25165'],
      ['2026-08', 'paradeOpen', 'aa0a329439844fd0b62f6c567ec6c0ae'],
    ] satisfies EventDate[]).map(([date, milestone, id]) => twActivity('tw-dream-team-' + date,
      '迈向最强队伍 · 繁中 ' + date, milestone, id, { carats: 1900 }, rewardTable, '按完成活动奖励档估算。')),
  ],
  '限时任务与剧情首看': [
    ...(['2026-12-23T11:59', '2027-01-01T11:59', '2027-01-08T11:58'] as const).map((at, index) => ({
      ...cnActivity('cn-uaf-mission-' + (index + 1), `3 周年纪念任务 · 第 ${index + 1} 弹`, at,
        CN_THIRD_ANNIVERSARY, 500, anniversaryMissions),
      resources: { carats: 500, ...(index < 2 ? { character: 1, support: 1 } : {}) },
      note: '按所填日期完成任务，宝石及普通招募券数量参考日服。',
    })),
    { ...cnActivity('cn-g1-202612-missions', '12 月一级赛事纪念任务', '2026-12-20T12:00', cnG1, 150, g1Rewards),
      note: '国服已公告任务开启，暂按一组 150 萝卜并在 12 月 20 日前完成估算。' },
    cnActivity('cn-main-story-part2', '主线第 2 部 · 第 1 章前篇首通', '2027-01-08T12:00', CN_THIRD_ANNIVERSARY, 630, rewardTable),
    cnActivity('cn-biko-character-story', '微光飞驹 · 角色剧情前 4 话首看', '2026-12-23T11:59', CN_THIRD_ANNIVERSARY, 80, characterStoryRewards),
    cnActivity('cn-uaf-new-character-stories', '大鸣大放、狄杜斯 · 角色剧情前 4 话首看', '2027-01-08T11:58',
      CN_THIRD_ANNIVERSARY, 160, characterStoryRewards),
    twActivity('tw-gentildonna-story-first-view', '贵妇人 · 角色剧情前 4 话首看', 'stillClose',
      '2e3b48f323c14a62a0c07e3228ffe216', { carats: 80 }, characterStoryRewards),
    twActivity('tw-orfevre-story-first-view', '黄金巨匠 · 角色剧情前 4 话首看', 'fourthClose',
      '545e5253c6754991940d211e662cc29d', { carats: 80 }, characterStoryRewards),
    g1('202509-sprint', '短途跑者锦标赛', 'vivlosOpen', '0faeccc93aba47f9b007d3da283d1321', 1),
    g1('202510-early', '日本沙地德比、南部杯', 'vivlosClose', '0faeccc93aba47f9b007d3da283d1321', 2),
    g1('202510-late', '秋华赏、菊花赏', 'harvestOpen', '0faeccc93aba47f9b007d3da283d1321', 2),
    g1('202511', '天王奖（秋）至英里冠军赛', 'falconOpen', 'e21a8558ff024a4d95ee2ab463df8006', 4),
    g1('202512-japan-cup', '日本杯、日本冠军杯', 'falconClose', 'e21a8558ff024a4d95ee2ab463df8006', 2),
    g1('202512-early', '阪神新手级赛', 'falconClose', '79bb0e5d0a494d58bf5710eb3a73dfcc', 1),
    g1('202512-middle', '全日本新手级优骏、朝日杯', 'stillOpen', '79bb0e5d0a494d58bf5710eb3a73dfcc', 2),
    g1('202512-late', '希望锦标赛、有马纪念、东京大奖赛', 'stillClose', '79bb0e5d0a494d58bf5710eb3a73dfcc', 3),
    g1('202602', '二月锦标赛', 'mechaOpen', '43898042a8504edebd1a705e22336f76', 1),
    g1('202605-early', '天王奖（春）、柏纪念、NHK 英里赛', 'rudolfClose', '1702c0a191e441338a7c7e376ba3e8b3', 3),
    g1('202605-late', '维多利亚英里赛、橡树大赛', 'fourthOpen', '1702c0a191e441338a7c7e376ba3e8b3', 2),
    g1('202606-early', '日本德比、安田纪念、宝冢纪念', 'fourthOpen', '4c2b6983f5cf482fb2fb6a7f370e0dd7', 3),
    g1('202607', '帝王赏', 'fourthClose', '4c2b6983f5cf482fb2fb6a7f370e0dd7', 1),
    twActivity('tw-half-missions', '3.5 周年纪念任务 · 第 3 弹', 'stillClose', 'ab1dd9c8ba324ef2b6296ad74013bd75',
      { carats: 500 }, 'https://game8.jp/umamusume/635147'),
  ],
  '联动与特别赠礼': [
    twActivity('tw-qixi-2025', '七夕纪念礼物 · 繁中 2025', 'vivlosOpen', '3b61a1e40acc4be0aff1f9440f7e2799', { carats: 500 }),
    twActivity('tw-movie-gift', '剧场版《新时代之门》纪念礼物', 'vivlosOpen', '979cbafe6fc94fb297e9c490eefc4e3d', { carats: 1500 }),
    ...([
      ['vivlosClose', '14–15', 2], ['harvestOpen', '16', 1], ['harvestClose', '17–18', 2],
      ['falconOpen', '19', 1], ['falconClose', '20–22', 3], ['stillOpen', '23', 1],
    ] as const).map(([milestone, episodes, count]) => twActivity(`tw-cinderella-${episodes}`,
      `动画《灰发灰姑娘》第二季度登录 · 第 ${episodes} 话`, milestone, '3723e47e041e4da2b23ffebebfb2be60', { carats: 300 * count })),
    twActivity('tw-winter-2025', '初冬声援赠礼', 'falconOpen', 'd717f305e59c44d7a3859abd8ff85d81', { carats: 500 }),
    twActivity('tw-kfc-login', 'KFC 联动纪念登录', 'stillOpen', 'd9afc3cb1abd43d58e219e453e74e133', { carats: 500 }),
    twActivity('tw-lunar-new-year-2026', '春节登录', 'mechaOpen', 'f14b97236b324929b69e50b023086d69', { carats: 1000 }),
    twActivity('tw-illumination-login', '东京灯光秀联动纪念登录', 'mechaClose', 'd696dfec81494f55967fa34350458cfd', { carats: 500 }),
    twActivity('tw-white-day', '白色情人节纪念礼物', 'mechaClose', 'eed1080588344491a4380d32a6a034a5', { carats: 500 }),
    twActivity('tw-bocz-gift', 'BoC’z 活动纪念礼物', 'rudolfOpen', '7bb2bdec76194a6086dd4785ff079bc3', { carats: 500 }),
    twActivity('tw-christmas-gift', '圣诞节纪念礼物', 'rudolfOpen', '82be9d7316bf4e139de2deb35521bc3d', { carats: 500 }),
    twActivity('tw-new-year-countdown', '辞旧迎新 · 年末倒数登录', 'rudolfClose', 'bdc157bd94854aa8971c5abc2e425063', { carats: 750 }),
    twActivity('tw-new-year-login', '辞旧迎新 · 新年特别登录', 'rudolfClose', 'bdc157bd94854aa8971c5abc2e425063', { carats: 4200 }),
    twActivity('tw-early-summer-2026', '初夏声援赠礼', 'fourthOpen', '695d2b1aa4264d70a17e0f8af4ff7282', { carats: 500 }),
    twActivity('tw-qixi-2026', '七夕纪念礼物 · 繁中 2026', 'paradeOpen', '4f6c335edcb049529e1d382794422f21', { carats: 500 }),
    twActivity('tw-gray-week', 'Gray Week · 第 6 天赠礼', 'paradeClose', '745304a65cd642f4a9368bd64b3b89dc', { carats: 500 }),
  ],
  '待填写奖励': [
    cnActivity('cn-g1-202612-gift', '12 月一级赛事支援礼物', '2026-12-20T12:00', cnG1, 0),
    cnActivity('cn-tresen-cup', '3 周年特雷森交流杯', '', cnNotice('877591296535955048'), 0),
    cnActivity('cn-uaf-unlocked-character-stories', '3 周年特别角色剧情解锁 · 尚未首看部分', '',
      CN_THIRD_ANNIVERSARY, 0, characterStoryRewards),
    cnActivity('cn-uaf-daily-legend-unlocks', '日常传奇赛事追加 · 尚未首胜场次', '',
      CN_THIRD_ANNIVERSARY, 0, 'https://gamewith.jp/uma-musume/article/show/320098'),
    cnActivity('cn-uaf-event-shop', '3 周年纪念商店 · 可兑换的普通招募券', '', CN_THIRD_ANNIVERSARY, 0),
    twActivity('tw-kfc-stroll', 'KFC 散步 · 实际选到的宝石', 'stillClose', 'b30e55e99b574438b3beb0f9e1100e66',
      { carats: 0 }, 'https://gamewith.jp/uma-musume/article/show/367951', '按实际选到的奖励填写。'),
  ],
};
