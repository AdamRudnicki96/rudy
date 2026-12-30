import type { ProjectIconColor } from "@t3tools/contracts/project";
import { projectIconColorClassName } from "../projectIconColors";
import { cn } from "~/lib/utils";

const monogramSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function ProjectMonogram({
  text,
  color,
  className,
}: {
  readonly text: string;
  readonly color: ProjectIconColor;
  readonly className?: string | undefined;
}) {
  const singleGlyph = Array.from(monogramSegmenter.segment(text)).length === 1;
  // Two glyphs share the tile, so they sit a little smaller with room to breathe.
  const fontSize = singleGlyph ? 7.8 : 7.2;
  const textLength = singleGlyph ? 4.8 : 8.9;
  const baseline = singleGlyph ? 10.8 : 10.6;

  // Wrap the tile to avoid menu/button SVG margin trimming.
  return (
    <span
      aria-hidden="true"
      data-slot="project-monogram"
      className={cn("inline-flex size-4 shrink-0 items-center justify-center", className)}
    >
      <svg
        viewBox="0 0 16 16"
        className={cn(
          "size-full overflow-hidden rounded-[25%] font-mono select-none",
          projectIconColorClassName(color),
        )}
        style={{
          backgroundColor: "color-mix(in srgb, currentColor 14%, transparent)",
        }}
      >
        <text
          x="8"
          y={baseline}
          textAnchor="middle"
          fill="currentColor"
          className="font-mono"
          fontSize={fontSize}
          fontWeight="700"
          textLength={textLength}
          lengthAdjust="spacingAndGlyphs"
          textRendering="geometricPrecision"
        >
          {text}
        </text>
      </svg>
    </span>
  );
}
