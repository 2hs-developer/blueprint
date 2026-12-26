import { localDateOf } from '@blueprint/core';
import { AppError } from '../account/errors.js';
import type { TodayClock } from '../today/model.js';
import type { SyncNotice } from './changes.js';

export interface OfflineStatus {
  /** False when the device says so, or when the last request got no answer. */
  online: boolean;
  /** When the data on screen was saved; null while it comes from the server. */
  showing_saved_from: string | null;
  /** Changes on this device that the server does not have yet. */
  waiting: number;
  sync: 'idle' | 'syncing' | 'done' | 'failed';
  /** Why the last sync stopped, in words for the screen. */
  sync_error: string | null;
  /** Conflicts and refusals the person has not answered yet. */
  notices: SyncNotice[];
  /** Goes up when plans on this device changed: read the plan again then. */
  data_version: number;
}

function savedTime(savedAt: string, clock: Pick<TodayClock, 'today' | 'utcOffsetMinutes'>): string {
  const date = localDateOf(savedAt, clock.utcOffsetMinutes);
  const time = new Date(Date.parse(savedAt) + clock.utcOffsetMinutes * 60_000)
    .toISOString()
    .slice(11, 16);
  if (date === clock.today) return time;
  const [, month, day] = date.split('-').map(Number);
  return `${month}월 ${day}일 ${time}`;
}

/** The badge of the home and the board, or null when there is nothing to say. */
export function describeOfflineStatus(
  status: OfflineStatus,
  clock: Pick<TodayClock, 'today' | 'utcOffsetMinutes'>,
): string | null {
  const parts: string[] = [];
  if (!status.online) parts.push('오프라인');
  if (status.showing_saved_from !== null) {
    parts.push(`마지막 동기화 ${savedTime(status.showing_saved_from, clock)}`);
  }
  if (status.sync === 'syncing') parts.push('동기화 중');
  else if (status.waiting > 0) parts.push(`동기화 대기 ${status.waiting}개`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

export interface NoticeText {
  message: string;
  /** Label of `resolveNotice(id, 'switch')`; null when there is no other choice. */
  switch_label: string | null;
}

export function describeNotice(notice: SyncNotice): NoticeText {
  switch (notice.kind) {
    case 'replaced_other':
      return {
        message: `'${notice.change.title}' 목표를 다른 곳에서도 ${notice.other_pct}%로 바꿨어요. 더 나중에 바꾼 ${notice.change.target_pct}%로 저장했어요.`,
        switch_label: `${notice.other_pct}%로 바꾸기`,
      };
    case 'kept_other':
      return {
        message: `'${notice.change.title}' 목표를 다른 곳에서 ${notice.other_pct}%로 바꿔서 그대로 뒀어요. 이 기기에서 바꾼 ${notice.change.target_pct}%는 저장하지 않았어요.`,
        switch_label: `${notice.change.target_pct}%로 바꾸기`,
      };
    case 'refused': {
      const { title } = notice.change;
      if (notice.reason === 'goal_gone') {
        return {
          message: `'${title}' 목표를 찾을 수 없어서 바꾼 내용을 저장하지 못했어요. 이미 지워졌을 수 있어요.`,
          switch_label: null,
        };
      }
      return {
        message:
          notice.reason === 'goal_changed'
            ? `'${title}' 목표의 설정이 달라져서 바꾼 내용을 저장하지 못했어요. 목표를 확인해 주세요.`
            : `'${title}' 목표에서 바꾼 내용을 여러 번 보냈지만 저장하지 못했어요.`,
        switch_label: '다시 보내기',
      };
    }
    case 'damaged':
      return {
        message:
          '이 기기에 담아 둔 변경 일부를 읽지 못해서 저장하지 못했어요. 최근에 바꾼 목표를 확인해 주세요.',
        switch_label: null,
      };
  }
}

/** Ask with this before logging out while `waiting > 0`: logging out drops them. */
export function describeLogoutLoss(waiting: number): string | null {
  return waiting > 0
    ? `아직 저장하지 못한 변경이 ${waiting}개 있어요. 지금 로그아웃하면 사라져요.`
    : null;
}

export type OnlineOnlyAction = 'create_plan' | 'edit_plan';

export const ONLINE_ONLY_MESSAGES: Record<OnlineOnlyAction, string> = {
  create_plan: '새 계획은 인터넷에 연결되어 있을 때 만들 수 있어요. 적은 내용은 그대로 있어요.',
  edit_plan:
    '목표를 더하거나 고치는 일은 인터넷에 연결되어 있을 때 할 수 있어요. 완료와 진행률은 지금도 바꿀 수 있어요.',
};

/** Call before an action that works only with a connection. */
export function requireOnline(
  status: Pick<OfflineStatus, 'online'>,
  action: OnlineOnlyAction,
): void {
  if (!status.online) throw new AppError('offline', ONLINE_ONLY_MESSAGES[action]);
}
