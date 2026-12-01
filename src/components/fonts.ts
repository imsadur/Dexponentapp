/**
 * The resolved UI font stack (Geist → Inter → system) for canvas-drawn UI such as charts,
 * which can't read CSS variables. Falls back to Inter during server render.
 */
export function uiFontFamily(): string {
  if (typeof document === "undefined") return "Inter, system-ui, sans-serif";
  return getComputedStyle(document.body).fontFamily || "Inter, system-ui, sans-serif";
}
