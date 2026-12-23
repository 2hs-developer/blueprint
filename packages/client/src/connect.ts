/** Where AI agents connect. The settings screen shows these next to a new token. */
export const DEFAULT_AGENT_SERVER_URL = 'https://blueprint-mcp.vercel.app';

export function agentEndpoints(baseUrl: string = DEFAULT_AGENT_SERVER_URL) {
  const base = baseUrl.replace(/\/+$/, '');
  return { mcp: `${base}/mcp`, rest: `${base}/api/tools` };
}

/** The three-line "how to connect" summary (screen-spec S-06). */
export function connectionGuide(baseUrl?: string): string[] {
  const { mcp, rest } = agentEndpoints(baseUrl);
  return [
    `MCP 주소: ${mcp}`,
    '인증: Authorization 헤더에 "Bearer <토큰>"',
    `MCP를 등록할 수 없는 AI는 REST: ${rest}`,
  ];
}
