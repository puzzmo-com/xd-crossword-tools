import { createLanguageService } from "xd-crossword-language-service"

/**
 * One language service for the site: the editor's markers, hovers and quick fixes, and the Problems tab, all use it.
 * It keeps the last file it read, so they share one parse of each version
 */
export const xdService = createLanguageService()
