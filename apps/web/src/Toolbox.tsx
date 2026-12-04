import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import { App } from './App';
import { CompetitionPreview } from './CompetitionPreview';
import './toolbox.css';

interface Tool {
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly Component: ComponentType;
}

const HOME = '#/';
const raceSimulator: Tool = {
  href: '#/tools/race-sim',
  title: '赛道模拟器',
  description: '选择赛道、跑法和技能，查看发动位置、速度与体力曲线，比较技能的马身收益。',
  Component: App,
};
const tools: readonly Tool[] = [raceSimulator, {
  href: '#/tools/competition',
  title: '大赛预览',
  description: '查看本期赛道和四跑法技能排行，搭配出战阵容与协助卡。',
  Component: CompetitionPreview,
}];

function subscribeToHash(notify: () => void): () => void {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
}

function Home(): JSX.Element {
  return (
    <div className="toolbox-home">
      <section className="toolbox-hero" aria-labelledby="toolbox-title">
        <div className="toolbox-hero-copy">
          <p className="toolbox-edition">简中服</p>
          <h1 id="toolbox-title">赛马娘工具箱</h1>
          <p>选赛道，试技能，看体力和马身收益。</p>
          <a className="toolbox-launch" href={raceSimulator.href}>
            打开赛道模拟器 <span aria-hidden="true">→</span>
          </a>
        </div>
      </section>

      <section className="toolbox-directory" aria-labelledby="tool-directory-title">
        <h2 id="tool-directory-title">工具</h2>
        <ul className="toolbox-list">
          {tools.map(tool => (
            <li key={tool.href}>
              <a className="toolbox-tile" href={tool.href}>
                <span className="toolbox-track-mark" aria-hidden="true" />
                <div>
                  <h3>{tool.title}</h3>
                  <p>{tool.description}</p>
                </div>
                <span className="toolbox-tile-arrow" aria-hidden="true">→</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function Toolbox(): JSX.Element {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => HOME);
  const activeTool = tools.find(tool => tool.href === hash);
  const mainRef = useRef<HTMLElement>(null);
  const previousTool = useRef(activeTool);

  useEffect(() => {
    document.title = activeTool === undefined ? '赛马娘工具箱' : `${activeTool.title} · 赛马娘工具箱`;
    if (previousTool.current !== activeTool) {
      previousTool.current = activeTool;
      window.scrollTo(0, 0);
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [activeTool]);

  return (
    <>
      <header className="toolbox-bar">
        <div className="toolbox-bar-inner">
          <a className="toolbox-brand" href={HOME}>
            <span className="toolbox-track-mark" aria-hidden="true" />
            赛马娘工具箱
          </a>
          {activeTool !== undefined && (
            <nav aria-label="工具导航">
              <a className="toolbox-back" href={HOME}><span aria-hidden="true">←</span> 返回主页</a>
            </nav>
          )}
        </div>
      </header>
      <main ref={mainRef} tabIndex={-1} className="toolbox-main">
        {activeTool === undefined ? <Home /> : <activeTool.Component />}
      </main>
    </>
  );
}
