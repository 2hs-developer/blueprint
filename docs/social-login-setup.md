# Google과 카카오로 로그인 켜기

버튼과 화면은 다 만들어져 있습니다. Google과 카카오에 "Blueprint가 로그인을 쓰겠다"고 등록하면 켤 수 있습니다. 등록은 본인 계정으로 해야 해서 직접 하셔야 합니다.

**Google부터 하세요.** 본인인증이 없어서 더 쉽습니다. 하나만 끝나도 그것만 먼저 켤 수 있습니다.

| | Google | 카카오 |
| --- | --- | --- |
| 돈 | 들지 않음. 카드 등록도 필요 없음 | 들지 않음. 한 달 300만 번 요청까지 무료 |
| 본인 확인 | 이 설정에는 없음 | **있음.** 이메일을 받으려면 카카오 본인인증을 해야 함 |
| 사업자등록 | 필요 없음 | 필요 없음(`개인 개발자 비즈 앱`) |
| 심사 | 이메일만 받으므로 없음 | 이메일만 받으므로 없음 |
| 심사 전에 남에게 보이는 것 | 로그인은 누구나 됨. 다만 앱 이름 대신 `vlmveqmyckqiaplcqxfr.supabase.co`라는 주소가 보임 | 등록한 앱 이름이 보임 |

걸리는 시간은 재 본 적이 없어서 적지 않았습니다.

메뉴 이름은 2026년 12월에 두 회사의 공식 문서에서 확인했습니다. 화면에 직접 들어가 본 것은 아니라 조금 다를 수 있습니다. 다르면 멈추고 **화면에 보이는 메뉴 이름**을 AI에게 알려 주세요. 키가 보이는 화면은 찍어서 보내지 마세요.

## 0. 키를 적을 자리 만들기

등록하면 긴 글자로 된 키를 받습니다. 키는 비밀번호와 같습니다. **채팅에 붙여 넣지 말고** 이 PC의 `.env` 파일에만 적습니다.

1. 시작 버튼을 누르고 `PowerShell`을 찾아 엽니다.
2. 아래 한 줄을 붙여 넣고 Enter를 누르면 메모장이 열립니다.

   ```powershell
   notepad C:\2hs\projects\blueprint\.env
   ```

3. 이미 있는 줄은 그대로 두고, 맨 아래에 이 다섯 줄을 붙여 넣은 뒤 저장합니다(`Ctrl`과 `S`).

   ```text
   GOOGLE_LOGIN_CLIENT_ID=
   GOOGLE_LOGIN_CLIENT_SECRET=
   KAKAO_LOGIN_REST_API_KEY=
   KAKAO_LOGIN_CLIENT_SECRET=
   KAKAO_ADMIN_KEY=
   ```

아래에서 키를 받을 때마다 `=` 바로 뒤에 붙여 넣습니다. 띄어쓰기와 따옴표는 넣지 않습니다.

## 1. Google

### 앱 등록

1. [console.cloud.google.com](https://console.cloud.google.com/)에 본인 Google 계정으로 들어갑니다. 처음이면 약관 동의를 묻습니다. 무료 체험이나 결제 등록을 권해도 하지 않아도 됩니다.
2. 맨 위의 프로젝트 이름을 눌러 새 프로젝트를 만듭니다. 이름은 `Blueprint`로 합니다.
3. [Google Auth Platform](https://console.cloud.google.com/auth/overview)을 열고 시작 버튼을 누릅니다. 묻는 것에 이렇게 답합니다.

   | 묻는 것 | 넣을 것 |
   | --- | --- |
   | App name (앱 이름) | `Blueprint` |
   | User support email (지원 이메일) | 본인 이메일. 로그인하는 사람에게 보일 수 있습니다 |
   | Audience (대상) | **External** (외부) |
   | Contact information (연락처) | 본인 이메일 |

### 키 받기

1. 왼쪽 메뉴 **Clients** → **Create client**를 누릅니다.
2. Application type은 **Web application**을 고릅니다. 안드로이드 앱도 이것 하나로 됩니다.
3. **Authorized JavaScript origins**에 넣습니다.

   ```text
   https://blueprint-web-sigma.vercel.app
   ```

4. **Authorized redirect URIs**에 넣습니다.

   ```text
   https://vlmveqmyckqiaplcqxfr.supabase.co/auth/v1/callback
   ```

5. **Create**를 누르면 키 두 개가 나옵니다. **Client secret은 이때 한 번만 보입니다.** 창을 닫기 전에 `.env`에 적고 저장합니다.

   | Google 화면 | `.env`에서 적을 줄 |
   | --- | --- |
   | Client ID | `GOOGLE_LOGIN_CLIENT_ID=` |
   | Client secret | `GOOGLE_LOGIN_CLIENT_SECRET=` |

### 받을 정보와 공개

1. 왼쪽 메뉴 **Data Access** → **Add or remove scopes**에서 `openid`와 `.../auth/userinfo.email` 두 개만 고르고 저장합니다. 다른 것을 고르면 심사가 필요해질 수 있습니다.
2. 왼쪽 메뉴 **Audience** → **Publish app**을 누릅니다. 상태가 **In production**이면 끝입니다.

이제 AI에게 "Google 등록 끝났어"라고 말해 주세요.

앱 이름이 제대로 보이게 하려면 Google의 확인을 받아야 하고, 그러려면 본인 소유의 인터넷 주소(도메인)가 필요합니다. 도메인은 돈이 들 수 있으니 지금은 하지 않습니다.

## 2. 카카오

> **이메일을 받을 수 없으면 카카오는 켜지 마세요.** 3번(비즈 앱)까지 되어야 이메일을 받습니다. 이메일 없이 켜면 카카오 버튼을 눌러도 오류가 나게 됩니다.

### 앱 등록

1. [developers.kakao.com](https://developers.kakao.com/)에 본인 카카오계정으로 로그인합니다. 처음이면 개발자 등록과 약관 동의를 묻습니다.
2. **[앱]** 에서 앱을 새로 만듭니다.

   | 묻는 것 | 넣을 것 |
   | --- | --- |
   | 앱 이름 | `Blueprint` |
   | 회사명 | 본인 이름이나 `Blueprint`. 로그인하는 사람에게 보일 수 있습니다 |
   | 카테고리 | 가장 가까운 것 |
   | 앱 대표 도메인 | `https://blueprint-web-sigma.vercel.app` |
   | 앱 아이콘 | `C:\2hs\projects\blueprint\docs\assets\blueprint-logo-mark-256.png` |

3. 이메일을 받을 수 있게 **개인 개발자 비즈 앱**으로 바꿉니다.
   1. 먼저 오른쪽 위 프로필 → **[계정 설정]** → **[본인인증]** 을 합니다. 본인 명의 확인이라 직접 하셔야 합니다.
   2. 만든 앱에서 **[앱] → [일반] → [비즈니스 정보] → [개인 개발자 비즈 앱]** 을 누릅니다. 카카오비즈니스 약관 동의를 묻습니다. 사업자등록번호는 넣지 않습니다.

### 로그인 켜기

1. **[카카오 로그인] → [사용 설정]** 에서 **[상태]** 를 **ON**으로 바꿉니다.
2. **[카카오 로그인] → [동의항목] → [개인정보]** 에서 **[카카오계정(이메일)]** 옆의 **[설정]** 을 누릅니다. **필수 동의**를 고르고, 목적에는 `로그인과 계정 확인`이라고 적습니다. 닉네임과 프로필 사진은 켜지 않습니다.

### 키 받기

1. **[앱] → [플랫폼 키]** 에서 **REST API 키**의 **[수정]** 을 누릅니다.
2. **[카카오 로그인 리다이렉트 URI]** 에 아래 주소를 넣고 저장합니다.

   ```text
   https://vlmveqmyckqiaplcqxfr.supabase.co/auth/v1/callback
   ```

3. 키 세 개를 `.env`에 적고 저장합니다.

   | 카카오 화면 | `.env`에서 적을 줄 |
   | --- | --- |
   | REST API 키 | `KAKAO_LOGIN_REST_API_KEY=` |
   | 같은 화면의 **[보안] → [클라이언트 시크릿]** | `KAKAO_LOGIN_CLIENT_SECRET=` |
   | **[앱] → [어드민 키]** | `KAKAO_ADMIN_KEY=` |

   어드민 키는 누가 탈퇴할 때 카카오 쪽 연결도 끊는 데 씁니다. 셋 중 가장 센 키이니 특히 조심하세요.

이제 AI에게 "카카오 등록 끝났어"라고 말해 주세요.

## 3. 알아 둘 것

- **이미 이메일로 가입한 사람이 같은 주소로 Google이나 카카오를 누르면** 계정은 그대로 하나입니다. 쓰던 비밀번호도 계속 됩니다. 회사가 "이 사람의 이메일이 맞다"고 확인해 준 주소일 때만 합칩니다.
- **확인 메일을 누르지 않은 가입이 있었다면**, 나중에 진짜 주인이 Google이나 카카오로 들어올 때 그 비밀번호는 지워집니다. 남이 내 주소로 미리 가입해 두는 일을 막는 것입니다.
- **이메일이 없는 카카오계정**으로도 들어올 수 있지만, 다른 계정과 합쳐지지 않고 메일도 받지 못합니다.
- **휴대폰 앱은 새로 만들어 다시 설치해야** 버튼이 보입니다. 웹은 AI가 올리면 바로 보입니다.
- 카카오 앱은 180일 동안 쓰지 않으면 미사용 앱으로 바뀝니다.
- **네이버**는 아직입니다. 네이버의 사전 검수를 통과해야 남들이 쓸 수 있고, 지금 쓰는 Supabase로는 네이버의 이메일을 받지 못해 이메일로 가입한 계정과 합칠 수 없습니다.
- 다른 사람에게 공개하기 전에 전문가에게 물을 것: 개인정보가 외국의 서버(Supabase)에 저장된다는 안내와 동의.

## 4. AI가 하는 일

등록이 끝났다는 말을 들은 뒤에 합니다. **서버를 먼저 켜고 버튼은 마지막에** 보입니다. 아래는 Google 하나를 켤 때이고, 저장소 폴더의 Git Bash에서 실행합니다.

1. `supabase/config.toml` 맨 아래에서 켤 회사의 `#`을 지웁니다. 키가 `.env`에 없는 회사는 지우지 않습니다(`env(...)`라는 글자가 그대로 올라갑니다).
2. 달라지는 것을 먼저 보고 올립니다. 비밀번호 최소 길이(6 → 8)도 함께 올라갑니다.

   ```bash
   pnpm --dir supabase exec supabase config diff
   pnpm --dir supabase exec supabase config push --yes
   ```

3. 카카오만: 탈퇴할 때 연결을 끊는 키를 등록하고 함수를 올립니다.

   ```bash
   grep '^KAKAO_ADMIN_KEY=' .env > .env.kakao
   pnpm --dir supabase exec supabase secrets set --env-file ../.env.kakao; rm .env.kakao
   pnpm --filter @blueprint/shared-types build
   pnpm --dir supabase exec supabase functions deploy delete-account
   ```

4. 켜졌는지 봅니다. `google`이나 `kakao`가 `true`여야 합니다.

   ```bash
   (. ./.env; curl -s "$SUPABASE_URL/auth/v1/settings" -H "apikey: $SUPABASE_ANON_KEY") | grep -oE '"(google|kakao)":(true|false)'
   ```

5. 웹에 버튼을 보입니다. 둘 다면 값은 `kakao,google`입니다. 값이 이미 있으면 `add` 대신 `update`를 씁니다.

   ```bash
   printf 'google' | pnpm exec vercel env add NEXT_PUBLIC_LOGIN_PROVIDERS production
   pnpm exec vercel deploy --prod --yes --archive=tgz
   ```

6. 앱을 새로 만듭니다. `origin/main`에 올라간 코드로 만들므로 먼저 푸시합니다.

   ```bash
   EXPO_PUBLIC_LOGIN_PROVIDERS=google pnpm apk
   ```

7. 실제 계정으로 웹과 휴대폰에서 한 번씩 들어가 봅니다. 카카오에서 `KOE205`가 나오면 동의항목 설정을, `KOE006`이 나오면 리다이렉트 URI를 다시 봅니다.

끌 때는 버튼부터 없앱니다. `NEXT_PUBLIC_LOGIN_PROVIDERS`를 지우고 웹을 다시 올린 다음 `config.toml`의 `enabled`를 `false`로 바꿔 올립니다.

## 근거

- Supabase: [Google](https://supabase.com/docs/guides/auth/social-login/auth-google) · [카카오](https://supabase.com/docs/guides/auth/social-login/auth-kakao) · [계정 합치기](https://supabase.com/docs/guides/auth/auth-identity-linking) · [직접 추가하는 회사](https://supabase.com/docs/guides/auth/custom-oauth-providers)
- Google: [Branding](https://support.google.com/cloud/answer/15549049) · [Audience](https://support.google.com/cloud/answer/15549945) · [Clients](https://support.google.com/cloud/answer/15549257) · [버튼 규칙](https://developers.google.com/identity/branding-guidelines)
- 카카오: [앱 설정](https://developers.kakao.com/docs/ko/app-setting/app) · [카카오 로그인 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite) · [연결 끊기](https://developers.kakao.com/docs/ko/kakaologin/rest-api) · [무료 한도](https://developers.kakao.com/docs/ko/getting-started/quota) · [버튼 규칙](https://developers.kakao.com/docs/ko/kakaologin/design-guide)
- 네이버: [사전 검수](https://developers.naver.com/docs/login/verify/verify.md)
