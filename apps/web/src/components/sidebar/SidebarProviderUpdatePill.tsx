import { Spinner } from "~/components/ui/spinner";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";
import type { ServerProvider } from "@t3tools/contracts/server";
import { CircleCheckIcon, DownloadIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useEffect, useEffectEvent, useState, type CSSProperties } from "react";

import {
  primaryServerProvidersAtom,
  primaryServerProvidersIgnoringCheckedAtAtom,
} from "../../state/server";
import { getProviderUpdateSidebarPillView } from "../ProviderUpdateLaunchNotification.logic";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const PROVIDER_UPDATE_PILL_STYLES = {
  loading:
    "bg-sidebar-control-surface text-sidebar-foreground group-has-[button[data-provider-update-main]:hover]/provider-update:bg-sidebar-row-hover",
  success:
    "bg-sidebar-control-surface text-sidebar-foreground group-has-[button[data-provider-update-main]:hover]/provider-update:bg-sidebar-row-hover",
  warning:
    "bg-warning/12 text-warning-foreground group-has-[button[data-provider-update-main]:hover]/provider-update:bg-warning/18",
  error:
    "bg-destructive/12 text-destructive-foreground group-has-[button[data-provider-update-main]:hover]/provider-update:bg-destructive/18",
} as const;

const PROVIDER_UPDATE_PILL_PROGRESS_STYLES = {
  success: "bg-foreground/8",
  warning: "bg-warning/14",
  error: "bg-destructive/14",
} as const;

function latestProviderCheckedAt(
  providers: ReadonlyArray<Pick<ServerProvider, "checkedAt">>,
): string | undefined {
  return providers.reduce<string | undefined>(
    (latest, provider) =>
      latest === undefined || provider.checkedAt > latest ? provider.checkedAt : latest,
    undefined,
  );
}

export function SidebarProviderUpdatePill() {
  const gt = useGT();
  const messages = useMessages();
  const navigate = useNavigate();
  const [dismissedKeys, setDismissedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [visibleAfterIso, setVisibleAfterIso] = useState<string | undefined>();
  // Read live check times once to seed the visibility cutoff, then ignore check-time-only pushes.
  const providers = useAtomValue(
    visibleAfterIso === undefined
      ? primaryServerProvidersAtom
      : primaryServerProvidersIgnoringCheckedAtAtom,
  );
  const effectiveVisibleAfterIso = visibleAfterIso ?? latestProviderCheckedAt(providers);
  const view = getProviderUpdateSidebarPillView(
    providers,
    {
      ...(effectiveVisibleAfterIso !== undefined
        ? { visibleAfterIso: effectiveVisibleAfterIso }
        : {}),
      dismissedKeys,
    },
    messages,
  );

  if (visibleAfterIso === undefined && effectiveVisibleAfterIso !== undefined) {
    setVisibleAfterIso(effectiveVisibleAfterIso);
  }

  const openProviderSettings = () => {
    void navigate({ to: "/settings/providers" });
  };
  const dismissAfterVisibleMs = view?.dismissAfterVisibleMs;
  const viewKey = view?.key ?? null;
  const showDismissProgress = dismissAfterVisibleMs !== undefined && view?.tone !== "loading";

  const dismiss = (keys: ReadonlyArray<string>) => {
    if (keys.length > 0) {
      setDismissedKeys((previous) => new Set([...previous, ...keys]));
    }
  };
  const dismissAfterVisible = useEffectEvent(() => dismiss(view?.dismissKeys ?? []));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- timer that dismisses the pill after it has been visible for dismissAfterVisibleMs
  useEffect(() => {
    if (!dismissAfterVisibleMs || !viewKey) {
      return;
    }
    const timeoutId = window.setTimeout(dismissAfterVisible, dismissAfterVisibleMs);
    return () => window.clearTimeout(timeoutId);
  }, [dismissAfterVisibleMs, viewKey]);

  if (!view) {
    return null;
  }

  return (
    <div
      className={`group/provider-update relative mx-(--sidebar-row-content-inset) flex min-h-7 shrink-0 items-center overflow-hidden rounded-lg text-2xs leading-4 font-medium ${
        PROVIDER_UPDATE_PILL_STYLES[view.tone]
      }`}
    >
      {showDismissProgress ? (
        <div
          key={view.key}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 w-full origin-left scale-x-0 motion-safe:transition-transform motion-safe:duration-(--provider-update-pill-dismiss-ms) motion-safe:ease-linear motion-safe:starting:scale-x-100 border-r border-current/15 inset-shadow-2xs inset-shadow-white/8 ${
            PROVIDER_UPDATE_PILL_PROGRESS_STYLES[view.tone]
          }`}
          style={
            {
              "--provider-update-pill-dismiss-ms": `${dismissAfterVisibleMs}ms`,
            } as CSSProperties
          }
        />
      ) : null}
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            aria-label={view.description}
            data-provider-update-main
            className="relative z-[1] flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
            onClick={openProviderSettings}
          >
            {view.tone === "loading" ? (
              <Spinner size="sm" className="shrink-0" />
            ) : view.tone === "success" ? (
              <CircleCheckIcon className="size-3.5 shrink-0" />
            ) : view.tone === "error" ? (
              <TriangleAlertIcon className="size-3.5 shrink-0" />
            ) : (
              <DownloadIcon className="size-3.5 shrink-0" />
            )}
            <span className="min-w-0 wrap-break-word">{view.title}</span>
          </button>
        }
        label={view.description}
      />
      {view.dismissible && (
        <SharedTooltipTrigger
          render={
            <button
              type="button"
              aria-label={gt`Dismiss provider update notice`}
              className="relative z-[1] mr-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-70 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => dismiss(view.dismissKeys ?? [])}
            >
              <XIcon className="size-3.5 shrink-0" />
            </button>
          }
          label={
            <>
              <T>Dismiss until provider status changes</T>
            </>
          }
        />
      )}
    </div>
  );
}
