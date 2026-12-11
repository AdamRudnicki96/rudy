import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { requestConfirmDialog, resetConfirmDialogForTests } from "~/confirmDialog";
import { act, render } from "../../../test/render";
import { ConfirmDialogHost } from "../ConfirmDialogHost";

describe("dialog initial focus", () => {
  it.each([
    {
      label: "destructive opt-in",
      options: { variant: "destructive", initialFocus: "confirm" },
      focused: "Cancel",
      confirmed: false,
    },
    { label: "opt-in", options: { initialFocus: "confirm" }, focused: "Confirm", confirmed: true },
  ] as const)(
    "focuses $focused for a $label confirmation",
    async ({ options, focused, confirmed }) => {
      resetConfirmDialogForTests();
      await using _screen = await render(<ConfirmDialogHost />);
      let confirmation: Promise<boolean> | undefined;
      await act(() => {
        confirmation = requestConfirmDialog("Continue?", options);
      });

      await expect.element(page.getByRole("button", { name: focused, exact: true })).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      await expect(confirmation).resolves.toBe(confirmed);
    },
  );
});

describe("alert dialog dismissal", () => {
  it("cancels when the backdrop is pressed", async () => {
    resetConfirmDialogForTests();
    await using _screen = await render(<ConfirmDialogHost />);
    let confirmation: Promise<boolean> | undefined;
    await act(() => {
      confirmation = requestConfirmDialog("Continue?");
    });
    await expect.element(page.getByRole("alertdialog")).toBeVisible();

    await userEvent.click(document.body, { position: { x: 5, y: 5 } });

    await expect(confirmation).resolves.toBe(false);
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  });
});
