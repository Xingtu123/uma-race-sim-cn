import { analyzeSkillTrial, type SkillTrialAnalysisInput } from './skillTrialAnalysis';

self.addEventListener('message', (event: MessageEvent<SkillTrialAnalysisInput>) => {
  self.postMessage(analyzeSkillTrial(event.data));
});
