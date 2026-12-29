/**
 * Joins conditional class names into a single space-delimited string.
 * Avoids pulling in extra runtime dependencies for simple class composition.
 */
export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}
