import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { Toolbox } from '../src/Toolbox';
import { App } from '../src/App';

vi.mock('../src/components/TrackBar', () => ({ TrackBar: () => null }));

test('打开训练员指南默认显示主页和四个工具入口', () => {
  const html = renderToStaticMarkup(<Toolbox />);
  expect(html).toContain('<h1 id="toolbox-title">训练员指南</h1>');
  expect(html).toContain('href="#/tools/race-sim"');
  expect(html).toContain('href="#/tools/carat-planner"');
  expect(html).toContain('href="#/tools/competition"');
  expect(html).toContain('<h3>赛道模拟</h3>');
  expect(html).toContain('<h3>萝卜计算</h3>');
  expect(html).toContain('打开赛道模拟');
  expect(html).not.toMatch(/赛道模拟器|萝卜计算器/);
  expect(html).toContain('href="#/tools/batch-race"');
  expect(html).toContain('<h3>比赛模拟</h3>');
  expect(html).not.toContain('#/tools/gallery');
  expect(html).not.toContain('马娘美图');
  expect(html).not.toContain('重置配置');
});

test('独立赛道模拟给逃马显示领跑者选点，其他跑法显示限制', () => {
  let tactic = 'nige';
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ config: { tactic, courseId: 'c10811', skillIds: ['201271'] } }),
  });
  try {
    const nige = renderToStaticMarkup(<App />);
    expect(nige).toContain('领跑者 手动发动米数');
    tactic = 'senko';
    const senko = renderToStaticMarkup(<App />);
    expect(senko).not.toContain('领跑者 手动发动米数');
    expect(senko).toMatch(/不生效<span class="meta"> · 需[^<]*逃马/);
  } finally {
    vi.unstubAllGlobals();
  }
});

test.each([['201601', '打基础'], ['201602', '磐石之势']])('1000 米发动的领跑者与起步加速 %s 分开显示', (id, name) => {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({
      config: { tactic: 'nige', courseId: 'c10811', skillIds: ['200532', id, '200011', '200131', '201271'] },
      chosenPositions: { [id]: 0, '201271': 1000 },
    }),
  });
  try {
    const html = renderToStaticMarkup(<App />);
    const rows = html.match(/<tr\b[^>]*>.*?<\/tr>/g) ?? [];
    const skillRow = (skill: string) => rows.find(row => row.includes(`aria-label="关闭 ${skill}"`)) ?? '';
    expect(skillRow('抢先')).toContain('ablation-linked-row');
    expect(skillRow(name)).toContain('ablation-linked-row');
    expect(skillRow('领跑者')).toMatch(/1000(?:\.\d+)?m/);
    expect(skillRow('领跑者').includes('ablation-linked-row')).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
