import { useAtom, useAtomValue } from "@effect/atom-react";
import { environmentDraftAtom } from "@t3tools/client-runtime/environment-editing";
import {
  canRemoveRoute,
  type ConnectionRoute,
  canEditRouteAddress,
  connectionRouteAddress,
  connectionRouteId,
  connectionRouteLabelText,
  connectionRoutes,
  type EnvironmentPresentation,
  isLearned,
  routeHttpBaseUrl,
} from "@t3tools/client-runtime/connection";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { rowMoves } from "@t3tools/client-runtime/grouped-row-drag";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { msg } from "gt-i18n";
import { useNavigation, useRoute } from "nitro-ui-navigation";
import { useState } from "react";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import type { SettingsRoutes } from "../../routes.ts";
import {
  environmentCatalog,
  environmentPresentations,
  updateBearerConnection,
} from "../../state/environments.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { useTheme } from "../../ui/theme.ts";
import { confirm, dismissKeyboard } from "../../ui/uikit.ts";
import { FieldRow, Note, SettingsPage } from "./controls.tsx";
import { showReason } from "./ProblemRow.tsx";

/** One way to reach an environment: its address, where it came from, and its actions. */
export function EnvironmentRouteScreen() {
  const m = useMessages();
  const { environmentId, routeId } = useRoute().params as SettingsRoutes["EnvironmentRoute"];
  const presentation = useAtomValue(environmentPresentations.presentationAtom(environmentId));
  const routes = presentation === null ? [] : connectionRoutes(presentation.entry);
  const route = routes.find(({ target }) => connectionRouteId(target) === routeId);
  if (presentation === null || route === undefined) {
    return (
      <>
        <NavigationBar itemStyle="standard" />
        <SettingsPage>
          <Note>{m(msg("This route is no longer saved on this device."))}</Note>
        </SettingsPage>
      </>
    );
  }
  return <Route presentation={presentation} routes={routes} route={route} />;
}

const failureText = (result: Extract<AtomCommandResult<unknown, unknown>, { _tag: "Failure" }>) =>
  errorDisplayMessage(squashAtomCommandFailure(result), mNow) ??
  mNow(msg("The action could not be completed. Try again."));

function Route(props: {
  readonly presentation: EnvironmentPresentation;
  readonly routes: ReadonlyArray<ConnectionRoute>;
  readonly route: ConnectionRoute;
}) {
  const m = useMessages();
  const theme = useTheme();
  const navigation = useNavigation();
  const { presentation, routes, route } = props;
  const { environmentId } = presentation.entry.target;
  const routeId = connectionRouteId(route.target);
  const label = connectionRouteLabelText(route, m);
  const address = connectionRouteAddress(route);
  // Only the address someone typed can change.
  const editable = canEditRouteAddress(presentation.entry, routeId);
  const saved = routeHttpBaseUrl(route) ?? "";
  const [draft, setDraft] = useAtom(environmentDraftAtom(environmentId, `address:${routeId}`));
  const [busy, setBusy] = useState<"save" | null>(null);
  const changed = editable && draft !== null && draft.trim() !== "" && draft.trim() !== saved;
  const save = async () => {
    if (draft === null || busy !== null) return;
    dismissKeyboard();
    setBusy("save");
    const result = await runAtomCommand(
      appAtomRegistry,
      updateBearerConnection,
      { environmentId, httpBaseUrl: draft.trim() },
      { reportFailure: false },
    );
    setBusy(null);
    if (result._tag === "Success") {
      // An address typed while this one was saved is kept.
      setDraft((current) => (current === draft ? null : current));
      if (navigation.isFocused()) navigation.goBack();
    } else if (!isAtomCommandInterrupted(result)) {
      void showReason(mNow(msg("Address not saved")), failureText(result));
    }
  };

  const remove = async () => {
    const confirmed = await confirm({
      title: m(msg`Remove ${{ route: label }}?`),
      message: address ?? "",
      confirmText: m(msg("Remove")),
      destructive: true,
    });
    if (!confirmed) return;
    const result = await runAtomCommand(
      appAtomRegistry,
      environmentCatalog.removeRoute,
      { environmentId, routeId },
      { reportFailure: false },
    );
    if (result._tag === "Success") {
      if (navigation.isFocused()) navigation.goBack();
    } else if (!isAtomCommandInterrupted(result)) {
      void showReason(mNow(msg("Could not remove the route")), failureText(result));
    }
  };

  // The order without dragging, for screen readers.
  const ids = routes.map(({ target }) => connectionRouteId(target));
  const index = ids.indexOf(routeId);
  const moves = rowMoves({ index, count: ids.length }).map(({ id, title, to }) => ({
    id,
    title: m(title),
    icon: id === "up" || id === "top" ? "arrow.up" : "arrow.down",
    onPress: () => {
      const next = ids.filter((other) => other !== routeId);
      next.splice(to, 0, routeId);
      void runAtomCommand(appAtomRegistry, environmentCatalog.reorderRoutes, {
        environmentId,
        routeIds: next,
      });
    },
  }));

  return (
    <>
      <NavigationBar
        itemStyle="standard"
        title={{ text: label }}
        {...(moves.length === 0 || changed
          ? {}
          : { menu: { title: m(msg("Route order")), items: moves } })}
        {...(changed
          ? {
              confirm: {
                label: m(msg("Save")),
                busyLabel: busy === "save" ? m(msg("Saving…")) : undefined,
                onPress: () => void save(),
              },
            }
          : {})}
      />
      <SettingsPage lazy>
        <GroupedSection key="route" separated>
          {editable ? (
            <FieldRow
              key="address"
              grouped
              label={m(msg("Address"))}
              placeholder="192.168.1.100:8080"
              defaultValue={draft ?? saved}
              verbatim
              disabled={busy !== null}
              onChange={setDraft}
            />
          ) : address === null ? null : (
            <GroupedRow key="address" title={m(msg("Address"))} detail={address} />
          )}
          <GroupedRow
            key="added"
            title={m(msg({ context: "how a route was added" })`Added`)}
            detail={
              isLearned(route)
                ? m(msg({ context: "how a route was added" })`Automatically`)
                : m(msg({ context: "how a route was added" })`By pairing`)
            }
          />
        </GroupedSection>
        {canRemoveRoute(routes, route) ? (
          <GroupedSection key="remove">
            <GroupedRow
              icon="trash"
              title={m(msg("Remove route"))}
              tint={theme.danger}
              disabled={busy !== null}
              onPress={() => void remove()}
            />
          </GroupedSection>
        ) : null}
      </SettingsPage>
    </>
  );
}
