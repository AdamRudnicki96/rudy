import { useGT } from "gt-react";

/** The guest's name above their message, where "Sent by Rudy" sits for server messages. */
export function GuestMessageName({ name }: { readonly name: string }) {
  const gt = useGT();
  return (
    // Keep the absolute sr-only label inside the timeline so it cannot extend the chat column.
    <p className="relative me-1 text-2xs text-guest-foreground">
      {name}
      <span className="sr-only">
        {" "}
        {gt({ context: "marks the sender of a message as a guest" })`(guest)`}
      </span>
    </p>
  );
}
