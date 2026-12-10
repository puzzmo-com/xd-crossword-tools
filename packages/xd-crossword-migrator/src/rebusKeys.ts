const charRange = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCharCode(from + i))

/**
 * Characters which can become a new rebus key, in the order they are used. They start with the symbols Puzzmo's
 * crossword gives rebuses, circled numbers (❶–❿, ➀–➉, ➊–➓) and then stars and flowers (✪–❋), then ①–⑳. Unlike digits
 * they don't look like part of an answer. They're all in the BMP, as 14.x splits grid rows by UTF-16 code unit.
 */
export const REBUS_KEY_CANDIDATES = [...charRange(0x2776, 0x2793), ...charRange(0x272a, 0x274b), ...charRange(0x2460, 0x2473)]
