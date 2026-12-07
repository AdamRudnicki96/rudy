export function shouldIncludeEditContextMenuItems(args: {
  readonly isBrowserContents: boolean;
  readonly isEditable: boolean;
  readonly editFlags: {
    readonly canCut: boolean;
    readonly canCopy: boolean;
    readonly canPaste: boolean;
  };
}): boolean {
  // A preview is a browser page: Reload and the edit roles stay.
  if (args.isBrowserContents) return true;
  // canSelectAll is true for the whole document. An edit-role menu on that
  // flag alone is the system text menu, including Ask Siri on macOS, over chrome.
  if (args.isEditable) return true;
  if (args.editFlags.canCut) return true;
  if (args.editFlags.canCopy) return true;
  return args.editFlags.canPaste;
}
