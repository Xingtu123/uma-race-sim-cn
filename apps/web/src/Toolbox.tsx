import { toggleTheme, useDarkTheme } from './lib/theme';
import './mode.css';
import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import type { ComponentType } from 'react';
import { App } from './App';
import { BatchRace } from './BatchRace';
import { CaratPlanner } from './CaratPlanner';
import { CompetitionPreview } from './CompetitionPreview';
import { COMPETITION_HREF } from './lib/competition';
import banner from './assets/trainer-guide/banner.webp';
import emblem from './assets/trainer-guide/emblem.webp';
import courseIllustration from './assets/trainer-guide/course.webp';
import competitionIllustration from './assets/trainer-guide/competition.webp';
import raceIllustration from './assets/trainer-guide/race.webp';
import caratIllustration from './assets/trainer-guide/carat.webp';
import './toolbox.css';

interface Tool {
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly illustration: string;
  readonly theme: 'course' | 'competition' | 'race' | 'carat';
  readonly Component: ComponentType;
}

const HOME = '#/';
const SITE_TITLE = '训练员指南';
const raceSimulator: Tool = {
  href: '#/tools/race-sim',
  title: '赛道模拟',
  description: '查看发动位置、速度与马身收益',
  illustration: courseIllustration,
  theme: 'course',
  Component: App,
};
const competitionPreview: Tool = {
  href: COMPETITION_HREF,
  title: '大赛预览',
  description: '查看赛道、技能排行和阵容配卡',
  illustration: competitionIllustration,
  theme: 'competition',
  Component: CompetitionPreview,
};
const tools: readonly Tool[] = [raceSimulator, competitionPreview, {
  href: '#/tools/batch-race', title: '比赛模拟',
  description: '批量模拟比赛与胜率',
  illustration: raceIllustration,
  theme: 'race',
  Component: BatchRace,
}, {
  href: '#/tools/carat-planner', title: '萝卜计算',
  description: '规划卡池、抽卡和萝卜预算',
  illustration: caratIllustration,
  theme: 'carat',
  Component: CaratPlanner,
}];

function subscribeToHash(notify: () => void): () => void {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
}

function Home(): JSX.Element {
  return (
    <div className="toolbox-home">
      <section className="toolbox-hero" aria-labelledby="toolbox-title">
        <img className="toolbox-hero-art" src={banner} alt="赛道旁的西野花和青云天空" width="911" height="453" />
        <div className="toolbox-hero-copy">
          <h1 id="toolbox-title">{SITE_TITLE}</h1>
          <p>选赛道、试技能、配阵容、算萝卜</p>
          <a className="toolbox-launch" href={raceSimulator.href}>
            打开赛道模拟 <span aria-hidden="true">→</span>
          </a>
        </div>
      </section>

      <section className="toolbox-directory" aria-labelledby="tool-directory-title">
        <h2 id="tool-directory-title">工具</h2>
        <ul className="toolbox-list">
          {tools.map(tool => (
            <li key={tool.href}>
              <a className={`toolbox-tile toolbox-tile--${tool.theme}`} href={tool.href}>
                <img className="toolbox-tile-art" src={tool.illustration} alt="" />
                <div className="toolbox-tile-copy">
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

function ThemeToggle() {
  const dark = useDarkTheme();
  const label = dark ? '切换到明亮模式' : '切换到黑夜模式';
  return <button type="button" className="theme-toggle" onClick={toggleTheme} title={label} aria-label={label}>
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {dark ? <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5" />
      </> : <path d="M20.8 14.2A9 9 0 0 1 9.8 3.2a9 9 0 1 0 11 11Z" />}
    </svg>
  </button>;
}

function ModeToggle() {
  const [active, setActive] = useState(() => {
    try { return localStorage.getItem('uma-race-sim:text-only') === '1'; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('text-only', active);
    try { localStorage.setItem('uma-race-sim:text-only', active ? '1' : '0'); } catch { /* 只在当前页生效 */ }
    const frame = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return <button type="button" className="mode-toggle" title={active ? "恢复图片和图表" : "隐藏各页面图片和图表，仅显示文字"} aria-pressed={active} onClick={() => setActive(!active)}>
    {active ? '退出摸鱼模式' : '摸鱼模式'}
  </button>;
}

export function Toolbox(): JSX.Element {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => HOME);
  const competitionPrefix = `${COMPETITION_HREF}/`;
  const eventId = hash.startsWith(competitionPrefix) ? hash.slice(competitionPrefix.length) : undefined;
  const activeTool = eventId === undefined ? tools.find(tool => tool.href === hash) : competitionPreview;
  const [keepBatch, setKeepBatch] = useState(false);
  const showingBatch = activeTool?.Component === BatchRace;
  const mainRef = useRef<HTMLElement>(null);
  const previousHash = useRef(hash);

  useEffect(() => {
    document.title = activeTool === undefined ? SITE_TITLE : `${activeTool.title} · ${SITE_TITLE}`;
    if (previousHash.current !== hash) {
      previousHash.current = hash;
      window.scrollTo(0, 0);
      mainRef.current?.focus({ preventScroll: true });
    }
  }, [activeTool, hash]);

  return (
    <>
      <header className={activeTool === undefined ? 'toolbox-bar toolbox-bar--home' : 'toolbox-bar'}>
        <div className="toolbox-bar-inner">
          <a className="toolbox-brand" href={HOME}>
            <img className="toolbox-emblem" src={emblem} width="81" height="65" alt="" />
            {SITE_TITLE}
          </a>
          <div className="toolbox-modes"><ModeToggle /><ThemeToggle /></div>
          {activeTool !== undefined && (
            <nav aria-label="工具导航">
              <a className="toolbox-back" href={HOME}><span aria-hidden="true">←</span> 返回主页</a>
            </nav>
          )}
        </div>
      </header>
      <main ref={mainRef} tabIndex={-1} className={activeTool === undefined ? 'toolbox-main toolbox-main--home' : 'toolbox-main'}>
        {(showingBatch || keepBatch) && <BatchRace visible={showingBatch} onStarted={() => setKeepBatch(true)} />}
        {showingBatch ? null : activeTool === undefined ? <Home /> :
          activeTool === competitionPreview ? <CompetitionPreview eventId={eventId} /> : <activeTool.Component />}
      </main>
    </>
  );
}
