import uaf from '../assets/carat-banners/uaf.jpg';
import thirdAnniversaryMcQueenSounds from '../assets/carat-banners/third-anniversary-mcqueen-sounds.jpg';
import ruby from '../assets/carat-banners/ruby.jpg';
import vivlos from '../assets/carat-banners/vivlos.jpg';
import harvest from '../assets/carat-banners/harvest.jpg';
import falcon from '../assets/carat-banners/falcon.jpg';
import still from '../assets/carat-banners/still.jpg';
import gentil from '../assets/carat-banners/gentil.jpg';
import summerTarumaeFlash from '../assets/carat-banners/summer-tarumae-flash.jpg';
import halloweenMayano from '../assets/carat-banners/halloween-mayano.jpg';
import mechaShakur from '../assets/carat-banners/mecha-shakur.jpg';
import rudolfWisdom from '../assets/carat-banners/rudolf-wisdom.jpg';
import orfevre from '../assets/carat-banners/orfevre.jpg';
import almondEyeSpeed from '../assets/carat-banners/almond-eye-speed.jpg';
import paradeRickeyFalcon from '../assets/carat-banners/parade-rickey-falcon.jpg';
import { cnTime, quantity, type Banner, type Income, type Resources } from './caratPlanner';
import { CN_THIRD_ANNIVERSARY } from './caratActivities';

export const SCHEDULE_SOURCE = 'https://www.taptap.cn/moment/877669923789210625';
export const ANNIVERSARY_ANCHOR = 'https://www.taptap.cn/moment/877591296535955048';
export const DRAW_RULES_SOURCE = 'https://game.bilibili.com/pd/news/?news_detail_id=18613';
export const REGULAR_INCOME_SOURCE = 'https://www.qieyou.com/content/137270';
export const ARENA_REWARD_REFERENCE = 'https://uma.guide/guides/beginners-tt';
export const TRAINING_PASS_SOURCE = 'https://www.taptap.cn/moment/713141441446019760';
export const TRAINING_PASS_REWARD_REFERENCE = 'https://wikiwiki.jp/vip_umamusu/トレーニングパス';
export const CM_REWARDS = 'https://wiki.biligame.com/umamusume/群英月赛';
export const LOH_REWARDS = 'https://wiki.biligame.com/umamusume/英雄联赛';
export const TW_BANNER_ORDER = 'https://wiki.biligame.com/umamusume/繁中卡池';
const twNotice = (id: string) => 'https://uma.komoejoy.com/news/detail?id=' + id;
const TW_HARVEST = twNotice('c26d3c4c21be43e4be824f4a147c34c0');
const TW_HALF_ANNIVERSARY = twNotice('4cd7bf7195884f01a2010439d2f4dd54');
const TW_MECHA_LAUNCH = twNotice('bdd607f205e74bab9e3bca9e43bd6c25');
const TW_FOURTH_ANNIVERSARY = twNotice('9edd387d219b4bda902012b7633b9ef8');
const TW_EVENTS = 'https://gametora.com/zh-tw/umamusume/events/';
const twImage = (src: string, page: string) => ({ src, source: 'https://wiki.biligame.com/umamusume/' + page });

// U.A.F. 采用简中服公告，开池时刻以维护结束为准，试算暂按 12:00。
// 后续窗口沿用可编辑的预算情景，实际排期以简中服公告为准。
export const TARGET_BANNERS: readonly Banner[] = [
  { id: 'uaf', name: '3 周年 U.A.F. 协助卡池', pool: 'support', subtitle: 'SSR【唯有君临】黄金巨匠、SSR【共创闪耀时刻】都留岐凉花',
    open: '2026-12-23T12:00', close: '2027-01-18T11:59:59', source: SCHEDULE_SOURCE,
    image: twImage(uaf, '3rd_Anniversary_支援卡片轉蛋'),
    referenceFree: { dailyPulls: 10, days: 12, source: CN_THIRD_ANNIVERSARY,
      confirmedPeriod: { open: '2026-12-23T12:00', close: '2027-01-04T04:59:59' } } },
  { id: 'third-anniversary-mcqueen-sounds', name: '3 周年庆典十选二 · 目白麦昆、万籁争鸣', pool: 'support',
    subtitle: 'SSR【打飞出去吧——？！】目白麦昆（智力）、SSR【大地与我们的合奏】万籁争鸣（耐力）',
    open: '2026-12-30T12:00', close: '2027-01-08T11:59:59', source: CN_THIRD_ANNIVERSARY,
    image: { src: thirdAnniversaryMcQueenSounds, source: CN_THIRD_ANNIVERSARY } },
  { id: 'ruby-ballroom', name: '第一红宝石、大德日神精选招募', pool: 'character',
    subtitle: '★3【Flowing Blue】第一红宝石、★3【Joyful Jamboree!】大德日神',
    open: '2027-02-02T12:00', close: '2027-02-12T11:59:59', estimated: true, source: twNotice('d3f7983fe75b4fbda10251faf80246d0'),
    image: twImage(ruby, '3★第一紅寶、大德太陽_特選卡池') },
  { id: 'vivlos-speed', name: '维普露斯、青云天空协助卡池', pool: 'support',
    subtitle: 'SSR【水仙百合之梦】维普露斯、SSR【于幸福的气息中半梦半醒】青云天空',
    open: '2027-03-20T12:00', close: '2027-03-30T11:59:59', estimated: true, source: twNotice('7f93f0721d954954b633a6df828a14a2'),
    image: twImage(vivlos, 'SSR比布魯斯、青雲天空_支援卡片轉蛋') },
  { id: 'harvest', name: '大丰食祭剧本协助卡池', pool: 'support',
    subtitle: 'SSR【在晨曦下的草莓田】西野花、SSR【谨制！特大梦想胡萝卜！】秋川理事长',
    open: '2027-04-10T12:00', close: '2027-04-27T11:59:59', estimated: true, source: twNotice('f28998bfc48047a9a71aa69459eaf267'),
    image: twImage(harvest, 'SSR秋川理事長、西野花_支援卡片轉蛋'),
    referenceFree: { dailyPulls: 10, days: 8, source: twNotice('2a4bfdad8a7f46959e4230a36bc74c1f') } },
  { id: 'falcon-speed', name: '醒目飞鹰、小林历奇协助卡池', pool: 'support',
    subtitle: 'SSR【波浪间自然的身影】醒目飞鹰、SSR【Lucky☆Summertime】小林历奇',
    open: '2027-05-04T12:00', close: '2027-05-14T11:59:59', estimated: true, source: twNotice('e5995e4319c14216969dc1497e6db407'),
    image: twImage(falcon, 'SSR醒目飛鷹、小林歷奇_支援卡片轉蛋') },
  { id: 'summer-tarumae-flash', name: '泳装北幸樽前、荣进闪耀精选招募', pool: 'character',
    subtitle: '★3【粉蓝海洋·地方偶像】北幸樽前、★3【Reines Plätschern】荣进闪耀',
    open: '2027-05-04T12:00', close: '2027-05-14T11:59:59', estimated: true, source: twNotice('e5995e4319c14216969dc1497e6db407'),
    image: twImage(summerTarumaeFlash, '3★榮進閃耀、北幸樽前_特選卡池') },
  { id: 'still-speed', name: '3.5 周年爱如往昔协助卡池', pool: 'support',
    subtitle: 'SSR【Devilish Whispers】爱如往昔、SR【带给大家最棒的美丽☆】美丽周日',
    open: '2027-05-24T12:00', close: '2027-06-07T11:59:59', estimated: true, source: twNotice('2e3b48f323c14a62a0c07e3228ffe216'),
    image: twImage(still, '3.5th_Anniv._支援卡片轉蛋'),
    referenceFree: { dailyPulls: 10, days: 10, source: twNotice('72db190c3eb748ff88eb692116dd185d') } },
  { id: 'gentildonna', name: '3.5 周年贵妇人精选招募', pool: 'character', subtitle: '★3【Regina dei fiori】贵妇人',
    open: '2027-05-24T12:00', close: '2027-06-07T11:59:59', estimated: true, source: twNotice('2e3b48f323c14a62a0c07e3228ffe216'),
    image: twImage(gentil, '3.5th_Anniv.轉蛋') },
  { id: 'halloween-mayano', name: '万圣节采珠、重炮精选招募', pool: 'character',
    subtitle: '★3【Be♪Witched】采珠、★3【摇滚☆MewMeow】重炮',
    open: '2027-06-21T12:00', close: '2027-06-29T11:59:59', estimated: true, source: twNotice('22e9a6ec24aa41ffb9d54963367c3ac9'),
    image: twImage(halloweenMayano, '3★採珠、重砲_Pretty_Derby轉蛋') },
  { id: 'mecha-shakur', name: '机械优俊少女剧本协助卡池', pool: 'support',
    subtitle: 'SSR【Cocoon】空中神宫、SSR【迎面的风吹向绯红的你】大和赤骥',
    open: '2027-07-13T12:00', close: '2027-07-28T11:59:59', estimated: true, source: twNotice('41418a1780114b7baf119a1db6d305fc'),
    image: twImage(mechaShakur, '新培育劇本開幕_支援卡片轉蛋'),
    referenceFree: { dailyPulls: 10, days: 8, source: twNotice('e3c8f4e4cd3d4229bfa65287e05a51e5') } },
  { id: 'rudolf-wisdom', name: '鲁道夫象征、目白阿尔丹协助卡池', pool: 'support',
    subtitle: 'SSR【力透纸背】鲁道夫象征、SSR【致深闺少女】目白阿尔丹',
    open: '2027-08-26T12:00', close: '2027-09-06T11:59:59', estimated: true, source: twNotice('f4c5c72fbba14eabb70bad8d5de6d120'),
    image: twImage(rudolfWisdom, 'SSR魯道夫象徵、目白阿爾丹_特選支援卡片轉蛋'),
    referenceFree: { dailyPulls: 10, days: 10, source: twNotice('609bfecead3540fd8c161dd2677c1a8a') } },
  { id: 'orfevre', name: '4 周年黄金巨匠精选招募', pool: 'character', subtitle: '★3【总揽】黄金巨匠',
    open: '2027-10-10T12:00', close: '2027-10-29T11:59:59', estimated: true, source: twNotice('545e5253c6754991940d211e662cc29d'),
    image: twImage(orfevre, '4th_Anniv._高級_Pretty_Derby轉蛋') },
  { id: 'almond-eye-speed', name: '4 周年杏目、体现传说之人协助卡池', pool: 'support',
    subtitle: 'SSR【改变世界的眼神】杏目、SSR【指引之光】体现传说之人',
    open: '2027-10-10T12:00', close: '2027-10-29T11:59:59', estimated: true, source: twNotice('545e5253c6754991940d211e662cc29d'),
    image: twImage(almondEyeSpeed, '4th_Anniv._支援卡片轉蛋'),
    referenceFree: { dailyPulls: 10, days: 12, source: twNotice('168ed85ade9a4421adf4530bc55bc927') } },
  { id: 'parade-rickey-falcon', name: '游行小林历奇、醒目飞鹰精选招募', pool: 'character',
    subtitle: '★3【光彩夺目☆招福衣】小林历奇、★3【光辉☆舞棒者】醒目飞鹰',
    open: '2027-11-27T12:00', close: '2027-12-06T11:59:59', estimated: true, source: twNotice('38ad865e7e474ab584bfbfb73def2029'),
    image: twImage(paradeRickeyFalcon, '3★小林歷奇、醒目飛鷹_特選卡池') },
];

function storyReward(id: string, name: string, episode: number, byPool: Income['byPool']): Income {
  return { id, name: name + ' · 活动积分与剧情首看', at: '', byPool, resources: { carats: 2550, character: 2, support: 2 },
    estimated: true, source: TW_EVENTS + 'story-event-' + episode, rewardSource: 'https://uma.guide/pull-planner/',
    note: '参考积分奖励 2250 萝卜、剧情首看 300 萝卜，以及两种普通招募券各 2 张。' };
}

export const FIXED_INCOME: readonly Income[] = [
  { id: 'winter-gift-2026', name: '国服雪季感谢礼物', at: '2026-12-07T12:00', expires: '2027-01-06T12:00',
    resources: { carats: 3000 }, source: 'https://www.taptap.cn/moment/878970622783261854' },
  { id: 'cn-holiday-story', name: '温馨和睦幸味庵 · 活动积分与剧情首看', at: '2026-12-23T11:59',
    resources: { carats: 1800, character: 2, support: 2 }, estimated: true, source: TW_EVENTS + 'story-event-33',
    rewardSource: 'https://uma.guide/pull-planner/', note: '参考积分奖励 1500 萝卜，另计剧情首看和普通招募券。' },
  { id: 'tw-anniversary-prelogin', name: '3 周年预热登录', at: '2026-12-13T05:00', expires: '2026-12-23T04:59',
    resources: { carats: 1500 }, loginPerDay: 150, source: CN_THIRD_ANNIVERSARY },
  { id: 'jp-anniversary-gift', name: '3 周年纪念礼物', at: '2026-12-23T12:00', expires: '2027-01-26T11:59',
    resources: { carats: 3000 }, source: CN_THIRD_ANNIVERSARY },
  { id: 'tw-anniversary-main-login', name: '3 周年纪念登录', at: '2026-12-23T12:00', expires: '2027-01-27T04:59',
    resources: { carats: 3000 }, loginPerDay: 300, source: CN_THIRD_ANNIVERSARY },
  { id: 'jp-anniversary-login', name: '3 周年纪念登录第 2 弹', at: '2026-12-30T12:00', expires: '2027-01-27T04:59',
    resources: { carats: 2250 }, loginPerDay: 150, source: CN_THIRD_ANNIVERSARY },
  storyReward('jp-ruby-story', '给彗星兰的你 ～Let’s dance now!～', 34,
    { bannerId: 'ruby-ballroom', timing: 'close', label: '在第一红宝石关池前计入' }),
  storyReward('jp-may-story', '下克上，士兵们的咆哮声', 35,
    { bannerId: 'vivlos-speed', timing: 'open', label: '在维普露斯开池前计入' }),
  storyReward('jp-vivlos-story', '敬启，来自海浪珍珠的我', 36,
    { bannerId: 'vivlos-speed', timing: 'close', label: '在维普露斯关池前计入' }),
  { id: 'tw-harvest-launch', name: '大丰食祭开幕纪念登录', at: '',
    byPool: { bannerId: 'harvest', timing: 'open', label: '在大丰食祭开池时计入' },
    resources: { carats: 1500 }, estimated: true, source: TW_HARVEST },
  storyReward('jp-falcon-story', '余晖是海岸的 Jugend', 37,
    { bannerId: 'falcon-speed', timing: 'close', label: '在醒目飞鹰关池前计入' }),
  { id: 'tw-half-anniversary-prelogin', name: '3.5 周年预热登录', at: '',
    byPool: { bannerId: 'still-speed', timing: 'open', label: '在 3.5 周年开池前汇总' },
    resources: { carats: 1500 }, estimated: true, source: twNotice('69bda826315c42ac8c03abfee74fa8bc') },
  { id: 'tw-half-anniversary-gift', name: '3.5 周年纪念礼物', at: '',
    byPool: { bannerId: 'still-speed', timing: 'open', label: '在 3.5 周年开池时计入' },
    resources: { carats: 3000 }, estimated: true, source: TW_HALF_ANNIVERSARY },
  { id: 'tw-half-anniversary-login', name: '3.5 周年纪念登录', at: '',
    byPool: { bannerId: 'still-speed', timing: 'close', label: '在 3.5 周年关池前汇总' },
    resources: { carats: 3000 }, estimated: true, source: TW_HALF_ANNIVERSARY },
  storyReward('tw-harvest-moon-story', '与你一同仰望的秋夜满月', 38,
    { bannerId: 'still-speed', timing: 'close', label: '在 3.5 周年关池前计入' }),
  storyReward('tw-halloween-mayano-story', '闹剧乐团大进击！', 39,
    { bannerId: 'halloween-mayano', timing: 'close', label: '在万圣节重炮关池前计入' }),
  { id: 'tw-mecha-launch', name: '机械优俊少女开幕纪念登录', at: '',
    byPool: { bannerId: 'mecha-shakur', timing: 'open', label: '在机械优俊少女剧本开池时计入' },
    resources: { carats: 1500 }, estimated: true, source: TW_MECHA_LAUNCH },
  storyReward('tw-stars-story', '齐聚高歌吧，群星们！', 40,
    { bannerId: 'rudolf-wisdom', timing: 'open', label: '在鲁道夫象征开池前计入' }),
  storyReward('tw-dawn-story', '画龙，唤来晓风', 41,
    { bannerId: 'rudolf-wisdom', timing: 'close', label: '在鲁道夫象征关池前计入' }),
  storyReward('tw-melty-story', 'Melty♡ for U', 42,
    { bannerId: 'almond-eye-speed', timing: 'open', label: '在 4 周年开池前计入' }),
  { id: 'tw-fourth-anniversary-prelogin', name: '4 周年预热登录', at: '',
    byPool: { bannerId: 'almond-eye-speed', timing: 'open', label: '在 4 周年开池前汇总' },
    resources: { carats: 1500 }, estimated: true, source: twNotice('b0bf96c9a87e4eafbd29ddf720d15c9b') },
  { id: 'tw-fourth-anniversary-gift', name: '4 周年纪念礼物', at: '',
    byPool: { bannerId: 'almond-eye-speed', timing: 'open', label: '在 4 周年开池时计入' },
    resources: { carats: 3000 }, estimated: true, source: TW_FOURTH_ANNIVERSARY },
  { id: 'tw-fourth-anniversary-login', name: '4 周年纪念登录', at: '',
    byPool: { bannerId: 'almond-eye-speed', timing: 'close', label: '在 4 周年关池前汇总' },
    resources: { carats: 3000 }, estimated: true, source: TW_FOURTH_ANNIVERSARY },
  { id: 'tw-fourth-anniversary-second-login', name: '4 周年纪念登录第 2 弹', at: '',
    byPool: { bannerId: 'parade-rickey-falcon', timing: 'open', label: '在游行小林历奇开池前汇总' },
    resources: { carats: 2250 }, estimated: true, source: twNotice('b3208107b0544468bc43f54e82b13387') },
  storyReward('tw-phantasmagoria-story', 'Phantasmagoria ～幻舞～', 43,
    { bannerId: 'parade-rickey-falcon', timing: 'open', label: '在游行小林历奇开池前计入' }),
  storyReward('tw-parade-story', '照亮夜空，梦幻夜间大游行', 44,
    { bannerId: 'parade-rickey-falcon', timing: 'close', label: '在游行小林历奇关池前计入' }),
];

export interface RaceIncomeEvent {
  id: string;
  name: string;
  at: string;
  type: 'cm' | 'loh';
  source: string;
  dateConfirmed?: boolean;
  byPool?: Income['byPool'];
}

export const RACE_EVENTS: readonly RaceIncomeEvent[] = [
  { id: 'cm-dec-sprint', name: '国服群英联赛 · 短距离', at: '2026-12-22T12:00', type: 'cm', dateConfirmed: true,
    source: 'https://www.taptap.cn/moment/878995533270614472?group_id=294254' },
  { id: 'cm-sakura', name: '樱花赏 · 阪神 1600 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=30',
    byPool: { bannerId: 'vivlos-speed', timing: 'open', label: '在第一红宝石关池后、维普露斯开池前入账' } },
  { id: 'loh-tenno', name: '天皇赏（春）· 京都 3200 米', at: '', type: 'loh', source: TW_EVENTS + 'league-of-heroes',
    byPool: { bannerId: 'vivlos-speed', timing: 'open', label: '在维普露斯开池前入账' } },
  { id: 'cm-tokyo', name: '中距离 · 东京 2400 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=31',
    byPool: { bannerId: 'harvest', timing: 'open', label: '在大丰食祭开池前入账' } },
  { id: 'loh-niigata', name: 'LOH · 新潟 1000 米', at: '', type: 'loh', source: TW_EVENTS + 'league-of-heroes',
    byPool: { bannerId: 'falcon-speed', timing: 'close', label: '在醒目飞鹰开放期间完成，在关池前入账' } },
  { id: 'cm-dirt', name: '泥地 · 中京 1800 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=32',
    byPool: { bannerId: 'still-speed', timing: 'close', label: '在 3.5 周年开放期间完成，在关池前入账' } },
  { id: 'loh-kyoto-mile', name: 'LOH · 京都 1600 米', at: '', type: 'loh', source: TW_EVENTS + 'league-of-heroes',
    byPool: { bannerId: 'halloween-mayano', timing: 'close', label: '在万圣节重炮关池前入账' } },
  { id: 'cm-tokyo-2000', name: '中距离 · 东京 2000 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=33',
    byPool: { bannerId: 'mecha-shakur', timing: 'open', label: '在机械优俊少女剧本开池前入账' } },
  { id: 'loh-kyoto-2200', name: 'LOH · 京都 2200 米', at: '', type: 'loh', source: TW_EVENTS + 'league-of-heroes',
    byPool: { bannerId: 'rudolf-wisdom', timing: 'open', label: '在鲁道夫象征开池前入账' } },
  { id: 'cm-nakayama-2500', name: '长距离 · 中山 2500 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=34',
    byPool: { bannerId: 'rudolf-wisdom', timing: 'close', label: '在鲁道夫象征关池前入账' } },
  { id: 'cm-hanshin-2400', name: '中距离 · 阪神 2400 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=35',
    byPool: { bannerId: 'almond-eye-speed', timing: 'open', label: '在 4 周年开池前入账' } },
  { id: 'loh-nakayama-1200', name: 'LOH · 中山 1200 米', at: '', type: 'loh', source: TW_EVENTS + 'league-of-heroes',
    byPool: { bannerId: 'almond-eye-speed', timing: 'open', label: '在 4 周年开池前入账' } },
  { id: 'cm-hanshin-mile', name: '英里 · 阪神 1600 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=36',
    byPool: { bannerId: 'parade-rickey-falcon', timing: 'open', label: '在游行小林历奇开池前入账' } },
  { id: 'cm-kyoto-3200', name: '长距离 · 京都 3200 米', at: '', type: 'cm', source: TW_EVENTS + 'champions-meeting?cm=37',
    byPool: { bannerId: 'parade-rickey-falcon', timing: 'open', label: '在游行小林历奇开池前入账' } },
];

export interface RacePlan {
  include: boolean;
  at: string;
  league: 'graded' | 'open';
  second: 'A' | 'B';
  r1Entries: number;
  r1Wins: number;
  r2Entries: number;
  r2Wins: number;
  final: 'A' | 'B' | 'none';
  rank: number;
  points: number;
  lohBonus: boolean;
}

export const DEFAULT_RACE_PLAN: RacePlan = {
  include: true, at: '', league: 'graded', second: 'A', r1Entries: 8, r1Wins: 4, r2Entries: 8, r2Wins: 4,
  final: 'A', rank: 1, points: 32000, lohBonus: false,
};

const FIRST_ROUND = { open: [5, 10, 15, 20, 25, 30], graded: [10, 15, 20, 30, 40, 50] };
const SECOND_ROUND = {
  open: { A: [15, 20, 30, 40, 50, 100], B: [10, 15, 20, 30, 40, 50] },
  graded: { A: [20, 30, 40, 50, 75, 150], B: [15, 20, 30, 40, 50, 100] },
};
// 每项依序为宝石、马娘券、协助卡券，按决赛第 1 至第 3 名排列。
const FINAL_ROUND = {
  open: { A: [[1000, 3, 3], [850, 2, 2], [700, 1, 1]], B: [[700, 2, 1], [600, 2, 0], [500, 1, 0]] },
  graded: { A: [[2500, 5, 5], [1800, 4, 4], [1200, 3, 3]], B: [[1200, 3, 3], [900, 2, 2], [700, 1, 1]] },
};
const LOH_TIERS = [
  [1000, 30], [2000, 30], [3000, 30], [4000, 50], [5500, 50], [7000, 100], [8500, 100],
  [10000, 150, 0, 1], [12500, 150, 1], [15000, 300, 0, 1], [17500, 300, 1],
  [20000, 500], [23000, 500], [26000, 500], [30000, 500],
];

export function raceIncome(event: RaceIncomeEvent, plan: RacePlan): Income[] {
  const at = plan.at || event.at;
  const time = cnTime(at);
  const byPool = at ? undefined : event.byPool;
  if (!plan.include || (!byPool && !Number.isFinite(time))) return [];
  const source = event.type === 'cm' ? CM_REWARDS : LOH_REWARDS;
  const entry = (id: string, label: string, due: string, resources: Partial<Resources>): Income =>
    ({ id: event.id + '-' + id, name: event.name + ' · ' + label, at: due, byPool, resources, estimated: true, source });
  if (event.type === 'loh') {
    const points = quantity(plan.points);
    const totals: Resources = { carats: Math.floor(Math.max(0, points - 30000) / 2000) * 100 + (plan.lohBonus ? 160 : 0),
      character: 0, support: 0 };
    for (const tier of LOH_TIERS) {
      if (points < tier[0]!) continue;
      totals.carats += tier[1]!;
      totals.character += tier[2] ?? 0;
      totals.support += tier[3] ?? 0;
    }
    return [entry('tiers', '段位及积分', at, totals)];
  }
  const before = (days: number) => byPool ? '' : new Date(time + 8 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 16);
  const r1 = Math.min(8, quantity(plan.r1Entries)) * (FIRST_ROUND[plan.league][Math.min(5, quantity(plan.r1Wins))] ?? 0);
  const r2 = Math.min(8, quantity(plan.r2Entries)) * (SECOND_ROUND[plan.league][plan.second][Math.min(5, quantity(plan.r2Wins))] ?? 0);
  const rows: Income[] = [];
  if (r1 > 0) rows.push(entry('r1', '第 1 轮', before(3), { carats: r1 }));
  if (r2 > 0) rows.push(entry('r2', '第 2 轮', before(1), { carats: r2 }));
  if (plan.final !== 'none') {
    const [carats, character, support] = FINAL_ROUND[plan.league][plan.final][Math.min(2, Math.max(0, quantity(plan.rank) - 1))]!;
    rows.push(entry('final', '决赛', at, { carats, character, support }));
  }
  return rows;
}
