/**
 * What a new password must be: 12 characters or more, and not one that's guessed first. One rule for the app
 * (src/lib/passwordRule.ts) and the PocketBase server (../passwords.pb.js).
 * Existing passwords keep working until they're changed. Plain JavaScript with no imports: PocketBase runs it too.
 */
const MIN = 12;
// PocketBase hashes with bcrypt, which reads 72 bytes at most.
const MAX_BYTES = 71;

// Words the most used passwords are built from. A password that is one of these plus digits and signs is refused.
const COMMON = (
  'password passwort passcode passw0rd pass secret letmein welcome login admin administrator root user guest master default changeme ' +
  'qwerty qwertyuiop qwertz azerty asdfgh asdfghjkl zxcvbn zxcvbnm qazwsx qazwsxedc qwer asdf zxcv abc abcd abcde abcdef abcdefg ' +
  'iloveyou loveyou iloveu lovely love trustno sunshine princess dragon monkey football baseball basketball soccer hockey superman ' +
  'batman spiderman pokemon starwars naruto shadow michael jordan jennifer jessica ashley daniel charlie thomas george andrew matthew ' +
  'anthony joshua robert hunter killer freedom whatever computer internet google facebook samsung summer winter spring autumn ' +
  'january february march april june july august september october november december monday friday sunday flower cookie chocolate ' +
  'cheese pepper ginger hello helloworld test testing testtest temp temporary access server system company office hospital ' +
  'medical medic paramedic ambulance dispatch dispatcher emergency emt ems fire firefighter rescue event crowdcad crowd cad ' +
  'correcthorsebatterystaple opensesame thisismypassword mypassword newpassword'
).split(' ');

const RUNS = ['abcdefghijklmnopqrstuvwxyz', '01234567890123456789', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm', '1q2w3e4r5t6y7u8i9o0p'];
const LOOKALIKES = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

function bytes(text) {
  let n = 0;
  for (const char of text) {
    const code = char.codePointAt(0);
    n += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return n;
}

/** The text's shortest repeating part: "abcabcabcab" is "abc". */
function repeated(text) {
  for (let size = 1; size <= text.length / 2; size++) {
    if (text === text.slice(0, size).repeat(Math.ceil(text.length / size)).slice(0, text.length)) return text.slice(0, size);
  }
  return text;
}

/** Whether the text is made only of common words, one after another. */
function onlyCommonWords(text) {
  const reach = [true];
  for (let end = 1; end <= text.length; end++) {
    reach[end] = COMMON.some((word) => word.length <= end && reach[end - word.length] && text.slice(end - word.length, end) === word);
  }
  return reach[text.length];
}

/** Whether the text is keyboard or counting runs of 4 or more: "1234qwer5678". */
function onlyRuns(text) {
  let at = 0;
  while (at < text.length) {
    let size = 0;
    for (const run of RUNS) {
      for (const line of [run, run.split('').reverse().join('')]) {
        let n = 0;
        while (at + n < text.length && line.includes(text.slice(at, at + n + 1))) n++;
        if (n > size) size = n;
      }
    }
    if (size < 4) return false;
    at += size;
  }
  return true;
}

function isCommon(password) {
  const lower = password.toLowerCase();
  const part = repeated(lower);
  if (part.length <= 4 || onlyRuns(part)) return true;
  // Without the digits and signs around and between words, as typed and with look-alikes read as letters.
  const typed = lower.replace(/[^a-z]/g, '');
  const read = lower.replace(/^[^a-z@$]+|[^a-z]+$/g, '').replace(/[013457@$!]/g, (c) => LOOKALIKES[c]).replace(/[^a-z]/g, '');
  // Letters outside a-z count as something of the person's own.
  if (/[^\x00-\x7f]/.test(lower)) return false;
  // Digits and signs alone, unless there are plenty of them.
  if (!typed) return part.length < 16;
  return [typed, read].some((text) => text.length > 0 && onlyCommonWords(repeated(text)));
}

/** Why a password can't be used, as a sentence to show, or null when it's fine. */
function passwordProblem(password) {
  const value = String(password || '');
  if (Array.from(value).length < MIN) return `Use at least ${MIN} characters. A few unrelated words work well.`;
  if (bytes(value) > MAX_BYTES) return `Use a shorter password (${MAX_BYTES} characters at most).`;
  if (isCommon(value)) return 'That password is too easy to guess. A few unrelated words work well.';
  return null;
}

module.exports = { MIN_PASSWORD: MIN, passwordProblem };
