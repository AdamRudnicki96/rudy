import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  buildT3ProjectFileJsonSchema,
  parseT3ProjectFile,
  T3ProjectFileFromJson,
} from "./t3ProjectFile.ts";

const decodeJson = Schema.decodeUnknownSync(T3ProjectFileFromJson);

describe("T3ProjectFileFromJson", () => {
  it("decodes lenient JSONC with comments and trailing commas", () => {
    const decoded = decodeJson(`{
      // team scripts
      "iconPath": "assets/logo.svg",
      "scripts": [
        { "name": "Dev", "command": "pnpm dev", "stopOnSettle": true, },
      ],
    }`);

    expect(decoded.iconPath).toBe("assets/logo.svg");
    expect(decoded.scripts?.[0]).toEqual({ name: "Dev", command: "pnpm dev", stopOnSettle: true });
  });

  it("decodes mcpServers snippets (stdio, http, oauth, env placeholders, and enabled)", () => {
    const decoded = decodeJson(`{
      "mcpServers": {
        "playwright": {
          "command": "npx",
          "args": ["@playwright/mcp@latest"],
          "env": {
            "NODE_ENV": "development",
            "API_KEY": "\${API_KEY}",
            "REGION": "\${env:MCP_REGION:-us-east-1}"
          }
        },
        "github": {
          "enabled": false,
          "url": "https://api.githubcopilot.com/mcp/",
          "headers": {
            "Authorization": "Bearer \${GITHUB_TOKEN}",
            "X-Workspace": "web"
          },
          "oauth": {
            "clientId": "1234-abc.apps.googleusercontent.com",
            "issuer": "https://accounts.google.com",
            "tokenEndpoint": "https://oauth2.googleapis.com/token",
            "clientSecret": "\${GMAIL_CLIENT_SECRET}"
          }
        }
      }
    }`);

    expect(decoded.mcpServers).toEqual({
      playwright: {
        enabled: true,
        transport: {
          type: "stdio",
          command: "npx",
          args: ["@playwright/mcp@latest"],
          env: [
            { name: "NODE_ENV", value: "development", sensitive: false },
            { name: "API_KEY", value: "${API_KEY}", sensitive: false },
            { name: "REGION", value: "${env:MCP_REGION:-us-east-1}", sensitive: false },
          ],
        },
      },
      github: {
        enabled: false,
        transport: {
          type: "http",
          url: "https://api.githubcopilot.com/mcp/",
          headers: [
            { name: "Authorization", value: "Bearer ${GITHUB_TOKEN}", sensitive: false },
            { name: "X-Workspace", value: "web", sensitive: false },
          ],
          oauth: {
            clientId: "1234-abc.apps.googleusercontent.com",
            issuer: "https://accounts.google.com",
            tokenEndpoint: "https://oauth2.googleapis.com/token",
            clientSecret: { value: "${GMAIL_CLIENT_SECRET}", sensitive: false },
          },
        },
      },
    });
  });

  it("rejects reserved server names, invalid names, mixed transports, and secret-store fields", () => {
    expect(parseT3ProjectFile(`{ "mcpServers": { "t3-code": { "command": "npx" } } }`)).toBeNull();
    expect(
      parseT3ProjectFile(`{ "mcpServers": { "t3-code-direct": { "command": "npx" } } }`),
    ).toBeNull();
    expect(parseT3ProjectFile(`{ "mcpServers": { "BadName": { "command": "npx" } } }`)).toBeNull();
    expect(
      parseT3ProjectFile(
        `{ "mcpServers": { "mixed": { "command": "npx", "url": "https://example.com" } } }`,
      ),
    ).toBeNull();
    expect(
      parseT3ProjectFile(
        `{ "mcpServers": { "internal": { "command": "npx", "sensitive": true } } }`,
      ),
    ).toBeNull();
    expect(
      parseT3ProjectFile(
        `{ "mcpServers": { "internal": { "url": "https://example.com", "valueRedacted": true } } }`,
      ),
    ).toBeNull();
    expect(
      parseT3ProjectFile(
        `{ "mcpServers": { "internal": { "transport": { "type": "stdio", "command": "npx" } } } }`,
      ),
    ).toBeNull();
  });

  it("rejects inline secrets and :-default fallbacks in oauth.clientSecret and sensitive headers", () => {
    expect(
      parseT3ProjectFile(`{
        "mcpServers": {
          "github": {
            "url": "https://api.githubcopilot.com/mcp/",
            "headers": { "Authorization": "Bearer ghp_123456" }
          }
        }
      }`),
    ).toBeNull();
    expect(
      parseT3ProjectFile(`{
        "mcpServers": {
          "github": {
            "url": "https://api.githubcopilot.com/mcp/",
            "headers": { "X-Api-Key": "secret-value" }
          }
        }
      }`),
    ).toBeNull();
    expect(
      parseT3ProjectFile(`{
        "mcpServers": {
          "github": {
            "url": "https://api.githubcopilot.com/mcp/",
            "headers": { "Authorization": "Bearer \${GITHUB_TOKEN:-hardcoded}" }
          }
        }
      }`),
    ).toBeNull();
    expect(
      parseT3ProjectFile(`{
        "mcpServers": {
          "gmail": {
            "url": "https://gmailmcp.googleapis.com/mcp/v1",
            "oauth": { "clientId": "id", "clientSecret": "literal-secret" }
          }
        }
      }`),
    ).toBeNull();
    expect(
      parseT3ProjectFile(`{
        "mcpServers": {
          "gmail": {
            "url": "https://gmailmcp.googleapis.com/mcp/v1",
            "oauth": { "clientId": "id", "clientSecret": "\${GMAIL_SECRET:-fallback}" }
          }
        }
      }`),
    ).toBeNull();
  });
});

describe("buildT3ProjectFileJsonSchema", () => {
  it("generates JSON Schema including mcpServers", () => {
    expect(buildT3ProjectFileJsonSchema()).toHaveProperty(["properties", "mcpServers"]);
  });
});

describe("parseT3ProjectFile", () => {
  it("reads project defaults from JSONC with a URL in a block comment", () => {
    expect(
      parseT3ProjectFile(`{
        /* See https://t3.codes/schema/t3.json */
        "defaultThreadEnvMode": "worktree"
      }`),
    ).toEqual({ defaultThreadEnvMode: "worktree" });
  });
});
