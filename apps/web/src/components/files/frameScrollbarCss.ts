const THUMB = "light-dark(rgb(217 217 217),rgb(255 255 255/36%))";
const THUMB_HOVER = "light-dark(rgb(191 191 191),rgb(255 255 255/45%))";

// srcdoc frames cannot inherit the host's --app-scrollbar-* tokens, so this mirrors the app
// scrollbar in index.css. It resolves against the frame document's own color-scheme.
export const FRAME_SCROLLBAR_CSS = `::-webkit-scrollbar{width:6px;height:6px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}::-webkit-scrollbar-thumb{background:transparent;border-radius:3px}:hover::-webkit-scrollbar-thumb{background:${THUMB}}::-webkit-scrollbar-thumb:hover,::-webkit-scrollbar-thumb:active{background:${THUMB_HOVER}}@supports not selector(::-webkit-scrollbar){*{scrollbar-width:thin;scrollbar-color:transparent transparent}:hover{scrollbar-color:${THUMB} transparent}}`;
