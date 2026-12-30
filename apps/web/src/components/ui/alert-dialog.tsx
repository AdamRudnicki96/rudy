import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useRender } from "@base-ui/react/use-render";

import { cn } from "~/lib/utils";
import {
  DIALOG_BACKDROP_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
} from "~/components/ui/dialog-styles";
import {
  ControlledOpenContext,
  DialogAction,
  renderRetainedPopup,
  useDialogActionInitialFocus,
} from "~/components/ui/dialog";
import { startDialogDrag } from "~/components/ui/dialog-drag";
import { PopupActionsProvider, usePopupActionsRef } from "./open-popups";
import { usePortalContainer } from "./portal-container";

// Base UI's alert dialog root never closes on a backdrop press. Its parts are the dialog parts,
// so a dialog root keeps them working and lets a press outside dismiss it like every other modal.
function AlertDialog<Payload>(props: AlertDialogPrimitive.Root.Props<Payload>) {
  const actionsRef = usePopupActionsRef(props.actionsRef);
  return (
    <ControlledOpenContext value={props.open}>
      <PopupActionsProvider value={actionsRef}>
        <DialogPrimitive.Root {...props} actionsRef={actionsRef} />
      </PopupActionsProvider>
    </ControlledOpenContext>
  );
}

const AlertDialogPortal = AlertDialogPrimitive.Portal;

function AlertDialogBackdrop({ className, ...props }: AlertDialogPrimitive.Backdrop.Props) {
  return (
    <AlertDialogPrimitive.Backdrop
      forceRender
      className={cn(DIALOG_BACKDROP_CLASS, className)}
      data-slot="alert-dialog-backdrop"
      {...props}
    />
  );
}

function AlertDialogViewport({ className, ...props }: AlertDialogPrimitive.Viewport.Props) {
  return (
    <AlertDialogPrimitive.Viewport
      // Electron drag regions ignore z-index, so without no-drag a click over a header drag strip never reaches the page.
      className={cn(
        "fixed inset-0 z-50 grid grid-rows-[1fr_auto_1fr] justify-items-center p-4 [-webkit-app-region:no-drag]",
        className,
      )}
      data-slot="alert-dialog-viewport"
      {...props}
    />
  );
}

function AlertDialogPopup({
  className,
  bottomStickOnMobile = true,
  portalContainer,
  onPointerDown,
  ...props
}: AlertDialogPrimitive.Popup.Props & {
  bottomStickOnMobile?: boolean;
  portalContainer?: AlertDialogPrimitive.Portal.Props["container"];
}) {
  const inheritedContainer = usePortalContainer();
  const { popupRef, initialFocus } = useDialogActionInitialFocus();
  const popup = useRender({
    ref: popupRef,
    render: (
      <AlertDialogPrimitive.Popup
        className={cn(
          DIALOG_POPUP_CLASS,
          "row-start-2 max-h-full max-w-lg text-popover-foreground",
          bottomStickOnMobile && DIALOG_MOBILE_SHEET_CLASS,
          className,
        )}
        data-slot="alert-dialog-popup"
        role="alertdialog"
        initialFocus={initialFocus}
        render={renderRetainedPopup}
        onPointerDown={(event) => {
          onPointerDown?.(event);
          startDialogDrag(event);
        }}
        {...props}
      />
    ),
  });
  return (
    <AlertDialogPortal container={portalContainer ?? inheritedContainer}>
      <AlertDialogBackdrop />
      <AlertDialogViewport
        className={cn(bottomStickOnMobile && "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12")}
      >
        {popup}
      </AlertDialogViewport>
    </AlertDialogPortal>
  );
}

function AlertDialogHeader({
  className,
  icon,
  iconTone = "default",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: React.ReactNode;
  iconTone?: "default" | "destructive";
}) {
  if (icon === undefined) {
    return (
      <div
        className={cn(
          "flex min-h-0 cursor-default select-none flex-col gap-1.5 px-5 pt-4 pb-3 text-left",
          className,
        )}
        data-slot="alert-dialog-header"
        {...props}
      >
        {children}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex min-h-0 cursor-default select-none items-start gap-3.5 px-5 pt-5 pb-5 text-left",
        className,
      )}
      data-slot="alert-dialog-header"
      {...props}
    >
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4.5",
          iconTone === "destructive"
            ? "bg-destructive/16 text-destructive-foreground"
            : "bg-primary/14 text-primary-text",
        )}
        aria-hidden
      >
        {icon}
      </span>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 pt-px [&_[data-slot=alert-dialog-title]]:text-[14px]">
        {children}
      </div>
    </div>
  );
}

function AlertDialogFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare" | "strip";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-5 sm:flex-row sm:flex-wrap sm:justify-end",
        variant === "default" && "pt-2 pb-4",
        variant === "bare" && "pb-4",
        variant === "strip" &&
          "border-t border-foreground/7 bg-foreground/[0.025] py-2.5 sm:items-center sm:rounded-b-[calc(var(--radius-xl)-1px)] sm:pe-3.5",
        className,
      )}
      data-slot="alert-dialog-footer"
      {...props}
    />
  );
}

function AlertDialogTitle({ className, ...props }: AlertDialogPrimitive.Title.Props) {
  return (
    <AlertDialogPrimitive.Title
      className={cn("wrap-anywhere shrink-0 font-semibold text-sm leading-snug", className)}
      data-slot="alert-dialog-title"
      {...props}
    />
  );
}

function AlertDialogDescription({ className, ...props }: AlertDialogPrimitive.Description.Props) {
  return (
    <AlertDialogPrimitive.Description
      className={cn(
        "wrap-anywhere max-h-[min(24rem,60dvh)] min-h-0 overflow-y-auto overscroll-contain text-muted-foreground text-[13px] select-text",
        className,
      )}
      data-slot="alert-dialog-description"
      {...props}
    />
  );
}

function AlertDialogClose(props: AlertDialogPrimitive.Close.Props) {
  return <AlertDialogPrimitive.Close data-slot="alert-dialog-close" {...props} />;
}

export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogBackdrop,
  AlertDialogBackdrop as AlertDialogOverlay,
  AlertDialogPopup,
  AlertDialogPopup as AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogClose,
  DialogAction as AlertDialogAction,
  AlertDialogViewport,
};
