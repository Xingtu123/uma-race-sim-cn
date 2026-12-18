import { useEffect, useRef, useSyncExternalStore } from 'react';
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
  title: '赛道模拟器',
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
  href: '#/tools/carat-planner', title: '萝卜计算器',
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
            打开赛道模拟器 <span aria-hidden="true">→</span>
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

export function Toolbox(): JSX.Element {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => HOME);
  const competitionPrefix = `${COMPETITION_HREF}/`;
  const eventId = hash.startsWith(competitionPrefix) ? hash.slice(competitionPrefix.length) : undefined;
  const activeTool = eventId === undefined ? tools.find(tool => tool.href === hash) : competitionPreview;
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
          {activeTool !== undefined && (
            <nav aria-label="工具导航">
              <a className="toolbox-back" href={HOME}><span aria-hidden="true">←</span> 返回主页</a>
            </nav>
          )}
        </div>
      </header>
      <main ref={mainRef} tabIndex={-1} className={activeTool === undefined ? 'toolbox-main toolbox-main--home' : 'toolbox-main'}>
        {activeTool === undefined ? <Home /> :
          activeTool === competitionPreview ? <CompetitionPreview eventId={eventId} /> : <activeTool.Component />}
      </main>
    </>
  );
}
