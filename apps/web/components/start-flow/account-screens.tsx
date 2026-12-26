'use client';

import {
  START_COPY,
  isValidEmail,
  isValidPassword,
  mailboxOf,
  toAppError,
  TERMS_VERSION,
  type AccountApi,
  type SocialProblem,
  type SocialProvider,
} from '@blueprint/client';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { isOnline } from '../../lib/offline';
import { PROVIDERS } from '../../lib/start-flow';
import {
  ButtonArea,
  ErrorText,
  MainButton,
  OrLine,
  PasswordField,
  ProviderButton,
  RoundPicture,
  Screen,
  Sheet,
  SmallAction,
  Text,
  TextButton,
  TextField,
  Title,
  TopRow,
  WrittenBox,
} from '../start';
import { Agreement, LegalText, NOT_AGREED, type LegalName } from './agreement';

const { join, mailJoin, login, mailLogin, mail, agree, common } = START_COPY;
const RESEND_SECONDS = 60;
/** The mail is looked for this often, and no longer than this. */
const LOOK_EVERY_MS = 20_000;
const LOOK_FOR_MS = 5 * 60_000;
const FORM_ID = 'start-form';

/** What is waiting on this device for the person to sign in. */
export type Kept = { kind: 'text'; text: string } | { kind: 'items'; count: number } | null;
const has = (kept: Kept) => kept?.kind ?? 'nothing';
export const HAS_PROVIDERS = PROVIDERS.length > 0;

const firstWrong = () =>
  window.setTimeout(
    () => document.querySelector<HTMLElement>('main [aria-invalid], main [role=alert]')?.focus(),
    0,
  );

function KeptBox({ kept }: { kept: Kept }) {
  if (!kept) return null;
  return <WrittenBox>{kept.kind === 'text' ? kept.text : join.ownItems(kept.count)}</WrittenBox>;
}

const problemText = ({ provider, what }: { provider: SocialProvider; what: SocialProblem }) => {
  if (what === 'offline') return common.offline;
  return join[what === 'stopped' ? 'cancelled' : what](provider);
};

/** S-start-02 and 04: only where a simple login is set up. */
export function WaysScreen({
  returning,
  kept,
  notice,
  problem,
  onProvider,
  onMail,
  onLogin,
  onBack,
}: {
  returning: boolean;
  kept: Kept;
  /** Why the login is asked again. */
  notice?: string | null;
  /** Why the last try did not work. */
  problem: { provider: SocialProvider; what: SocialProblem } | null;
  onProvider(provider: SocialProvider): void;
  onMail(): void;
  onLogin?(): void;
  onBack(): void;
}) {
  const c = returning ? login : join;
  return (
    <Screen
      top={
        <TopRow
          onBack={onBack}
          right={onLogin ? <SmallAction onClick={onLogin}>{join.login}</SmallAction> : undefined}
        />
      }
    >
      <Title help={(returning && notice) || c.help(has(kept))}>{c.title}</Title>
      {returning ? null : <KeptBox kept={kept} />}
      <div style={{ marginTop: 24 }}>
        {PROVIDERS.map((provider) => (
          <ProviderButton key={provider} provider={provider} onClick={() => onProvider(provider)}>
            {join.provider(provider)}
          </ProviderButton>
        ))}
      </div>
      {problem ? <ErrorText>{problemText(problem)}</ErrorText> : null}
      <OrLine>{join.or}</OrLine>
      <TextButton onClick={onMail}>{c.byMail}</TextButton>
    </Screen>
  );
}

function Form({ onSubmit, children }: { onSubmit(): void; children: ReactNode }) {
  return (
    <form
      id={FORM_ID}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

interface MailScreenProps {
  api: AccountApi;
  email: string;
  onEmail(email: string): void;
  kept: Kept;
  /** Remembers whose words are on this device. `joining`: with a new address. */
  beforeSignIn(joining: boolean): Promise<unknown>;
  onBack(): void;
}

/**
 * S-start-03. Without a simple login there is no screen before it, so this one
 * is "가입해 주세요" itself and says what became of the words: one way, not the
 * last of several.
 */
export function MailJoinScreen({
  api,
  email,
  onEmail,
  kept,
  beforeSignIn,
  onJoined,
  onLogin,
  onBack,
}: MailScreenProps & {
  /** The mail is on its way. The password is kept in memory for the return. */
  onJoined(password: string): void;
  onLogin(): void;
}) {
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(NOT_AGREED);
  const [tried, setTried] = useState(false);
  const [weak, setWeak] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<LegalName | null>(null);
  const wrong = {
    email: tried && !isValidEmail(email),
    password: weak || (tried && !isValidPassword(password)),
    agree: tried && !(agreed[0] && agreed[1]),
  };

  async function submit() {
    if (busy) return;
    setTried(true);
    setError(null);
    if (!isValidEmail(email) || !isValidPassword(password) || !(agreed[0] && agreed[1])) {
      return firstWrong();
    }
    if (!isOnline()) return setError(common.offline);
    setBusy(true);
    try {
      await beforeSignIn(true);
      const { status } = await api.signUp({
        email,
        password,
        terms_version: TERMS_VERSION,
        redirectTo: `${window.location.origin}/auth/confirm`,
      });
      if (status === 'confirm_email') onJoined(password);
    } catch (cause) {
      const { code } = toAppError(cause);
      if (code === 'already_registered') {
        // A member with the right password is simply in. Anyone else sees what
        // a new person sees: the screen does not tell who has an account.
        try {
          await api.signIn(email, password);
        } catch (failure) {
          if (toAppError(failure).code === 'offline') setError(common.offline);
          else return onJoined(password);
        }
      } else if (code === 'weak_password') {
        setWeak(true);
        firstWrong();
      } else setError(code === 'offline' ? common.offline : mail.cannotSend);
      setBusy(false);
    }
  }

  return (
    <>
      <Screen
        top={
          <TopRow
            onBack={onBack}
            right={<SmallAction onClick={onLogin}>{join.login}</SmallAction>}
          />
        }
        buttons={
          <ButtonArea note={error ? <ErrorText top={0}>{error}</ErrorText> : null}>
            <MainButton type="submit" form={FORM_ID} busy={busy}>
              {busy ? mailJoin.busy : mailJoin.submit}
            </MainButton>
          </ButtonArea>
        }
      >
        {HAS_PROVIDERS ? (
          <Title>{mailJoin.title}</Title>
        ) : (
          <Title help={join.help(has(kept))}>{join.title}</Title>
        )}
        <Form onSubmit={() => void submit()}>
          <TextField
            label={mailJoin.email}
            type="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={onEmail}
            hint={mailJoin.emailHelp}
            error={wrong.email ? mailJoin.emailWrong : null}
          />
          <PasswordField
            label={mailJoin.password}
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(value) => {
              setPassword(value);
              setWeak(false);
            }}
            hint={mailJoin.passwordHelp}
            error={wrong.password ? mailJoin.passwordShort : null}
          />
          <div style={{ marginTop: 16 }}>
            <Agreement agreed={agreed} onChange={setAgreed} onView={setView} />
            {wrong.agree ? <ErrorText>{mailJoin.agreeMissing}</ErrorText> : null}
          </div>
        </Form>
      </Screen>
      <Sheet open={view !== null} onClose={() => setView(null)} title={view ? agree[view] : ''}>
        {view ? <LegalText name={view} /> : null}
      </Sheet>
    </>
  );
}

/** Without a simple login, only the half that is about the mail is true. */
const FORGOT = HAS_PROVIDERS
  ? mailLogin.forgotSent(PROVIDERS)
  : `${mailLogin.forgotSent(PROVIDERS).split('. ')[0]}.`;

/** S-start-05. Without a simple login it stands in for S-start-04 as well. */
export function MailLoginScreen({
  api,
  email,
  onEmail,
  kept,
  notice,
  beforeSignIn,
  onOtherWay,
  onBack,
}: MailScreenProps & {
  /** Why the login is asked again. */
  notice?: string | null;
  onOtherWay(): void;
}) {
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; other?: string }>({});
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setSaid(null);
    if (!isValidEmail(email)) {
      setErrors({ email: mailLogin.emailWrong });
      return firstWrong();
    }
    if (!password) {
      setErrors({ password: mailLogin.noMatch });
      return firstWrong();
    }
    if (!isOnline()) return setErrors({ other: common.offline });
    setErrors({});
    setBusy(true);
    try {
      await beforeSignIn(false);
      await api.signIn(email, password);
      // The page moves on once the login is in place.
    } catch (cause) {
      const { code, message } = toAppError(cause);
      if (code === 'offline') setErrors({ other: common.offline });
      else if (code === 'email_not_confirmed') setErrors({ password: mail.notConfirmed });
      else if (code === 'invalid_credentials') {
        setErrors({ password: mailLogin.noMatch });
        if (HAS_PROVIDERS) setSaid(mailLogin.joinedElsewhere(PROVIDERS));
      } else setErrors({ other: message });
      setBusy(false);
      firstWrong();
    }
  }

  async function forgot() {
    if (!isValidEmail(email)) {
      setErrors({ email: email.trim() ? mailLogin.emailWrong : mailLogin.forgotNoEmail });
      return firstWrong();
    }
    if (!isOnline()) return setErrors({ other: common.offline });
    setErrors({});
    try {
      await api.requestPasswordReset(email, `${window.location.origin}/auth/confirm?mode=recovery`);
      setSaid(FORGOT);
    } catch (cause) {
      const { code } = toAppError(cause);
      setErrors({ other: code === 'offline' ? common.offline : mail.cannotSend });
    }
  }

  return (
    <Screen
      top={<TopRow onBack={onBack} />}
      buttons={
        <ButtonArea note={errors.other ? <ErrorText top={0}>{errors.other}</ErrorText> : null}>
          <MainButton type="submit" form={FORM_ID} busy={busy}>
            {busy ? mailLogin.busy : mailLogin.submit}
          </MainButton>
        </ButtonArea>
      }
    >
      {HAS_PROVIDERS ? (
        <Title help={notice}>{mailLogin.title}</Title>
      ) : (
        // "쓰던 방법으로" is only said where there is more than one.
        <Title help={notice ?? (kept ? login.help(has(kept)) : undefined)}>{login.title}</Title>
      )}
      <Form onSubmit={() => void submit()}>
        <TextField
          label={mailJoin.email}
          type="email"
          name="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(value) => {
            onEmail(value);
            setErrors({});
          }}
          error={errors.email}
        />
        <PasswordField
          label={mailJoin.password}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setErrors({});
          }}
          error={errors.password}
        />
      </Form>
      <TextButton start top={4} onClick={() => void forgot()}>
        {mailLogin.forgot}
      </TextButton>
      {said ? (
        <>
          <Text tone="muted" top={8} role="status">
            {said}
          </Text>
          {HAS_PROVIDERS ? (
            <TextButton start onClick={onOtherWay}>
              {mailLogin.otherWay}
            </TextButton>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

/** S-start-07. Coming back is enough: it looks by itself whether the mail was pressed. */
export function MailScreen({
  api,
  email,
  password,
  onFix,
  onLogin,
  onBack,
}: {
  api: AccountApi;
  email: string;
  password: string;
  onFix(): void;
  onLogin(): void;
  onBack(): void;
}) {
  const [sent, setSent] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(RESEND_SECONDS);
  const looking = useRef(false);
  const mailbox = mailboxOf(email);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  /** Signs in when the mail was pressed; `quiet` says nothing when it was not. */
  async function look(quiet: boolean) {
    if (looking.current) return;
    if (!isOnline()) {
      if (!quiet) setStatus(common.offline);
      return;
    }
    looking.current = true;
    try {
      await api.signIn(email, password);
    } catch (cause) {
      const { code } = toAppError(cause);
      if (!quiet) setStatus(code === 'offline' ? common.offline : mail.notConfirmed);
    } finally {
      looking.current = false;
    }
  }
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'visible') void latest.current(true);
    };
    const timer = window.setInterval(seen, LOOK_EVERY_MS);
    const end = window.setTimeout(() => window.clearInterval(timer), LOOK_FOR_MS);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(end);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);

  async function resend() {
    if (!isOnline()) return setStatus(common.offline);
    try {
      await api.resendConfirmation(email, `${window.location.origin}/auth/confirm`);
      setSent(sent + 1);
      setStatus(sent ? mail.sentOften : mail.sentAgain);
      setSeconds(RESEND_SECONDS);
    } catch (cause) {
      setStatus(toAppError(cause).code === 'offline' ? common.offline : mail.cannotSend);
    }
  }

  const [name = '', domain = ''] = email.trim().split('@');
  const [already, loginNow] = mail.already;
  const Pressed = mailbox ? TextButton : MainButton;
  return (
    <Screen
      top={<TopRow onBack={onBack} />}
      buttons={
        <ButtonArea endsWithText>
          {mailbox ? (
            <MainButton onClick={() => window.open(mailbox, '_blank', 'noopener')}>
              {mail.open}
            </MainButton>
          ) : (
            <Pressed onClick={() => void look(false)}>{mail.pressed}</Pressed>
          )}
          {seconds > 0 ? (
            <Text tone="muted" center>
              <span className="st-wait-line">{mail.resendIn(seconds)}</span>
            </Text>
          ) : (
            <TextButton onClick={() => void resend()}>{mail.resend}</TextButton>
          )}
          {mailbox ? <Pressed onClick={() => void look(false)}>{mail.pressed}</Pressed> : null}
        </ButtonArea>
      }
    >
      <RoundPicture icon="mail" />
      <Title>{mail.title}</Title>
      <div className="st-address">
        <span>
          {name}
          <wbr />
          {`@${domain}`}
        </span>
        <SmallAction tone="accent" flush="start" onClick={onFix}>
          {mail.fix}
        </SmallAction>
      </div>
      <Text tone="muted">{mail.help}</Text>
      <Text small top={24} role="status">
        {status ?? mail.notSeen}
      </Text>
      <button type="button" className="st-note-link" onClick={onLogin}>
        {`${already} `}
        <u>{loginNow}</u>
      </button>
      {sent > 1 && HAS_PROVIDERS ? (
        <Text small top={8}>
          {mailLogin.joinedElsewhere(PROVIDERS)}
        </Text>
      ) : null}
    </Screen>
  );
}
