# Ghostty patches

Both the web and Android builds apply these to the pinned Ghostty checkout.

- `0001-fetch-aro-eagerly.patch`: Ghostty lists `aro` as lazy while its `translate-c` package needs
  the same hash eagerly from another URL, and Zig 0.17 crashes while fetching the two
  ("General protection exception", or a segfault at `0xaaaaaaaaaaaaaaaa`). Drop it when a newer
  Ghostty pin builds from an empty Zig cache without it.
