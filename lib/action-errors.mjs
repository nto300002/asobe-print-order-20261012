export class ActionValidationError extends Error {}

export function actionErrorResponse(error) {
  if (error instanceof ActionValidationError) {
    return Response.json({ error: error.message }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  console.error('Order save failed', error);
  return Response.json({ error: '保存できませんでした。時間をおいて再試行してください' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
}
