export interface StartupTraceSink {
  markStartupPhase(phase: string): void;
  markLiveThreadShellSubmitted(): void;
}

let sink: StartupTraceSink | undefined;
let liveShellSubmitted = false;
let firstThreadRowsSubmitted = false;
const submittedEnvironments = new Set<string>();

export function setStartupTraceSink(next: StartupTraceSink): void {
  sink = next;
}

export function markEnvironmentShellSubmitted(environmentId: string, registration: string): void {
  if (liveShellSubmitted || submittedEnvironments.has(environmentId)) return;
  submittedEnvironments.add(environmentId);
  markStartupPhase(`Environment shell submitted (${registration})`);
}

export function markStartupPhase(phase: string): void {
  if (!liveShellSubmitted) sink?.markStartupPhase(phase);
}

export function markFirstThreadRowsSubmitted(): void {
  if (firstThreadRowsSubmitted) return;
  firstThreadRowsSubmitted = true;
  markStartupPhase("First Chats thread rows submitted");
  markPerf("home-rows-committed");
  // The native list applies the rows it was given before the next frame.
  requestAnimationFrame(() => markPerf("home-rows-loaded"));
}

/**
 * A milestone under the name `apps/mobile`'s probe gives it, so both apps report the same
 * points. Unlike a startup phase it is still recorded after the first live shell, which a
 * return to the foreground needs.
 */
export function markPerf(name: string): void {
  sink?.markStartupPhase(name);
}

export function markLiveThreadShellSubmitted(): void {
  if (liveShellSubmitted) return;
  liveShellSubmitted = true;
  submittedEnvironments.clear();
  sink?.markLiveThreadShellSubmitted();
}

export function startupTraceIsActive(): boolean {
  return !liveShellSubmitted;
}
