import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SkillEffect } from '@uma-race-sim/engine';
import {
  RARITY_LABEL, describeCondition, describeEffects, describePrereq, describeRestriction, describeUndetermined,
  precisionDetail, precisionLabel, rarityGroup,
  type SkillEntry,
} from '../lib/sim';
import presentation from '../../../../data/skill-presentation.json';

const icons = import.meta.glob('../assets/skill-icons/*.png', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const details = presentation as Record<string, {
  icon?: number;
  description?: string;
  condition?: string;
  server?: 'cn' | 'reference';
  traditional?: boolean;
}>;

function effectIcon(effect: SkillEffect): [string, string] {
  switch (effect.type) {
    case 'targetSpeed': return ['≫', '目标速度'];
    case 'currentSpeed': return ['➜', '即时速度'];
    case 'acceleration': return ['↑', '加速度'];
    case 'lastSpurtExtension': return ['⚑', '末脚延展'];
    case 'gateDelayMultiplier': case 'gateDelayFixed': return ['⚑', '出闸'];
    case 'laneSpeed': case 'laneTarget': return ['↔', '走位'];
    case 'passive': return ['◆', '被动属性'];
    case 'heal': return effect.value >= 0 ? ['♥', '体力回复'] : ['−', '体力消耗'];
    case 'unsupported': return ['◇', effect.label];
  }
}

interface Props {
  skill: SkillEntry;
  name?: string;
  variants?: readonly SkillEntry[];
  onActivate?: () => void;
  expanded?: boolean;
  assessment?: { tone: string; label: string };
}

export function SkillBadge({ skill, name = skill.name, variants = [skill], onActivate, expanded, assessment }: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLSpanElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const detail = details[skill.id.replace(/-b\d+$/, '')];
  const icon = icons[`../assets/skill-icons/${detail?.icon}.png`];
  const rarity = rarityGroup(skill.rarity);
  const effect = skill.effects.find(item => item.type !== 'unsupported') ?? skill.effects[0];
  const [glyph, category] = effect === undefined ? ['◇', '技能'] : effectIcon(effect);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current!;
    const panel = popup.current!;
    const place = (): void => {
      const rect = anchor.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const below = rect.bottom + 7;
      const top = below + height <= window.innerHeight - 8 ? below : rect.top - height - 7;
      panel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  return (
    <>
      <span
        ref={trigger}
        className={`skill-badge skill-badge--${rarity}`}
        data-skill-assessment={assessment?.tone}
        aria-label={assessment === undefined ? undefined : `${name}，${assessment.label}`}
        tabIndex={0}
        role={onActivate ? 'button' : undefined}
        aria-expanded={expanded}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={onActivate === undefined ? undefined : event => {
          event.stopPropagation();
          onActivate();
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') setOpen(false);
          if (onActivate && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            onActivate();
          }
        }}
      >
        {icon ? <img className="skill-badge-icon" src={icon} alt="" /> : (
          <span className={`skill-badge-icon skill-effect-icon skill-effect-icon--${effect?.type ?? 'other'}`} role="img" aria-label={category}>{glyph}</span>
        )}
        <span className="name">{name}</span>
      </span>
      {open && createPortal(
        <div ref={popup} id={tooltipId} className="skill-tooltip" role="tooltip">
          <strong>{name}</strong>
          {assessment !== undefined && <div className="skill-tooltip-meta">{assessment.label}</div>}
          <div className="skill-tooltip-meta">{RARITY_LABEL[rarity]} · {category}</div>
          {detail?.description && <p>{detail.traditional && <b>繁中资料描述 </b>}{detail.description}</p>}
          {detail?.condition && <p><b>{detail.server === 'cn' ? '简中服触发条件' : '资料触发条件'}</b> {detail.condition}</p>}
          {variants.flatMap(v => v.alternatives ?? [v]).map((variant, index) => {
            const restriction = describeRestriction(variant);
            const prerequisite = describePrereq(variant);
            const undetermined = describeUndetermined(variant);
            return (
              <div className="skill-tooltip-model" key={variant.id}>
                <b>{skill.alternatives ? `择一生效 · 判定 ${index + 1}` : variants.length > 1 ? `第 ${index + 1} 段模拟` : '模拟效果'}</b>
                <div>{describeCondition(variant.condition)} · {describeEffects(variant) || '无可计算效果'}</div>
                <div>{precisionLabel(variant)}。{precisionDetail(variant)}</div>
                {restriction && <div>适用条件 {restriction}</div>}
                {prerequisite && <div>发动前提 {prerequisite}</div>}
                {undetermined && <div>临场条件 {undetermined}</div>}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
