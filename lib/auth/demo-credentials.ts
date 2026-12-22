/**
 * A throwaway username and password for one demo sign-up. Both are made
 * in the browser from crypto.getRandomValues, sent once to the sign-in
 * provider and never shown, stored or logged: the demo lasts as long as
 * its session and its 24 hour sandbox.
 */

const HEX = "0123456789abcdef";
const PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function randomChars(alphabet: string, length: number, cryptoSource: Crypto): string {
  const bytes = new Uint8Array(length);
  cryptoSource.getRandomValues(bytes);
  // 256 is not a multiple of every alphabet length; the slight bias does not matter for a throwaway login.
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/** "demo_" and 16 hex characters: within the provider's 4 to 64 characters of letters, digits and underscores. */
export function demoUsername(cryptoSource: Crypto = globalThis.crypto): string {
  return `demo_${randomChars(HEX, 16, cryptoSource)}`;
}

/** 32 characters of letters and digits, about 185 bits. */
export function demoPassword(cryptoSource: Crypto = globalThis.crypto): string {
  return randomChars(PASSWORD_CHARS, 32, cryptoSource);
}
