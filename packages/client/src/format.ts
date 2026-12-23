/** "방금 전", "5분 전", "2시간 전", "3일 전", then a date. */
export function formatRelativeTime(iso: string | null, now: string | Date): string {
  if (!iso) return '아직 사용 안 함';
  const then = new Date(iso).getTime();
  const current = (typeof now === 'string' ? new Date(now) : now).getTime();
  const minutes = Math.floor((current - then) / 60_000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}일 전`;
  const date = new Date(iso);
  return `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}`;
}

export function describeScopes(scopes: readonly string[]): string {
  const read = scopes.includes('read');
  const write = scopes.includes('write');
  if (read && write) return '읽기·쓰기';
  if (write) return '쓰기';
  return '읽기 전용';
}
