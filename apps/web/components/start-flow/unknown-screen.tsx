import { COPY, ERROR_MESSAGES, START_COPY } from '@blueprint/client';
import { isOnline } from '../../lib/offline';
import { ButtonArea, MainButton, Screen, Text, TextButton, Title } from '../start';

/**
 * What this person has could not be read. That is not the same as having
 * nothing: a plan that is waiting must not be hidden behind an empty page.
 */
export function UnknownScreen({ onRetry, onClose }: { onRetry(): void; onClose?(): void }) {
  return (
    <Screen
      buttons={
        <ButtonArea endsWithText={onClose !== undefined}>
          <MainButton onClick={onRetry}>{START_COPY.common.retry}</MainButton>
          {onClose ? (
            <TextButton quiet onClick={onClose}>
              {START_COPY.common.close}
            </TextButton>
          ) : null}
        </ButtonArea>
      }
    >
      <div className="st-title-row">
        <Title>{START_COPY.common.loadFailed}</Title>
      </div>
      <Text tone="muted" top={4} role="status">
        {isOnline() ? ERROR_MESSAGES.unknown : COPY.common.loadFailedHelp}
      </Text>
    </Screen>
  );
}
