import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import {
  McpServerConfig,
  McpServerName,
  type McpServerOAuth,
  type McpServerVariable,
} from "./agentTools.ts";
import { ThreadEnvMode, WorktreeSubmodules } from "./environment.ts";
import { ProjectScriptIcon } from "./project.ts";
import type { ProjectScopedServerSettingKey, ServerSettings } from "./settings.ts";

export const T3_PROJECT_FILE_NAME = "t3.json";

export const T3_PROJECT_FILE_SCHEMA_URL = "https://t3.codes/schema/t3.json";

const T3_PROJECT_FILE_PATH_MAX_LENGTH = 512;
const T3_PROJECT_FILE_COMMAND_MAX_LENGTH = 4096;
const T3_PROJECT_FILE_MAX_SCRIPTS = 50;
const T3_PROJECT_FILE_MAX_MCP_SERVERS = 50;
const T3_PROJECT_FILE_MCP_URL_MAX_LENGTH = 2048;
const T3_PROJECT_FILE_MCP_MAX_ARGS = 128;

const PURE_ENV_VAR_REFERENCE = /^\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*\}$/;
const ENV_VAR_REFERENCE = /\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*\}/;
const ENV_VAR_DEFAULT_REFERENCE = /\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*:-[^}]*\}/;
const SENSITIVE_MCP_HEADER_NAMES: ReadonlySet<string> = new Set([
  "authorization",
  "proxy-authorization",
  "x-api-key",
  "api-key",
  "cookie",
]);

function hasEnvVarReferenceWithoutDefault(value: string): boolean {
  return ENV_VAR_REFERENCE.test(value) && !ENV_VAR_DEFAULT_REFERENCE.test(value);
}

// Encoded-side annotations survive into JSON Schema; decoding still trims and rejects empty strings.
const trimmedNonEmpty = (annotations: { readonly description: string }, maxLength?: number) => {
  const annotated = Schema.String.annotate(annotations);
  const encoded =
    maxLength === undefined
      ? annotated.check(Schema.isNonEmpty())
      : annotated.check(Schema.isNonEmpty(), Schema.isMaxLength(maxLength));
  return encoded.pipe(Schema.decodeTo(encoded, SchemaTransformation.trim()));
};

export const T3ProjectFileScript = Schema.Struct({
  name: trimmedNonEmpty({
    description: "Display name for the script, shown in the Rudy scripts menu.",
  }),
  command: trimmedNonEmpty({
    description: "Shell command executed in a Rudy terminal at the project root.",
  }),
  icon: Schema.optionalKey(
    ProjectScriptIcon.annotate({
      description: 'Icon shown next to the script in the scripts menu. Defaults to "play".',
    }),
  ),
  runOnWorktreeCreate: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "When true, the script runs automatically after a worktree is created for a new thread.",
    }),
  ),
  runOnSettle: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "When true, the script runs in the thread's worktree each time the thread settles, for example to delete build output. Threads without their own worktree skip it.",
    }),
  ),
  stopOnSettle: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "When true, T3 stops this action's terminal and child processes when its thread settles.",
    }),
  ),
  async: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "Only for runOnWorktreeCreate scripts. When true (the default), the agent starts while the script is still running. Set false to hold the agent until the script exits.",
    }),
  ),
  previewUrl: Schema.optionalKey(
    trimmedNonEmpty({
      description:
        "URL opened in the in-app browser preview when this script runs. Only honored on the desktop build.",
    }),
  ),
  autoOpenPreview: Schema.optionalKey(
    Schema.Boolean.annotate({
      description:
        "When true, automatically open the preview panel at `previewUrl` the moment the script starts.",
    }),
  ),
}).annotate({
  description: "A project script that team members can import into Rudy.",
});
export type T3ProjectFileScript = typeof T3ProjectFileScript.Type;

const mcpVariableMap = Schema.Record(
  trimmedNonEmpty({ description: "Variable or header name." }),
  Schema.String,
);

const T3ProjectFileMcpStdioServer = Schema.Struct({
  enabled: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Set false to declare a server disabled by default in t3.json.",
    }),
  ),
  command: trimmedNonEmpty(
    {
      description: "Executable launched for a stdio MCP server.",
    },
    T3_PROJECT_FILE_COMMAND_MAX_LENGTH,
  ),
  args: Schema.optionalKey(
    Schema.Array(Schema.String).check(Schema.isMaxLength(T3_PROJECT_FILE_MCP_MAX_ARGS)).annotate({
      description: "Command-line arguments passed to the MCP server executable.",
    }),
  ),
  env: Schema.optionalKey(
    mcpVariableMap.annotate({
      description:
        "Environment variables passed to the stdio process. Use ${ENV_VAR} placeholders for secrets.",
    }),
  ),
  url: Schema.optionalKey(Schema.Never),
  headers: Schema.optionalKey(Schema.Never),
  oauth: Schema.optionalKey(Schema.Never),
  transport: Schema.optionalKey(Schema.Never),
  sensitive: Schema.optionalKey(Schema.Never),
  valueRedacted: Schema.optionalKey(Schema.Never),
  storedAs: Schema.optionalKey(Schema.Never),
}).annotate({
  description: "A stdio MCP server declared in t3.json.",
});

const T3ProjectFileMcpOAuthClientSecret = trimmedNonEmpty({
  description:
    'Environment variable placeholder for the OAuth client secret (for example "${CLIENT_SECRET}"). Never commit inline secrets.',
}).check(
  Schema.makeFilter(
    (value: string) =>
      PURE_ENV_VAR_REFERENCE.test(value)
        ? true
        : 'oauth.clientSecret in t3.json must be an environment variable placeholder like "${CLIENT_SECRET}".',
    {
      expected: "an environment variable placeholder such as ${CLIENT_SECRET}",
      toJsonSchema: () => [{ pattern: "^\\$\\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*\\}$" }, true],
    },
  ),
);

const T3ProjectFileMcpHttpHeaders = mcpVariableMap
  .check(
    Schema.makeFilter((headers: Readonly<Record<string, string>>) => {
      for (const [name, value] of Object.entries(headers)) {
        if (
          SENSITIVE_MCP_HEADER_NAMES.has(name.trim().toLowerCase()) &&
          !hasEnvVarReferenceWithoutDefault(value)
        ) {
          return `Header "${name}" in t3.json must reference an environment variable like \${ENV_VAR} (never commit inline secrets).`;
        }
      }
      return true;
    }),
  )
  .annotate({
    description:
      "HTTP headers sent to the MCP server. Sensitive headers must use ${ENV_VAR} placeholders without literal defaults.",
  });

const T3ProjectFileMcpHttpServer = Schema.Struct({
  enabled: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "Set false to declare a server disabled by default in t3.json.",
    }),
  ),
  url: trimmedNonEmpty(
    {
      description: "Endpoint URL of the HTTP MCP server.",
    },
    T3_PROJECT_FILE_MCP_URL_MAX_LENGTH,
  ),
  headers: Schema.optionalKey(T3ProjectFileMcpHttpHeaders),
  oauth: Schema.optionalKey(
    Schema.Struct({
      clientId: trimmedNonEmpty({
        description: "Pre-registered OAuth client ID.",
      }),
      issuer: Schema.optionalKey(
        trimmedNonEmpty(
          {
            description: "Optional OAuth authorization server issuer URL.",
          },
          T3_PROJECT_FILE_MCP_URL_MAX_LENGTH,
        ),
      ),
      tokenEndpoint: Schema.optionalKey(
        trimmedNonEmpty(
          {
            description: "Optional OAuth token endpoint URL.",
          },
          T3_PROJECT_FILE_MCP_URL_MAX_LENGTH,
        ),
      ),
      clientSecret: Schema.optionalKey(T3ProjectFileMcpOAuthClientSecret),
      sensitive: Schema.optionalKey(Schema.Never),
      valueRedacted: Schema.optionalKey(Schema.Never),
      storedAs: Schema.optionalKey(Schema.Never),
    }).annotate({
      description: "Optional pre-registered OAuth client configuration.",
    }),
  ),
  command: Schema.optionalKey(Schema.Never),
  args: Schema.optionalKey(Schema.Never),
  env: Schema.optionalKey(Schema.Never),
  transport: Schema.optionalKey(Schema.Never),
  sensitive: Schema.optionalKey(Schema.Never),
  valueRedacted: Schema.optionalKey(Schema.Never),
  storedAs: Schema.optionalKey(Schema.Never),
}).annotate({
  description: "An HTTP MCP server declared in t3.json.",
});

const toVariables = (
  record: Readonly<Record<string, string>> | undefined,
): Array<McpServerVariable> =>
  record === undefined
    ? []
    : Object.entries(record).map(([name, value]) => ({ name, value, sensitive: false }));

const fromVariables = (
  variables: ReadonlyArray<McpServerVariable>,
): Record<string, string> | undefined =>
  variables.length === 0
    ? undefined
    : Object.fromEntries(variables.map((variable) => [variable.name, variable.value]));

type T3ProjectFileMcpStdioEntry = typeof T3ProjectFileMcpStdioServer.Type;
type T3ProjectFileMcpHttpEntry = typeof T3ProjectFileMcpHttpServer.Type;

const isStdioEntry = (
  entry: T3ProjectFileMcpStdioEntry | T3ProjectFileMcpHttpEntry,
): entry is T3ProjectFileMcpStdioEntry => entry.command !== undefined;

export const T3ProjectFileMcpServer = Schema.Union([
  T3ProjectFileMcpStdioServer,
  T3ProjectFileMcpHttpServer,
]).pipe(
  Schema.decodeTo(
    Schema.toType(McpServerConfig),
    SchemaTransformation.transform({
      decode: (entry): McpServerConfig => {
        if (isStdioEntry(entry)) {
          return {
            enabled: entry.enabled ?? true,
            transport: {
              type: "stdio",
              command: entry.command,
              args: entry.args ? [...entry.args] : [],
              env: toVariables(entry.env),
            },
          };
        }
        const oauth: McpServerOAuth | undefined =
          entry.oauth === undefined
            ? undefined
            : {
                clientId: entry.oauth.clientId,
                ...(entry.oauth.issuer === undefined ? {} : { issuer: entry.oauth.issuer }),
                ...(entry.oauth.tokenEndpoint === undefined
                  ? {}
                  : { tokenEndpoint: entry.oauth.tokenEndpoint }),
                ...(entry.oauth.clientSecret === undefined
                  ? {}
                  : { clientSecret: { value: entry.oauth.clientSecret, sensitive: false } }),
              };
        return {
          enabled: entry.enabled ?? true,
          transport: {
            type: "http",
            url: entry.url,
            headers: toVariables(entry.headers),
            ...(oauth === undefined ? {} : { oauth }),
          },
        };
      },
      encode: (config) => {
        if (config.transport.type === "stdio") {
          const env = fromVariables(config.transport.env);
          return {
            enabled: config.enabled,
            command: config.transport.command,
            ...(config.transport.args.length === 0 ? {} : { args: [...config.transport.args] }),
            ...(env === undefined ? {} : { env }),
          };
        }
        const headers = fromVariables(config.transport.headers);
        const oauth = config.transport.oauth;
        return {
          enabled: config.enabled,
          url: config.transport.url,
          ...(headers === undefined ? {} : { headers }),
          ...(oauth === undefined
            ? {}
            : {
                oauth: {
                  clientId: oauth.clientId,
                  ...(oauth.issuer === undefined ? {} : { issuer: oauth.issuer }),
                  ...(oauth.tokenEndpoint === undefined
                    ? {}
                    : { tokenEndpoint: oauth.tokenEndpoint }),
                  ...(oauth.clientSecret === undefined
                    ? {}
                    : { clientSecret: oauth.clientSecret.value }),
                },
              }),
        };
      },
    }),
  ),
);

export const T3ProjectFileMcpServers = Schema.Record(McpServerName, T3ProjectFileMcpServer)
  .check(
    Schema.makeFilter(
      (servers: Readonly<Record<string, McpServerConfig>>) =>
        Object.keys(servers).length <= T3_PROJECT_FILE_MAX_MCP_SERVERS
          ? true
          : `t3.json declares more than ${T3_PROJECT_FILE_MAX_MCP_SERVERS} MCP servers.`,
      {
        toJsonSchema: () => [{ maxProperties: T3_PROJECT_FILE_MAX_MCP_SERVERS }, true],
      },
    ),
  )
  .annotate({
    description:
      "Project-scoped MCP servers shared with everyone opening this repository in Rudy (requires explicit user approval before running).",
  });

export const T3ProjectFile = Schema.Struct({
  $schema: Schema.optionalKey(
    Schema.String.annotate({
      description: `URL of the JSON Schema for this file, typically "${T3_PROJECT_FILE_SCHEMA_URL}".`,
    }),
  ),
  iconPath: Schema.optionalKey(
    trimmedNonEmpty(
      {
        description:
          'Workspace-relative path to the project icon (e.g. "assets/logo.svg"). Checked before Rudy\'s built-in icon locations.',
      },
      T3_PROJECT_FILE_PATH_MAX_LENGTH,
    ),
  ),
  defaultThreadEnvMode: Schema.optionalKey(
    ThreadEnvMode.annotate({
      description:
        'Where new threads start for this repository: "worktree" for a fresh git worktree, "local" for the current checkout. A per-project setting in Rudy overrides this; when neither is set, the global default applies.',
    }),
  ),
  worktreeSubmodules: Schema.optionalKey(
    WorktreeSubmodules.annotate({
      description:
        'How new worktrees populate git submodules: "recursive" (the default) initializes nested submodules too, "top-level" initializes only those declared by this repository, and "none" leaves every submodule empty for a setup script to handle. A project or environment setting in Rudy overrides this.',
    }),
  ),
  ignoreRepositories: Schema.optionalKey(
    Schema.Array(Schema.String).annotate({
      description:
        "Repositories inside the project folder that Rudy should leave out of the project, as paths relative to it, such as vendor/big. They are then neither reviewed on their own nor given worktrees.",
    }),
  ),
  worktreeLayout: Schema.optionalKey(
    Schema.Struct({
      create: trimmedNonEmpty(
        {
          description:
            "Shell command that lays out a thread's folder for a project tracking several repositories, in place of Rudy's own worktrees and links. It runs in the project folder with T3_WORKTREE_ROOT (the folder to fill), T3_WORKTREE_PROJECT_PATH (where the project folder goes inside it), T3_WORKTREE_BRANCH, T3_WORKTREE_BASE, T3_WORKTREE_REPOSITORIES (the chosen repositories, one path per line) and T3_PROJECT_ROOT set. Each of the project's repositories it checks out at the same relative place is adopted as the thread's checkout of it, and must be a git worktree of that repository on T3_WORKTREE_BRANCH. It runs again when the folder goes missing, so it must cope with the branch already existing. It has ten minutes.",
        },
        T3_PROJECT_FILE_COMMAND_MAX_LENGTH,
      ),
      remove: Schema.optionalKey(
        trimmedNonEmpty(
          {
            description:
              "Shell command that takes the thread's folder down again, with the same variables. It can run on a folder that is partly gone, and should delete what create generated. Rudy removes the checkouts it leaves behind.",
          },
          T3_PROJECT_FILE_COMMAND_MAX_LENGTH,
        ),
      ),
    }).annotate({
      description:
        "Lets the project create and remove a worktree thread's folder itself, for layouts with shared build output or workspace metadata.",
    }),
  ),
  worktreeSparsePatternsPath: Schema.optionalKey(
    trimmedNonEmpty(
      {
        description:
          'Repository-relative path to a git sparse-checkout pattern file in non-cone syntax (e.g. ".t3/sparse-checkout"). New worktrees check out only the files it matches. Both files are read from the branch being checked out; a missing pattern file fails the worktree instead of checking out everything.',
      },
      T3_PROJECT_FILE_PATH_MAX_LENGTH,
    ),
  ),
  scripts: Schema.optionalKey(
    Schema.Array(T3ProjectFileScript)
      .annotate({
        description: "Project scripts shared with everyone who opens this repository in Rudy.",
      })
      .check(Schema.isMaxLength(T3_PROJECT_FILE_MAX_SCRIPTS)),
  ),
  mcpServers: Schema.optionalKey(T3ProjectFileMcpServers),
}).annotate({
  title: "T3 project file",
  description:
    "Checked-in project configuration for Rudy (t3.json at the repository root). See https://t3.codes for documentation.",
});
export type T3ProjectFile = typeof T3ProjectFile.Type;

/** Keys must be nullable in ServerSettings so both environment and project overrides can inherit t3.json. */
export const PROJECT_FILE_BACKED_SETTINGS = {
  defaultThreadEnvMode: { field: "defaultThreadEnvMode", builtIn: "local" },
  worktreeSubmodules: { field: "worktreeSubmodules", builtIn: "recursive" },
} as const satisfies {
  // providerInstances overrides individual fields, so it cannot use whole-setting file inheritance.
  readonly [K in ProjectScopedServerSettingKey & keyof ServerSettings]?: {
    readonly field: {
      readonly [F in keyof T3ProjectFile]: T3ProjectFile[F] extends
        | Exclude<ServerSettings[K], null>
        | undefined
        ? F
        : never;
    }[keyof T3ProjectFile];
    readonly builtIn: Exclude<ServerSettings[K], null>;
  };
};
export type ProjectFileBackedSettingKey = keyof typeof PROJECT_FILE_BACKED_SETTINGS;

export type ResolvedServerSettings = Omit<ServerSettings, ProjectFileBackedSettingKey> & {
  readonly [K in ProjectFileBackedSettingKey]: Exclude<ServerSettings[K], null>;
};
