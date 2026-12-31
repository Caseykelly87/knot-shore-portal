/**
 * Who did something, as triage pages show it. Pure, and safe in the
 * browser: the forms use it too.
 *
 * The API returns the sign-in provider's user id for every actor, author
 * and acknowledger. The page never prints that id. Instead:
 *
 * - the signed-in user reads as "you", known from their own session;
 * - any other member reads as "member" and a four-character tag made
 *   from a hash of the id, such as "member K7QD", the same tag on every
 *   page, so two members can be told apart without showing either id;
 * - a write made by a database role ("db:" and the role name, as
 *   migration 0008 records maintenance writes) reads as "database
 *   maintenance".
 *
 * No name is looked up at the sign-in provider, so a page costs no extra
 * call. The tag is a label, not a secret: it cannot be turned back into
 * the id, and two ids sharing a tag is about one chance in a million.
 */

/** Letters and digits that cannot be misread for one another (no I, L, O, U, 0, 1). */
const TAG_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const TAG_LENGTH = 4;

/** 32-bit FNV-1a over the id's UTF-16 code units. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** The short, stable tag for a member's id. */
export function memberTag(userId: string): string {
  let n = fnv1a(userId);
  let tag = "";
  for (let i = 0; i < TAG_LENGTH; i += 1) {
    tag += TAG_ALPHABET[n % TAG_ALPHABET.length];
    n = Math.floor(n / TAG_ALPHABET.length);
  }
  return tag;
}

export interface PersonLabelOptions {
  /** Start with a capital, for a label that opens a line. */
  capital?: boolean;
}

/**
 * The label for one actor id. currentUserId is the signed-in user's own
 * id, or null when it is not known, in which case nobody reads as "you".
 */
export function personLabel(
  actorId: string | null | undefined,
  currentUserId: string | null | undefined,
  options: PersonLabelOptions = {},
): string {
  let label: string;
  if (!actorId) label = "an unknown member";
  else if (currentUserId && actorId === currentUserId) label = "you";
  else if (actorId.startsWith("db:")) label = "database maintenance";
  else label = `member ${memberTag(actorId)}`;
  return options.capital ? label.charAt(0).toUpperCase() + label.slice(1) : label;
}
