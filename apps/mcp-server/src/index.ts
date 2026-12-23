import { createAppFromEnv } from './config.js';
import { createNodeServer } from './node.js';

const port = Number(process.env.MCP_SERVER_PORT ?? 8787);

createNodeServer(createAppFromEnv()).listen(port, () => {
  console.log(`blueprint mcp-server: http://localhost:${port}/mcp (health: /health)`);
});
