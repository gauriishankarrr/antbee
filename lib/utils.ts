import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Text colour for an HTTP method label (plain text, no chip). */
export const METHOD_TEXT: Record<string, string> = {
  GET: 'text-blue-500', POST: 'text-green-500', PUT: 'text-orange-500', PATCH: 'text-yellow-600 dark:text-yellow-500', DELETE: 'text-red-500',
}
