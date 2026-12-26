import { LEGAL, START_COPY, spacing } from '@blueprint/client';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View, type TextInput } from 'react-native';
import {
  ButtonArea,
  CheckLine,
  ErrorText,
  MainButton,
  PasswordField,
  RoundPicture,
  Screen,
  Sheet,
  SmallAction,
  Text,
  TextButton,
  TextField,
  Title,
  TopRow,
} from '../start';
import type { Flow } from './use-flow';

const { join: JOIN, mailJoin: MAIL_JOIN, login: LOGIN, mailLogin: MAIL_LOGIN } = START_COPY;
const { agree: AGREE, mail: MAIL, common } = START_COPY;

/**
 * No simple login is set up yet, so S-start-02 and S-start-04 would have one
 * button each: their title and sentence stand over the e-mail fields instead.
 * What names Kakao and the others is not said until it is true.
 */
const FORGOT_SENT = `${MAIL_LOGIN.forgotSent('android').split('. ')[0]}.`;

type LegalName = 'terms' | 'privacy';
interface Agreed {
  terms: boolean;
  privacy: boolean;
}

function Agreement({
  agreed,
  onChange,
  onView,
}: {
  agreed: Agreed;
  onChange(agreed: Agreed): void;
  onView(name: LegalName): void;
}) {
  return (
    <>
      <CheckLine
        lined
        checked={agreed.terms && agreed.privacy}
        onChange={(all) => onChange({ terms: all, privacy: all })}
      >
        {AGREE.all}
      </CheckLine>
      {(['terms', 'privacy'] as const).map((name) => (
        <CheckLine
          key={name}
          checked={agreed[name]}
          onChange={(checked) => onChange({ ...agreed, [name]: checked })}
          small={name === 'privacy' ? AGREE.privacyNote.join('\n') : undefined}
          action={
            <SmallAction
              flush="end"
              name={AGREE.viewName(AGREE[name])}
              onPress={() => onView(name)}
            >
              {AGREE.view}
            </SmallAction>
          }
        >
          {AGREE.required(AGREE[name])}
        </CheckLine>
      ))}
    </>
  );
}

const LegalText = ({ name }: { name: LegalName }) =>
  LEGAL[name].paragraphs.map((text, index) => (
    <Text key={text} top={index === 0 ? 0 : spacing.md}>
      {text}
    </Text>
  ));

/** S-start-03. */
export function MailJoinScreen({ flow }: { flow: Flow }) {
  const { account } = flow;
  const { errors, busy } = account;
  const [view, setView] = useState<LegalName | null>(null);
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <>
      <Screen
        top={
          <TopRow
            onBack={flow.back}
            right={<SmallAction onPress={account.toLogin}>{JOIN.login}</SmallAction>}
          />
        }
        buttons={
          <ButtonArea note={errors.form ? <ErrorText top={0}>{errors.form}</ErrorText> : null}>
            <MainButton busy={busy} onPress={() => void account.join()}>
              {busy ? MAIL_JOIN.busy : MAIL_JOIN.submit}
            </MainButton>
          </ButtonArea>
        }
      >
        <Title help={JOIN.help(account.has)}>{JOIN.title}</Title>
        <TextField
          label={MAIL_JOIN.email}
          value={account.email}
          onChange={account.editEmail}
          hint={MAIL_JOIN.emailHelp}
          error={errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordField.current?.focus()}
        />
        <PasswordField
          ref={passwordField}
          label={MAIL_JOIN.password}
          value={account.password}
          onChange={account.editPassword}
          hint={MAIL_JOIN.passwordHelp}
          error={errors.password}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={() => void account.join()}
        />
        <View style={{ marginTop: spacing.md }}>
          <Agreement agreed={account.agreed} onChange={account.setAgreed} onView={setView} />
          {errors.agree ? <ErrorText>{errors.agree}</ErrorText> : null}
        </View>
      </Screen>
      <Sheet open={view !== null} onClose={() => setView(null)} title={view ? AGREE[view] : ''}>
        {view ? <LegalText name={view} /> : null}
      </Sheet>
    </>
  );
}

/** S-start-05, with the words of S-start-04 over it. */
export function MailLoginScreen({ flow, notice }: { flow: Flow; notice?: string | null }) {
  const { account } = flow;
  const { errors, busy } = account;
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  const help = account.has === 'nothing' ? undefined : LOGIN.help(account.has);
  return (
    <Screen
      top={<TopRow onBack={flow.back} />}
      buttons={
        <ButtonArea note={errors.form ? <ErrorText top={0}>{errors.form}</ErrorText> : null}>
          <MainButton busy={busy} onPress={() => void account.login()}>
            {busy ? MAIL_LOGIN.busy : MAIL_LOGIN.submit}
          </MainButton>
        </ButtonArea>
      }
    >
      <Title help={notice ?? help}>{LOGIN.title}</Title>
      <TextField
        label={MAIL_JOIN.email}
        value={account.email}
        onChange={account.editEmail}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <PasswordField
        ref={passwordField}
        label={MAIL_JOIN.password}
        value={account.password}
        onChange={account.editPassword}
        error={errors.password}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={() => void account.login()}
      />
      <TextButton start onPress={() => void account.forgotPassword()}>
        {MAIL_LOGIN.forgot}
      </TextButton>
      {account.forgot ? (
        <Text tone="muted" top={spacing.sm} accessibilityLiveRegion="polite">
          {FORGOT_SENT}
        </Text>
      ) : null}
    </Screen>
  );
}

const MAILBOXES: readonly [RegExp, string][] = [
  [/@naver\.com$/i, 'https://mail.naver.com'],
  [/@(gmail|googlemail)\.com$/i, 'https://mail.google.com'],
  [/@(daum\.net|hanmail\.net)$/i, 'https://mail.daum.net'],
];

/**
 * Where the mail can be read. An iPhone opens its mail app; Android offers no
 * address for that, so there it is the mailbox of a company we know, or none.
 */
const mailboxOf = (email: string): string | null =>
  Platform.OS === 'ios'
    ? 'message://'
    : (MAILBOXES.find(([address]) => address.test(email.trim()))?.[1] ?? null);

/** S-start-07. */
export function MailScreen({ flow }: { flow: Flow }) {
  const { mail, account } = flow;
  const [cannotOpen, setCannotOpen] = useState(false);
  const mailbox = cannotOpen ? null : mailboxOf(account.email);
  const [already, loginNow] = MAIL.already;
  const Pressed = mailbox ? TextButton : MainButton;
  const pressed = (
    <Pressed disabled={account.busy} onPress={() => void mail.pressed()}>
      {MAIL.pressed}
    </Pressed>
  );
  return (
    <Screen
      endsWithText
      top={<TopRow onBack={flow.back} />}
      buttons={
        <ButtonArea>
          {mailbox ? (
            <MainButton
              onPress={() => void Linking.openURL(mailbox).catch(() => setCannotOpen(true))}
            >
              {MAIL.open}
            </MainButton>
          ) : (
            pressed
          )}
          {mail.resendIn > 0 ? (
            <View style={styles.wait}>
              <Text tone="muted" center>
                {MAIL.resendIn(mail.resendIn)}
              </Text>
            </View>
          ) : (
            <TextButton onPress={() => void mail.resend()}>{MAIL.resend}</TextButton>
          )}
          {mailbox ? pressed : null}
        </ButtonArea>
      }
    >
      <RoundPicture icon="mail" />
      <Title>{MAIL.title}</Title>
      <View style={styles.address}>
        {/* A long address breaks before the @. */}
        <Text style={styles.shrink}>{account.email.trim().replace('@', '\u200b@')}</Text>
        <SmallAction tone="accent" flush="start" onPress={mail.fix}>
          {MAIL.fix}
        </SmallAction>
      </View>
      <Text tone="muted">{MAIL.help}</Text>
      <Text small top={spacing.lg}>
        {mail.note}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${already} ${loginNow}`}
        onPress={account.toLogin}
        style={styles.already}
      >
        <Text small>
          {already}{' '}
          <Text small style={styles.under}>
            {loginNow}
          </Text>
        </Text>
      </Pressable>
    </Screen>
  );
}

/** S-start-06: for someone whose agreement is not written down yet. */
export function AgreeSheet({ flow }: { flow: Flow }) {
  const { agreeFor, agree, closeAgree, busy, errors } = flow.account;
  const [agreed, setAgreed] = useState<Agreed>({ terms: false, privacy: false });
  const [view, setView] = useState<LegalName | null>(null);
  const open = agreeFor !== null;
  useEffect(() => {
    if (open) return;
    setAgreed({ terms: false, privacy: false });
    setView(null);
  }, [open]);
  const all = agreed.terms && agreed.privacy;
  return (
    <Sheet
      open={open}
      onClose={() => (view ? setView(null) : closeAgree())}
      title={view ? AGREE[view] : AGREE.title}
    >
      {view ? (
        <LegalText name={view} />
      ) : (
        <>
          <Agreement agreed={agreed} onChange={setAgreed} onView={setView} />
          {all ? null : (
            <Text small top={spacing.md}>
              {AGREE.why}
            </Text>
          )}
          {errors.form ? <ErrorText top={spacing.md}>{common.offline}</ErrorText> : null}
          <MainButton
            top={20}
            disabled={!all}
            busy={busy}
            why={all ? undefined : AGREE.why}
            onPress={() => void agree()}
          >
            {agreeFor === 'hand' ? AGREE.submitStart : AGREE.submitPlan}
          </MainButton>
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  address: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  wait: { minHeight: 48, marginTop: 4, padding: 8, justifyContent: 'center' },
  already: { marginTop: 8, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  under: { textDecorationLine: 'underline' },
});
