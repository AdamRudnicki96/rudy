import { useGT } from "gt-react";
import { SearchIcon, XIcon } from "lucide-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "./button";
import { Input, type InputProps } from "./input";
import { Spinner } from "./spinner";

/** The one search look: also used directly by triggers that open search (the title bar). */
const searchFieldFrameClassName =
  "relative flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground shadow-xs/5 transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/24 focus-within:ring-inset sm:h-8 has-disabled:opacity-64 dark:bg-input/32";

/** Classes for an unstyled input placed inside `SearchFieldFrame`. */
const searchFieldInputClassName =
  "min-w-0 flex-1 bg-transparent [&_input]:h-auto [&_input]:px-0 [&_input]:font-sans [&_input]:leading-normal";

export interface SearchFieldFrameProps extends ComponentProps<"label"> {
  isBusy?: boolean;
  /** Lifts the field off the content it floats over, like a find bar. */
  isFloating?: boolean;
}

function SearchFieldFrame({
  isBusy = false,
  isFloating = false,
  className,
  children,
  ...props
}: SearchFieldFrameProps): ReactElement {
  return (
    <label
      className={cn(searchFieldFrameClassName, "cursor-text", isFloating && "shadow-lg", className)}
      data-slot="search-field"
      {...props}
    >
      {isBusy ? (
        <Spinner aria-hidden size="md" tone="muted" className="shrink-0" />
      ) : (
        <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      )}
      {children}
    </label>
  );
}

export interface SearchFieldProps extends Omit<InputProps, "size" | "unstyled" | "className"> {
  className?: string | undefined;
  isBusy?: boolean;
  isFloating?: boolean;
  /** Shown as an × button while the field has text. */
  onClear?: (() => void) | undefined;
  clearLabel?: string | undefined;
  /** Extra controls after the input, such as a shortcut hint or a count. */
  trailing?: ReactNode;
}

function SearchField({
  className,
  isBusy = false,
  isFloating = false,
  onClear,
  clearLabel,
  trailing,
  type = "search",
  ...inputProps
}: SearchFieldProps): ReactElement {
  const gt = useGT();
  const hasText = typeof inputProps.value === "string" && inputProps.value !== "";

  const handleClear = (): void => {
    onClear?.();
  };

  return (
    <SearchFieldFrame isBusy={isBusy} isFloating={isFloating} className={className}>
      <Input {...inputProps} type={type} unstyled className={searchFieldInputClassName} />
      {onClear && hasText ? (
        <Button
          type="button"
          size="icon-micro"
          variant="ghost-muted"
          className="shrink-0"
          aria-label={clearLabel ?? gt`Clear search`}
          onClick={handleClear}
        >
          <XIcon className="size-3" />
        </Button>
      ) : null}
      {trailing}
    </SearchFieldFrame>
  );
}

export { SearchField, SearchFieldFrame, searchFieldFrameClassName, searchFieldInputClassName };
