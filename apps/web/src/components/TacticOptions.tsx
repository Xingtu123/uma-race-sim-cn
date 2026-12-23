import { aptitudeIndex, RUNAWAY_APTITUDE_DURATION_MOD } from '@uma-race-sim/engine';
import { APTITUDES } from '../lib/sim';

export const tacticHint = '按跑法适性修正比赛智力。大逃沿用逃马适性。';
export function TacticOptions() {
  return <>{APTITUDES.map(level => <option key={level} value={level}>
    {level + '（智力 ×' + RUNAWAY_APTITUDE_DURATION_MOD[aptitudeIndex(level)] + '）'}
  </option>)}</>;
}
