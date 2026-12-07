/**
 * Runtime identity that keeps Rudy installable beside T3 Code. If the bundle id, URL scheme,
 * or profile names overlap upstream, macOS LaunchServices and Electron's single-instance lock
 * treat both apps as one installation.
 */
export const APP_IDENTITY = {
  baseName: "Rudy",
  serviceName: "rudy",
  bundleId: "com.adamrudnicki96.rudy",
  scheme: "rudy",
  developmentScheme: "rudy-dev",
  homeDirectoryName: ".rudy",
  userDataDirectoryName: "rudy",
  developmentUserDataDirectoryName: "rudy-dev",
} as const;

export const APP_LINK_PROTOCOLS = [
  `${APP_IDENTITY.scheme}:`,
  `${APP_IDENTITY.developmentScheme}:`,
] as const;
