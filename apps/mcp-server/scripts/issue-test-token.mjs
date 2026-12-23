// Issues an MCP token for one user, for local testing only.
// The settings screen (issue #7) is how users normally make tokens.
//
//   pnpm --filter @blueprint/mcp-server token <user-id> [label]
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (read from the root .env).
// The token is printed once; only its hash is stored.
import { createClient } from '@supabase/supabase-js';

const [userId, label = 'local test'] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!userId) {
  console.error('usage: pnpm --filter @blueprint/mcp-server token <user-id> [label]');
  process.exit(1);
}
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env');
  process.exit(1);
}

const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data, error } = await client.rpc('mcp_issue_token', { p_user_id: userId, p_label: label });
if (error) {
  console.error(`failed: ${error.message}`);
  process.exit(1);
}
console.log(`token (shown once): ${data.token}`);
