import { sessionDuration } from './actions.mjs';
import { calculateActualHourly } from './estimate.mjs';

export function getOrderHourlyPerformance(order, sessions) {
  if (!order?.estimate) return { actual: null, reason: '見積なし' };

  const completed = sessions.filter((session) => session.orderId === order.id && session.status === 'completed');
  if (completed.some((session) =>
    (session.staffHelp && !session.assistanceSegments?.length) ||
    session.assistanceSegments?.some((segment) => segment.endedAt == null)
  )) return { actual: null, reason: '職員補助時間が不明' };

  const { input, settings, result } = order.estimate;
  const phaseKeys = input.kind === 'plate-only' ? ['plateMinutes'] : ['adjustmentMinutes', 'printMinutes', 'pressMinutes'];
  const phaseWork = (completed.length === 0 || completed.some((session) => !session.phaseMinutes) ? phaseKeys : [])
    .filter((key) => input[key] != null && input[key] !== '')
    .map((key) => ({ minutes: Number(input[key]), staffCount: Number(input.workers ?? settings.workers) }));
  const actual = calculateActualHourly({
    grossProfitYen: result.grossProfit,
    work: [...completed.map((session) => ({ minutes: sessionDuration(session) / 60000, staffCount: session.people })), ...phaseWork],
    assistance: completed.flatMap((session) => (session.assistanceSegments || []).map((segment) => ({ minutes: (segment.endedAt - segment.startedAt) / 60000, people: segment.people }))),
    targetHourlyYen: settings.targetHourlyYen,
  });
  return { actual, reason: actual.met == null ? '作業時間なし' : null };
}
