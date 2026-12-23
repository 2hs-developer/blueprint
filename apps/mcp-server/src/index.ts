import { createAppServer } from './server.js';

const port = Number(process.env.MCP_SERVER_PORT ?? 8787);

createAppServer().listen(port, () => {
  console.log(`blueprint mcp-server listening on http://localhost:${port} (GET /health)`);
});
