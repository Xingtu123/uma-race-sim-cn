import { BODY_LENGTH_METERS, simulate } from '@uma-race-sim/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { CompetitionEvent, CompetitionPreview } from '../src/CompetitionPreview';
import { CompetitionLineup } from '../src/components/CompetitionLineup';
import {
  COMPETITION_HREF, COMPETITIONS, SUPPORT_BY_ID, SUPPORT_CARDS, SUPPORT_TYPE_ORDER, competitionCharacterLink, deckGoldSkillIds, readCompetitionLineup,
  removeMainSupport, scenarioGoldSkillIds, supportConflict, supportWikiLink, writeCompetitionLineup,
} from '../src/lib/competition';
import { CHARACTERS, INHERITED_UNIQUES, findCharacter, searchInheritedUniques } from '../src/lib/characters';
import { assessCompetitionSkill, findCompetitionAccelerationPartner } from '../src/lib/competitionSkillAssessment';
import { readCompetitionSkillTrial, writeCompetitionSkillTrial } from '../src/lib/savedConfig';
import { buildRunner, DEFAULT_CONFIG, findCourse, skillsForIds } from '../src/lib/sim';
import { trialSkillGroups } from '../src/lib/trialSkillGroups';

vi.mock('../src/components/TrackBar', () => ({
  TrackBar: ({ activations, tall }: Parameters<typeof import('../src/components/TrackBar').TrackBar>[0]) => (
    <div aria-label="赛道图" data-tall={tall}>
      {activations.map(({ skillId, name, atMeter, atSec }) =>
        <span key={`${skillId}:${atSec}`} data-activation={skillId}>{name}，{Math.round(atMeter)} 米发动</span>)}
    </div>
  ),
}));

afterEach(() => vi.unstubAllGlobals());

const event = COMPETITIONS[0]!;

test('大赛入口以横幅链接列出赛事，失效的详情链接返回选赛页', () => {
  const html = renderToStaticMarkup(<CompetitionPreview />);
  expect(html).toContain('选择大赛');
  for (const item of COMPETITIONS) {
    expect(html).toContain(`href="${COMPETITION_HREF}/${item.id}"`);
    expect(html).toContain(item.name);
    expect(html).toContain(item.banner?.image);
  }
  expect(html).not.toContain('技能试算');
  expect(renderToStaticMarkup(<CompetitionPreview eventId="unknown" />)).toBe(html);
});

test('樱花赏试算使用阪神草地 1600 米和固定环境，并展示 U.A.F. 剧本金技能', () => {
  const mile = COMPETITIONS.find(item => item.id === 'cn-hanshin-1600')!;
  expect(findCourse(mile.courseId)).toMatchObject({ distance: 1600, venue: '阪神', surface: 'turf', rotation: 1 });
  expect(mile).toMatchObject({ layout: '外圈', environment: { groundCondition: 0, weather: 1, season: 1 } });
  expect(scenarioGoldSkillIds(mile, [])).toEqual({ rewards: ['200511', '210301', '201701'], withChoices: [] });
  const html = renderToStaticMarkup(<CompetitionPreview eventId={mile.id} />);
  expect(html).toContain('hanshin-mile-tw.png');
  expect(html).toContain('繁中服同赛道往期公告');
  expect(html).toContain('aria-label="试算环境" disabled=""');
  expect(html).toContain('1067 米');
  expect(html).toContain('1127 米');
  expect(html).toContain('剧本金技能（U.A.F. 参考）');
  expect(html).toContain('爆热的闪耀！');
  expect(html).toContain('返回大赛选择');
});

test('阪神预览复用草地 1400 米赛道并显示四跑法入口', () => {
  expect(findCourse(event.courseId)).toMatchObject({ distance: 1400, venue: '阪神', surface: 'turf' });
  const html = renderToStaticMarkup(<CompetitionPreview eventId={event.id} />);
  expect(html).toMatch(/<h1><img class="competition-banner"[^>]*hanshin-sprint-tw\.png[^>]*alt="[^"]*阪神草地 1400 米"\/><\/h1>/);
  expect(html).not.toContain('草地 · 短距离');
  expect(html).toContain('场地状态');
  expect(html).toContain('繁中服往期官方横幅');
  expect(html).toContain('933 米');
  expect(html).toContain('1044 米');
  expect(html).toContain('data-tall="true"');
  expect(html).toMatch(/<nav[^>]+aria-label="大赛预览栏目"[^>]*>.*?赛道概览.*?阵容配卡.*?技能排行.*?<\/nav>/);
  expect(html).toMatch(/aria-label="赛道图".*?aria-label="速度和剩余体力".*?中盘起点/);
  expect(html).toContain('aria-label="搜索技能"');
  expect(html).toMatch(/aria-label="赛道试算配置"><label>速度 .*耐力 .*力量 .*根性 .*智力 .*距离适性 .*场地适性 .*干劲 .*跑法 /);
  expect(html).not.toContain('试算跑法');
  expect(html).toMatch(/id="competition-course-heading"[^>]*>[^<]*<\/h2><fieldset[^>]*aria-label="试算环境" disabled=""/);
  expect(html).not.toContain('<h2>试算环境</h2>');
  for (const tactic of ['逃马', '先行', '差行', '追马']) expect(html).toContain(`>${tactic}</button>`);
});

test('LOH 的试算环境可编辑并位于赛道标题旁', () => {
  const kyoto = COMPETITIONS.find(item => item.id === 'cn-kyoto-3200-loh')!;
  expect(kyoto).toMatchObject({ format: 'loh', layout: '外圈', entrants: 3, scenario: 'uaf',
    environment: { groundCondition: 0, weather: 1, season: 1 } });
  expect(findCourse(kyoto.courseId)).toMatchObject({ venue: '京都', distance: 3200, surface: 'turf', rotation: 1 });
  const html = renderToStaticMarkup(<CompetitionEvent event={kyoto} />);
  expect(html).toMatch(/id="competition-course-heading"[^>]*>[^<]*<\/h2><fieldset[^>]*aria-label="试算环境"><label>场地状态/);
  expect(html).toContain('kyoto-loh-');
  expect(html).toContain('2133 米');
  expect(html).toContain('2797 米');
  expect(html).toContain('剧本金技能（U.A.F. 参考）');
  expect(html).toContain('爆热的闪耀！');
});

test('赛事试算复用选技、手动发动和收益明细，并把同一次模拟的发动位置传给赛道图', () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });

  const course = findCourse(event.courseId);
  writeCompetitionSkillTrial(event.id, {
    skillIds: ['210291', '210291', '900201', 'missing'],
    chosenPositions: new Map([['210291', 1150], ['900201', 1400], ['missing', 1150]]),
    disabledSkillIds: ['missing'],
  });
  expect(readCompetitionSkillTrial(event.id, course)).toEqual({
    skillIds: ['210291', '900201'], chosenPositions: new Map([['210291', 1150]]), disabledSkillIds: [],
  });
  expect(readCompetitionSkillTrial('another-event', course).skillIds).toEqual([]);

  const html = renderToStaticMarkup(<CompetitionPreview eventId={event.id} />);
  expect(html).toContain('aria-label="已选技能"');
  expect(html).toContain('aria-label="删除 巅峰之梦"');
  expect(html).toContain('每技能马身收益');
  expect(html).toContain('巅峰之梦 手动发动米数');
  const reference = simulate(course, buildRunner({
    ...DEFAULT_CONFIG, ...event.environment, tactic: 'nige', skillIds: ['210291', '900201'],
  }), { manualPositions: new Map([['210291', 1150]]) });
  const activation = reference.activations.find(entry => entry.skillId === '210291')!;
  expect(activation.atMeter).toBeGreaterThanOrEqual(1150);
  expect(html).toContain(`data-activation="210291">巅峰之梦，${Math.round(activation.atMeter)} 米发动`);
});

test('赛事阵容独立保存马娘、跑法和六个协助卡槽', () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  const lineup = readCompetitionLineup(event);
  expect(lineup).toHaveLength(3);
  expect(lineup[0]!.supportIds).toHaveLength(6);
  expect(lineup[0]!.supportAlternatives).toEqual([[], [], [], [], [], []]);
  expect(lineup[0]!.inheritanceIds).toEqual(Array(6).fill(null));
  lineup[0] = { characterId: '100201', tactic: 'nige', supportIds: ['30028', '30192', '30044', '30160', '30161', '30150'],
    supportAlternatives: [['30206', '30019'], [], [], [], [], []] };
  lineup[0]!.inheritanceIds = ['900201', null, null, '900021', null, null];
  lineup[0]!.pedigree = { 0: null, 2: '100101' };
  writeCompetitionLineup(event, lineup);
  expect(readCompetitionLineup(event)).toEqual(lineup);
  expect(readCompetitionLineup({ ...event, id: 'another-event' })[0]!.characterId).toBeUndefined();
  expect(decodeURIComponent(competitionCharacterLink(findCharacter('100201')!)!)).toContain('简/【无声无瑕】无声铃鹿');
  expect(decodeURIComponent(supportWikiLink(SUPPORT_BY_ID.get('30028')!)!)).toContain('简/【身后迫近的热浪是动力】北部玄驹');
  const course = findCourse(event.courseId);
  const runners = new Map([['nige' as const, buildRunner({ ...DEFAULT_CONFIG, ...event.environment, tactic: 'nige' })]]);
  const html = renderToStaticMarkup(<CompetitionLineup competition={event} course={course} runners={runners}
    onRank={() => {}} onImportSkills={() => true} />);
  expect(html).toContain('competition-avatars/100201.webp');
  expect(html).toContain('为第 1 卡位添加备选卡');
  expect(html).toContain('切换第 1 卡位主卡');
  expect(html).toContain('在 BWIKI 查看 备选卡');
  expect(html.match(/>一键导入技能试算<\/button>/g)).toHaveLength(3);
  expect(html).toContain('导入联动金技能');
  expect(html.match(/<button[^>]*>重置配卡<\/button>/g)).toHaveLength(3);
  expect(html.match(/<button[^>]*>重置固有<\/button>/g)).toHaveLength(3);
  expect(html.match(/<button[^>]*disabled=""[^>]*>重置配卡<\/button>/g)).toHaveLength(2);
  expect(html.match(/<button[^>]*disabled=""[^>]*>重置固有<\/button>/g)).toHaveLength(2);
  expect(html).toContain('<legend>主要继承固有</legend>');
  expect(html).toContain('<legend>非主要继承固有</legend>');
  expect(html).toContain('aria-label="选择非主要继承固有 4"');
  expect(html).toMatch(/aria-label="主要继承固有 1"><span[^>]+><img class="skill-badge-icon"[^>]+\/><span class="name">愿者上钩\(继承\)<\/span>/);
  expect(html).toContain('aria-label="非主要继承固有 2"');
  expect(html).toMatch(/data-rarity="SSR" aria-hidden="true"><span class="competition-support-crop"><img[^>]*support-cards\/30028\.jpg/);
  for (const id of ['30192', '30044', '30150']) {
    expect(html).toMatch(new RegExp(`data-native-frame="true" aria-hidden="true"><span class="competition-support-crop"><img[^>]*support-cards/${id}\\.framed\\.jpg`));
  }
  expect(html).toContain('support-badges/type-speed.png');
  expect(html).toContain('support-badges/rarity-ssr.png');
  for (const label of ['支援卡金技能', '角色固有及金技能', '剧本金技能', '先走一步！', '巅峰之梦', '兴奋起来了！']) {
    expect(html).toContain(label);
  }
  expect(html).toMatch(/data-skill-assessment="blocked" aria-label="隆尚奇才，/);
  expect(html).toMatch(/data-skill-assessment="blocked" aria-label="将军，/);
  expect(html).toMatch(/data-skill-assessment="synergy" aria-label="巅峰之梦，/);
  expect(html).toMatch(/class="competition-gold-badges"><span[^>]+>\s*<img class="skill-badge-icon"[^>]+\/><span class="name">弧线大师<\/span>/);
  expect(html).not.toContain('>【无声无瑕】无声铃鹿<');
  expect(html).not.toContain('>【身后迫近的热浪是动力】北部玄驹<');
});

test('继承固有按马娘、卡面与技能名称检索并保留卡面归属', () => {
  const byCharacter = searchInheritedUniques('特别周').filter(option => option.card.characterName === '特别周');
  expect(byCharacter.map(option => option.card.id)).toEqual(
    CHARACTERS.filter(card => card.characterName === '特别周').map(card => card.id),
  );
  expect(byCharacter.map(option => option.id)).toContain('900011');
  expect(searchInheritedUniques('特别追梦者').map(option => option.id)).toContain('900011');
  expect(searchInheritedUniques('愿者上钩').map(option => option.id)).toContain('900201');
  expect(new Set(INHERITED_UNIQUES.map(option => option.card.id)).size).toBe(CHARACTERS.length);
});

test('继承固有的旧阵容和重复技能存档加载到六个固定槽位', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([{}, {
    inheritanceIds: ['900201', '100201', '900201', null, '900021', null, '900011'],
  }]) });
  const lineup = readCompetitionLineup(event);
  expect(lineup[0]!.inheritanceIds).toEqual([null, null, null, null, null, null]);
  expect(lineup[1]!.inheritanceIds).toEqual(['900201', null, null, null, '900021', null]);
});

test('缓存和选卡都按角色编号排除同角色协助卡', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([{
    characterId: '100201', tactic: 'senko', supportIds: ['30076', '30029', '30179', '30028', null, null],
  }]) });
  const entrant = readCompetitionLineup(event)[0]!;
  expect(entrant.supportIds).toEqual([null, '30029', null, '30028', null, null]);
  expect(supportConflict(SUPPORT_BY_ID.get('30002')!, entrant, 0)).toBe('character');
  expect(supportConflict(SUPPORT_BY_ID.get('30179')!, entrant, 2)).toBe('deck');
  expect(supportConflict(SUPPORT_BY_ID.get('30179')!, entrant, 1)).toBeUndefined();
  expect(scenarioGoldSkillIds(event, ['10094', '30161'])).toEqual({
    rewards: ['201662', '210291'], withChoices: ['202734', '200461'],
  });
  expect(scenarioGoldSkillIds(event, ['30161'], '100701').withChoices).toEqual(['202031', '200461']);
  expect(scenarioGoldSkillIds({ ...event, scenario: undefined }, ['30160']).withChoices).toEqual([]);
});

test('联动加速技能按添加顺序拆成单带和每次加算的收益', () => {
  const course = findCourse('c10811');
  const base = buildRunner({ ...DEFAULT_CONFIG, tactic: 'nige' });
  const first = skillsForIds(['200532'])[0]!;
  const second = { ...first, id: 'test-start-acceleration' };
  const gate = skillsForIds(['200432'])[0]!;
  const enabled = [first, gate, second];
  const baseline = simulate(course, { ...base, skills: [gate] });
  const alone = simulate(course, { ...base, skills: [first, gate] });
  const full = simulate(course, { ...base, skills: enabled });
  const steps = trialSkillGroups(course, base, enabled, full, new Map());
  const firstStep = steps.get(first.id)!;
  const secondStep = steps.get(second.id)!;
  const scale = full.spurtTargetSpeed / BODY_LENGTH_METERS;
  expect(steps.has(gate.id)).toBe(false);
  expect(firstStep.group).toBe(secondStep.group);
  expect([firstStep.index, secondStep.index]).toEqual([0, 1]);
  expect(firstStep.body).toBeCloseTo((baseline.finishTimeSec - alone.finishTimeSec) * scale, 8);
  expect(secondStep.body).toBeCloseTo((alone.finishTimeSec - full.finishTimeSec) * scale, 8);
  expect(firstStep.body).toBeGreaterThan(secondStep.body);
});

test('起步加速组保留绿技能的发动前提，绿技能与纯回复不进组', () => {
  const course = findCourse('c10811');
  const base = buildRunner({ ...DEFAULT_CONFIG, tactic: 'nige' });
  const [first, groundwork, clockwise, standardDistance, recovery] =
    ['200532', '201601', '200011', '200131', '200381'].map(id => skillsForIds([id])[0]!);
  const enabled = [first!, groundwork!, clockwise!, standardDistance!, recovery!];
  const full = simulate(course, { ...base, skills: enabled });
  const steps = trialSkillGroups(course, base, enabled, full, new Map());
  expect(steps.has(recovery!.id)).toBe(false);
  expect(steps.get(groundwork!.id)?.body).toBeGreaterThan(0);
  expect(steps.get(first!.id)?.group).toBe(steps.get(groundwork!.id)?.group);
  expect(steps.has(clockwise!.id)).toBe(false);
  expect(steps.has(standardDistance!.id)).toBe(false);
  const independently = enabled.filter(skill => skill.id !== groundwork!.id);
  const plainRun = simulate(course, { ...base, skills: independently });
  expect(trialSkillGroups(course, base, independently, plainRun, new Map()).size).toBe(0);
});

test('叉掉主卡后按顺序补上可用备选卡，已移除主卡不回到备选区', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([{
    supportIds: ['30028', '30029'],
    supportAlternatives: [['30179', '30206', '30019']],
  }]) });
  const first = removeMainSupport(readCompetitionLineup(event)[0]!, 0);
  expect(first.supportIds.slice(0, 2)).toEqual(['30206', '30029']);
  expect(first.supportAlternatives[0]).toEqual(['30179', '30019']);
  expect(deckGoldSkillIds(first.supportIds)).toEqual(['201612', '200441']);
  const second = removeMainSupport(first, 0);
  expect(second.supportIds[0]).toBe('30019');
  const empty = removeMainSupport(second, 0);
  expect(empty.supportIds[0]).toBeNull();
  expect(empty.supportAlternatives[0]).toEqual(['30179']);
});

test('阪神 1400 米的巅峰之梦单放为零，搭配可用加速技能时有正收益', () => {
  const course = findCourse(event.courseId);
  const runner = buildRunner({ ...DEFAULT_CONFIG, ...event.environment, tactic: 'nige' });
  const skills = skillsForIds(['210291']);
  const baseline = simulate(course, runner);
  expect(assessCompetitionSkill(course, runner, baseline, skills)).toBe('ineffective');
  const partner = findCompetitionAccelerationPartner(course, runner, skills);
  expect(partner?.bodies).toBeGreaterThan(0);
  expect(partner?.skill.rarity).toMatch(/^(uniqueHeir|normal)$/);
});

test('将军按发动条件与实际加速收益区分三种状态', () => {
  const skills = skillsForIds(['202711']);
  const course = findCourse(event.courseId);
  const runner = buildRunner({ ...DEFAULT_CONFIG, tactic: 'senko' });
  expect(assessCompetitionSkill(course, runner, simulate(course, runner), skills)).toBe('blocked');

  const base = findCourse('c10506');
  const lateCorner = {
    ...base, distance: 2400,
    phaseBounds: { midStart: 400, lateStart: 1100, finalStart: 2000 },
    corners: [{ start: 1730, end: 1770 }],
  };
  const fast = buildRunner({ ...DEFAULT_CONFIG, tactic: 'senko', stats: { ...DEFAULT_CONFIG.stats, speed: 1000, stamina: 1800, power: 1600 } });
  const reference = simulate(lateCorner, fast);
  expect(simulate(lateCorner, { ...fast, skills }).activations.some(x => x.skillId === '202711')).toBe(true);
  expect(assessCompetitionSkill(lateCorner, fast, reference, skills)).toBe('ineffective');

  const sprintCorner = { ...lateCorner, phaseBounds: { ...lateCorner.phaseBounds, lateStart: 1690 } };
  expect(assessCompetitionSkill(sprintCorner, fast, simulate(sprintCorner, fast), skills)).toBe('available');
});

test('协助卡按类型分组且按发布日期倒序，配卡的同一金技能只计一次', () => {
  expect([...new Set(SUPPORT_CARDS.map(card => card.type))]).toEqual(SUPPORT_TYPE_ORDER);
  for (const type of SUPPORT_TYPE_ORDER) {
    const dates = SUPPORT_CARDS.filter(card => card.type === type).map(card => card.release);
    expect(dates.every(date => date !== null && /^\d{4}-\d{2}-\d{2}$/.test(date))).toBe(true);
    expect(dates).toEqual([...dates].sort().reverse());
  }
  expect(deckGoldSkillIds(['30028', null, '30028'])).toEqual(['200331']);
});

test('所有已收录的阵容卡面都有本地图和 BWIKI 详情链接', () => {
  const avatars = import.meta.glob('../src/assets/competition-avatars/*.webp');
  const cards = import.meta.glob('../src/assets/support-cards/*.jpg');
  for (const character of CHARACTERS) {
    expect(avatars).toHaveProperty([`../src/assets/competition-avatars/${character.id}.webp`]);
    expect(competitionCharacterLink(character)).toMatch(/^https:\/\/wiki\.biligame\.com\/umamusume\/%E7%AE%80\/[^?]+$/);
  }
  for (const card of SUPPORT_CARDS) {
    const prefix = `../src/assets/support-cards/${card.id}`;
    expect(cards[`${prefix}.jpg`] ?? cards[`${prefix}.framed.jpg`]).toBeDefined();
    expect(supportWikiLink(card)).toMatch(/^https:\/\/wiki\.biligame\.com\/umamusume\/(%E7%AE%80\/)?%E3%80%90[^?]+$/);
  }
});
