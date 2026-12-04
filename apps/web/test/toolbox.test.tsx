import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Toolbox } from '../src/Toolbox';

test('打开工具箱默认显示主页和赛道模拟器入口', () => {
  const html = renderToStaticMarkup(<Toolbox />);
  expect(html).toContain('<h1 id="toolbox-title">赛马娘工具箱</h1>');
  expect(html).toContain('href="#/tools/race-sim"');
  expect(html).toContain('<h3>赛道模拟器</h3>');
  expect(html).not.toContain('重置配置');
});
