import type { Course } from '@uma-race-sim/engine';
import { ROTATION_LABEL, SEASON_LABEL, WEATHER_LABEL, GROUND_LABEL, type UiConfig } from '../lib/sim';

export function CourseInfo({ course, environment }: {
  course: Course; environment: Pick<UiConfig,'season' | 'weather' | 'groundCondition'>;
}) {
  const distance = { short: '短距离', mile: '英里', mid: '中距离', long: '长距离' };
  return <p className="note local-course-info">{[
    course.rotation ? ROTATION_LABEL[course.rotation] : '直线赛道（无回转）',
    course.distanceType && distance[course.distanceType],
    course.surface === 'turf' ? '草地' : '泥地',
    course.distance + ' 米（' + (course.distance % 400 === 0 ? '标准距离' : '非标准距离') + '）',
    '季节 ' + SEASON_LABEL[environment.season], '天气 ' + WEATHER_LABEL[environment.weather],
    '场地状态 ' + GROUND_LABEL[environment.groundCondition],
  ].filter(Boolean).join(' · ')}</p>;
}
