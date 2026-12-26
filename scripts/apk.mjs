/* global console, process, URL */
// Makes the Android app as a file to install (.apk): pnpm apk
//
// Builds the last commit in a copy with a short path, because Windows refuses
// the long paths of this folder. Tools, key and result stay outside the
// repository: C:\2hs\tools, C:\2hs\keys, C:\2hs\apk.
// Without the same key, a new version cannot be installed over the old one.
import { execSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const root = process.env.BP_ANDROID_HOME ?? 'C:\\2hs';
const copy = join(root, 'b');
const app = join(copy, 'apps', 'mobile');
const env = {
  ...process.env,
  CI: '1',
  JAVA_HOME: join(root, 'tools', 'jdk-17'),
  ANDROID_HOME: join(root, 'tools', 'android-sdk'),
  NODE_ENV: 'production',
  EXPO_PUBLIC_START_FLOW: 'on',
};
const run = (command, cwd = copy) => {
  console.log(`> ${command}`);
  execSync(command, { cwd, env, stdio: 'inherit' });
};

// Only what may be public goes into the app; the copy has no .env.
const settings = readFileSync(join(repo, '.env'), 'utf8');
/** Public addresses, for when .env does not name them. */
const live = {
  AGENT_SERVER_URL: 'https://blueprint-mcp.vercel.app',
  WEB_URL: 'https://blueprint-web-sigma.vercel.app',
};
for (const name of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'AGENT_SERVER_URL', 'WEB_URL']) {
  const value = new RegExp(`^${name}=(.*)$`, 'm')
    .exec(settings)?.[1]
    ?.trim()
    .replace(/^["']|["']$/g, '');
  if (!value && !live[name]) throw new Error(`${name} is missing in .env`);
  env[name] = value || live[name];
}

if (!existsSync(copy)) execSync(`git clone --local "${repo}." "${copy}"`, { stdio: 'inherit' });
run('git fetch -q origin main');
run('git checkout -q -f --detach FETCH_HEAD');
appendFileSync(join(copy, 'pnpm-workspace.yaml'), '\nnodeLinker: hoisted\n');
run('pnpm install --frozen-lockfile');
for (const name of ['shared-types', 'core', 'client'])
  run(`pnpm --filter @blueprint/${name} build`);
run('pnpm exec expo prebuild -p android --clean --no-install', app);

// The template signs with a key that everyone has; use ours.
const gradle = join(app, 'android', 'app', 'build.gradle');
const release = /(release \{[^}]*?)signingConfig signingConfigs\.debug/;
const text = readFileSync(gradle, 'utf8');
if (!release.test(text)) throw new Error('build.gradle has changed: check the signing');
writeFileSync(
  gradle,
  text
    .replace(release, '$1signingConfig signingConfigs.ours')
    // Windows refuses paths over 260 characters: short place, short names.
    .replace(
      /\nandroid \{/,
      `
android {
    externalNativeBuild { cmake { buildStagingDirectory file('${join(root, 'x').replaceAll('\\', '/')}') } }`,
    )
    .replace(
      'defaultConfig {',
      `defaultConfig {
        externalNativeBuild { cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=200' } }`,
    )
    .replace(
      'signingConfigs {',
      `signingConfigs {
        ours {
            storeFile file(System.getenv('BP_STORE_FILE'))
            storePassword System.getenv('BP_STORE_PASSWORD')
            keyAlias 'blueprint'
            keyPassword System.getenv('BP_STORE_PASSWORD')
        }`,
    ),
);
env.BP_STORE_FILE = join(root, 'keys', 'blueprint-android.jks');
env.BP_STORE_PASSWORD = /^BP_STORE_PASSWORD=(\S+)/m.exec(
  readFileSync(join(root, 'keys', 'signing.properties'), 'utf8'),
)[1];
// Phones of the last ten years are arm64; the others only cost time and size.
run(
  '.\\gradlew.bat app:assembleRelease --no-daemon --max-workers=4 -PreactNativeArchitectures=arm64-v8a',
  join(app, 'android'),
);

mkdirSync(join(root, 'apk'), { recursive: true });
const result = join(root, 'apk', 'blueprint.apk');
copyFileSync(
  join(app, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  result,
);
console.log(`\n${result}`);
