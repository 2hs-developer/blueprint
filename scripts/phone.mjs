/* global console, process, URL */
// Opens the mobile app on the owner's own phone: pnpm phone
//
// The app server listens on this PC only (--localhost). Tailscale passes it on
// to devices of the same Tailscale account, so nobody on the internet reaches
// it. Closing this window or Ctrl+C ends both.
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = '8081';
const mobile = fileURLToPath(new URL('../apps/mobile', import.meta.url));

let address;
try {
  address = execFileSync('tailscale', ['ip', '-4'], { encoding: 'utf8' }).trim().split(/\s+/)[0];
} catch {
  console.error('Tailscale이 꺼져 있어요. PC에서 Tailscale을 켜고 다시 실행해 주세요.');
  process.exit(1);
}

const bridge = spawn('tailscale', ['serve', '--tcp', PORT, `tcp://localhost:${PORT}`], {
  stdio: ['ignore', 'ignore', 'pipe'],
});
let said = '';
bridge.stderr.on('data', (chunk) => (said += chunk));

const app = spawn(`pnpm exec expo start --localhost --clear --port ${PORT}`, {
  cwd: mobile,
  shell: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    EXPO_PUBLIC_START_FLOW: 'on',
    REACT_NATIVE_PACKAGER_HOSTNAME: address,
  },
});

const end = (code) => {
  bridge.kill();
  process.exit(code);
};
bridge.on('exit', (code) => {
  if (code) console.error(`휴대폰과 이어 주지 못했어요. 이 화면을 사진으로 보내 주세요.\n${said}`);
});
app.on('exit', (code) => end(code ?? 0));
// Expo gets Ctrl+C too and ends by itself; then the line above runs.
process.on('SIGINT', () => {});
process.on('SIGTERM', () => end(0));
process.on('SIGHUP', () => end(0));
