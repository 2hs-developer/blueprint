# apps/mcp-server — Blueprint Remote MCP 서버

Claude · Pickle 같은 AI가 사용자의 계획을 읽고 고칠 수 있게 하는 서버다(MCP, Streamable HTTP).

- 운영 주소: `https://blueprint-mcp.vercel.app/mcp` (상태 확인: `/health`)
- 인증: `Authorization: Bearer <토큰>`. 토큰은 앱 설정 화면에서 만든다(이슈 #7). 토큰이 없거나 틀리면 401.
- 도구 7종: `list_boards` · `get_board` · `create_board` · `upsert_cell` · `update_progress` · `get_stale_or_focus_goals` · `create_contextual_reminder` (PRD §5.1)

## 구조

| 파일 | 역할 |
| --- | --- |
| `src/app.ts` | 서버 전체(웹 표준 `Request → Response` 함수 하나). `/health`, `/mcp` |
| `src/auth.ts` | Bearer 토큰 → SHA-256 해시 → `mcp_authenticate`. `Authenticator` 타입 뒤에 있어 OAuth를 나중에 붙일 수 있다 |
| `src/tools.ts` | 도구 7종. 입력은 `packages/shared-types`의 Zod 스키마, 배치·진행률·집중 목표는 `packages/core` |
| `src/rpc.ts` | DB로 가는 유일한 통로. `mcp_*` SQL 함수만 부른다 |
| `src/node.ts` · `src/index.ts` | 로컬 실행용 Node HTTP 서버 |
| `src/vercel.ts` · `scripts/build-vercel.mjs` | Vercel 배포용 진입점과 번들 스크립트 |

서버는 표를 직접 읽거나 쓰지 않는다. 토큰으로 확인한 `user_id`를 `mcp_*` 함수(`supabase/migrations/20261223000200_mcp_functions.sql`)에 넘기고, 사용자 범위 제한은 DB 안에서 한다. 쓰기는 웹·앱과 같은 `app.*` 함수를 거치며 `updated_by='ai_mcp'`, `source='mcp'`로 남는다.

요청마다 그 사용자 전용 MCP 서버를 새로 만든다(세션 없음). 로그에는 도구 이름과 성공 여부만 남기고 토큰·입력 내용은 남기지 않는다.

토큰 권한(scope)은 `read`(조회 도구 3종)와 `write`(쓰기 도구 4종)다.

## 환경 변수

| 이름 | 설명 |
| --- | --- |
| `SUPABASE_URL` | Supabase 프로젝트 주소 |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버 전용 키. 웹·앱에 넣지 않는다 |
| `MCP_SERVER_PORT` | 로컬 포트(기본 8787) |

로컬에서는 저장소 루트의 `.env`를 읽는다. 운영 값은 Vercel 프로젝트 `blueprint-mcp`의 환경 변수에 있다.

## 로컬 실행 · 검증

```powershell
pnpm --filter @blueprint/mcp-server test
```

```powershell
pnpm --filter @blueprint/mcp-server build
```

```powershell
pnpm --filter @blueprint/mcp-server start
```

테스트는 내장 PostgreSQL에 실제 마이그레이션과 시드를 올리고, MCP 클라이언트로 `initialize` → `tools/list` → 도구 호출까지 한다(Docker 불필요).

테스트용 토큰(로컬 확인용, 사용자 ID는 Supabase 대시보드 Authentication에서 확인):

```powershell
pnpm --filter @blueprint/mcp-server token <user-id>
```

호출 예시(토큰은 본인 것으로 바꾼다):

```powershell
curl.exe -X POST http://localhost:8787/mcp -H "Authorization: Bearer <토큰>" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}'
```

## 배포

```powershell
pnpm --filter @blueprint/mcp-server build:vercel
```

그다음 `apps/mcp-server` 폴더에서:

```powershell
pnpm exec vercel deploy --prebuilt --prod
```

## AI 클라이언트에 연결

- **Claude (claude.ai · 데스크톱)**: 설정 → 커넥터 → 커스텀 커넥터 추가에 주소 `https://blueprint-mcp.vercel.app/mcp`를 넣는다. 현재 서버는 Bearer 토큰만 받는다. 클라이언트가 헤더 입력을 지원하지 않으면 아래 Claude Code 방식을 쓴다.
- **Claude Code**:

```powershell
claude mcp add --transport http blueprint https://blueprint-mcp.vercel.app/mcp --header "Authorization: Bearer <토큰>"
```

- **그 밖의 클라이언트(Pickle 등)**: Streamable HTTP 주소와 `Authorization: Bearer <토큰>` 헤더를 설정한다.

## 오류

도구 오류는 `isError: true`와 `{ "error": { "code", "message" } }`로 돌아온다.

| 코드 | 뜻 |
| --- | --- |
| `invalid_input` | 입력이 스키마에 맞지 않음 |
| `board_not_found` · `cell_not_found` | 없거나 본인 것이 아님 |
| `derived_progress_locked` | 하위 목표가 있는 목표라 진행률이 자동 계산됨(직접 입력 불가) |
| `insufficient_scope` | 토큰에 그 권한이 없음 |
| `invalid_parent` · `invalid_position` · `title_required` 등 | DB 함수가 거부한 입력 |
