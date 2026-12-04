import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ConfigPanel } from '../src/components/ConfigPanel';
import { availableTactic, findCharacter } from '../src/lib/characters';
import { readSavedConfig } from '../src/lib/savedConfig';
import { DEFAULT_CONFIG } from '../src/lib/sim';

const CHRISTMAS_PALMER = '106402';
const SEIUN_SKY = '102001';

afterEach(() => vi.unstubAllGlobals());

describe('按角色限制大逃跑法', () => {
  test.each([undefined, CHRISTMAS_PALMER])('未选角色或选了支持大逃的卡面 %s，可选择大逃', characterId => {
    const html = renderToStaticMarkup(
      <ConfigPanel config={{ ...DEFAULT_CONFIG, characterId }} onChange={() => {}} onCharacterSelect={() => true} />,
    );
    expect(html).toContain('<option value="oonige">大逃</option>');
    expect(availableTactic('oonige', characterId)).toBe('oonige');
  });

  test('只能普通领跑的卡面禁用大逃选项，已选的大逃回退到逃马', () => {
    expect(findCharacter(SEIUN_SKY)).toBeDefined();
    const html = renderToStaticMarkup(
      <ConfigPanel config={{ ...DEFAULT_CONFIG, characterId: SEIUN_SKY }} onChange={() => {}} onCharacterSelect={() => true} />,
    );
    expect(html).toContain('<option value="oonige" disabled="">大逃（当前角色不可用）</option>');
    expect(availableTactic('oonige', SEIUN_SKY)).toBe('nige');
    expect(availableTactic('senko', SEIUN_SKY)).toBe('senko');
  });

  test('恢复旧缓存时回退不可用跑法，保留争位设置', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({
      config: { characterId: SEIUN_SKY, tactic: 'oonige', runawayCompetition: 'normal' },
    }) });
    expect(readSavedConfig().config).toMatchObject({
      characterId: SEIUN_SKY, tactic: 'nige', runawayCompetition: 'normal',
    });
  });
});
