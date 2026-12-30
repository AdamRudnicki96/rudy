const DIALOG_BACKDROP_CLASS = "fixed inset-0 z-50";
const DIALOG_MEDIA_BACKDROP_CLASS = `${DIALOG_BACKDROP_CLASS} bg-black/75`;

// Placement only, without the open and close motion.
const DIALOG_POPUP_LAYOUT_CLASS =
  "relative flex min-h-0 w-full min-w-0 flex-col outline-none [-webkit-app-region:no-drag]";

const DIALOG_POPUP_BASE_CLASS = `-translate-y-[calc(1.25rem*var(--nested-dialogs))] ${DIALOG_POPUP_LAYOUT_CLASS} scale-[calc(1-0.1*var(--nested-dialogs))] opacity-[calc(1-0.1*var(--nested-dialogs))] will-change-transform data-nested-dialog-open:origin-top`;

const DIALOG_SURFACE_CLASS =
  "rounded-xl border bg-popover shadow-[0_16px_48px_-12px_rgb(0_0_0/0.45)] dark:shadow-[inset_0_1px_rgb(255_255_255/0.04),0_20px_56px_-16px_rgb(0_0_0/0.85)]";
const DIALOG_POPUP_CLASS = `${DIALOG_SURFACE_CLASS} ${DIALOG_POPUP_BASE_CLASS}`;
const DIALOG_MEDIA_POPUP_CLASS = `${DIALOG_POPUP_BASE_CLASS} max-h-[92vh] w-auto max-w-[92vw] overflow-visible rounded-none border border-transparent bg-transparent p-0 shadow-none`;

const DIALOG_MOBILE_SHEET_CLASS =
  "max-sm:max-w-none max-sm:rounded-none max-sm:border-x-0 max-sm:border-t max-sm:border-b-0 max-sm:opacity-[calc(1-min(var(--nested-dialogs),1))]";

export {
  DIALOG_BACKDROP_CLASS,
  DIALOG_MEDIA_BACKDROP_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
  DIALOG_POPUP_LAYOUT_CLASS,
  DIALOG_MEDIA_POPUP_CLASS,
  DIALOG_SURFACE_CLASS,
};
