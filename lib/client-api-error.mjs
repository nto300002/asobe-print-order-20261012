export async function readApiResponse(response, operation) {
  try { return await response.json(); }
  catch {
    throw new Error(response.status >= 500
      ? `${operation}中にサーバーで問題が発生しました。時間をおいて再試行してください。`
      : `${operation}中に正しい応答を受け取れませんでした。画面を更新してください。`);
  }
}

export function networkError(error, operation) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return `${operation}が時間内に完了しませんでした。画面を更新して結果を確認してください。`;
  if (error instanceof TypeError) return `${operation}中に通信できませんでした。接続を確認してください。`;
  return error instanceof Error ? error.message : `${operation}できませんでした。`;
}
