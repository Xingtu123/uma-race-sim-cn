import { afterEach, expect, test, vi } from 'vitest';
import { characterSkillSelection, findCharacter, replaceCharacterSkill } from '../src/lib/characters';
import { batchEntryFrom, readBatchLibrary, readSavedBatchRace, writeBatchLibrary, writeSavedBatchRace } from '../src/lib/savedConfig';

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  return values;
}

afterEach(() => vi.unstubAllGlobals());

test('配置库保存独立副本，载入后编辑、删除收藏都不改变原比赛', () => {
  storage();
  const setup = readSavedBatchRace();
  const character = findCharacter('102001')!;
  const original = setup.entries[0]!;
  const entry = { ...original, ...characterSkillSelection(character, original)!, characterId: character.id,
    trainer: '小林', rating: 'UE3' };
  writeSavedBatchRace(setup);
  writeBatchLibrary([{ name: '短距离', entry }]);
  const saved = readBatchLibrary()[0]!;
  expect(saved).toEqual({ name: '短距离', entry });
  const copy = batchEntryFrom(saved.entry);
  expect(copy.stats).not.toBe(saved.entry.stats);
  expect(copy.skillIds).not.toBe(saved.entry.skillIds);
  writeBatchLibrary([]);
  expect(readBatchLibrary()).toEqual([]);
  expect(readSavedBatchRace()).toEqual(setup);
});

test('训练员和字母评级随配置复制、保存，支持带数字的评级和留空', () => {
  storage();
  const initial = readSavedBatchRace();
  const first = { ...initial.entries[0]!, trainer: '小林', rating: 'UE' };
  const copy = batchEntryFrom(first);
  expect(copy).toMatchObject({ trainer: '小林', rating: 'UE' });
  const entries = [first, { ...copy, trainer: undefined, rating: 'UF5' }, initial.entries[1]!];
  writeSavedBatchRace({ ...initial, entries });
  expect(readSavedBatchRace().entries).toEqual(entries);
});

test('保存全部参赛配置与进化路线，恢复时独立于赛道模拟缓存', () => {
  const values = storage();
  const simulatorKey = 'uma-race-sim:config:v1';
  values.set(simulatorKey, JSON.stringify({ config: { courseId: 'c10811', stats: { speed: 1710 } } }));
  const initial = readSavedBatchRace();
  expect(initial.environment.courseId).toBe('c10811');
  expect(initial.entries[0]?.stats.speed).toBe(1710);

  const character = findCharacter('102001')!;
  const gold = character.gold.find(skill => skill.evolutions.length > 0)!;
  const selected = characterSkillSelection(character, initial.entries[1]!)!;
  const evolved = replaceCharacterSkill(gold, gold.evolutions[0]!, selected)!;
  const setup = {
    ...initial,
    environment: { ...initial.environment, groundCondition: 2, weather: 3, season: 4 } as const,
    entries: [initial.entries[0]!, { ...initial.entries[1]!, ...evolved, characterId: character.id }],
    active: 1,
    fieldSize: 12,
    npcProfile: 'practice' as const,
    trials: 500,
    fixedSeed: 0,
  };
  writeSavedBatchRace(setup);
  values.set(simulatorKey, JSON.stringify({ config: { stats: { speed: 800 } } }));
  expect(readSavedBatchRace()).toEqual(setup);
});

test('空阵容和自动随机种子在重新进入时保留', () => {
  storage();
  const setup = { ...readSavedBatchRace(), entries: [], fieldSize: 2, fixedSeed: undefined };
  writeSavedBatchRace(setup);
  expect(readSavedBatchRace()).toEqual(setup);
});

test('忽略旧的 NPC 跑法适性，保留 NPC 跑法和自选马跑法适性', () => {
  storage();
  const setup = readSavedBatchRace();
  setup.npcTactics[0] = 'sashi';
  const legacy = { ...setup, entries: [{ ...setup.entries[0]!, tacticAptitude: 'S' as const }], npcGrades: ['G'] };
  writeSavedBatchRace(legacy);
  const restored = readSavedBatchRace();
  expect(restored).not.toHaveProperty('npcGrades');
  expect(restored.npcTactics[0]).toBe('sashi');
  expect(restored.entries[0]?.tacticAptitude).toBe('S');
});
