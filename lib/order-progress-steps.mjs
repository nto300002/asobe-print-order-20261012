import { workStatusForOrder } from './actions.mjs';

export const PROGRESS_STEPS = [
  { number: 1, label: '未着手' },
  { number: 2, label: '着手中/中断' },
  { number: 3, label: '作業完了/実績未確認' },
  { number: 4, label: '作業完了/実績確認済' },
];

export function formatProgressStatus(workStatus) {
  if (workStatus === '完了') return '作業完了';
  return workStatus || '未着手';
}

export function getOrderReviewStatus(state, order) {
  if (!state || !order) return null;
  const workStatus = workStatusForOrder(state, order.id);
  if (workStatus !== '完了') return null;
  const completedSessions = (state.sessions || []).filter(
    (session) => session.orderId === order.id && session.status === 'completed',
  );
  if (completedSessions.length > 0 && completedSessions.every((session) => Boolean(session.reviewedAt))) {
    return '実績確認済';
  }
  return '実績未確認';
}

export function getOrderProgressSteps(workStatus, reviewStatus) {
  let currentStep = 1;
  let currentLabel = '未着手';
  if (workStatus === '完了' && reviewStatus === '実績確認済') {
    currentStep = 4;
    currentLabel = '作業完了/実績確認済';
  } else if (workStatus === '完了') {
    currentStep = 3;
    currentLabel = '作業完了/実績未確認';
  } else if (workStatus === '着手中' || workStatus === '中断') {
    currentStep = 2;
    currentLabel = workStatus;
  }

  const steps = PROGRESS_STEPS.map((step) => ({
    ...step,
    state:
      currentStep === 4
        ? 'done'
        : step.number < currentStep
          ? 'done'
          : step.number === currentStep
            ? 'active'
            : 'pending',
  }));

  return {
    currentStep,
    totalSteps: PROGRESS_STEPS.length,
    currentLabel,
    steps,
  };
}
