/**
 * Sizes that are measured on the page and then change the page. Each of them has to come to rest:
 * a size that takes away its own reason flickers for ever, or stops the whole game.
 */

/** What a scrollbar leaves of a width, whether it shows or not. For pictures that get taller with their box: otherwise it grows, the scrollbar comes, it shrinks, the scrollbar goes, and so on. */
export const beside = (width, outer) => Math.min(width, outer - 17);

/**
 * The size of the letters in the terminal. Server tools draw their tables for 80 columns, so the usual size gives way a little when the window has fewer. A bigger size that was chosen stays.
 * room: width in px. letter: width of one letter at the size `now`. fresh: the room or the chosen size has just changed.
 * Measured widths are a hair off from size to size, so two sizes can each ask for the other. That is why letters only ever get smaller while the room stays the same.
 */
export function letterSize({ room, letter, now, size, usual, fresh }) {
  const want = size > usual ? size : Math.min(size, Math.max(13, Math.floor(room / 80 / letter * now * 4) / 4));
  return want < now - 0.01 || (fresh && want > now + 0.01) ? want : now;
}
