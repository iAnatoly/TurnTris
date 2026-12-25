export const HANDLE_MIN_LEN = 2;
export const HANDLE_MAX_LEN = 16;

const HANDLE_ALLOWED_RE = /^[A-Za-z0-9 _-]+$/;

// Unambiguous profanity/slur stems checked after leetspeak normalization & separator stripping
const SUBSTRING_BLOCKLIST: readonly string[] = [
  'fuck',
  'fuk',
  'fck',
  'shit',
  'sh1t',
  'bitch',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'whore',
  'slut',
  'bastard',
  'asshole',
  'arsehole',
  'motherf',
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'retard',
  'kike',
  'chink',
  'spic',
  'wetback',
  'tranny',
  'nazi',
  'hitler',
  'rape',
  'rapist',
  'porn',
  'penis',
  'vagina',
  'dildo',
  'blowjob',
  'handjob',
  'cumshot',
  'jizz',
  'wank',
  'twat',
  'prick',
  'bollock',
  'tosser',
  'jackoff',
  'jerkoff',
  'bullshit',
  'dipshit',
  'dumbass',
  'jackass',
  'skank',
  'piss',
  'anus',
  'boob',
  'titties',
  'titty',
  'horny',
  'milf',
  'incel',
];

// Short/ambiguous words checked only as standalone tokens so benign words like "classic" or "bass" pass
const EXACT_TOKEN_BLOCKLIST: readonly string[] = [
  'ass',
  'arse',
  'cum',
  'tit',
  'tits',
  'fap',
  'hoe',
  'ho',
  'sex',
  'wtf',
  'stfu',
  'kys',
  'kk',
  'kkk',
  'hell',
  'damn',
  'crap',
  'suck',
  'cock',
  'dick',
];

// Common benign words containing blocked substrings (e.g. "classic" -> "ass", "cocktail" -> "cock")
const BENIGN_ALLOWLIST: readonly string[] = [
  'classic',
  'assassin',
  'compass',
  'bypass',
  'grass',
  'glass',
  'class',
  'bass',
  'pass',
  'mass',
  'brass',
  'cocktail',
  'peacock',
  'hancock',
  'dickens',
  'scunthorpe',
  'therapist',
  'grape',
  'drape',
  'scrape',
  'trapeze',
  'arsenal',
  'titanium',
  'titan',
  'analyze',
  'analyst',
  'butter',
  'button',
  'snicker',
  'spaghetti',
];

export interface HandleValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

function decodeLeet(input: string): string {
  return input
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
}

function collapseRepeats(input: string): string {
  // Collapse 3+ repeated letters (e.g. "fuuuuck" -> "fuck", while keeping "ass", "piss", "classic")
  return input.replace(/(.)\1{2,}/g, '$1$1');
}

function collapseAllDoubles(input: string): string {
  return input.replace(/(.)\1+/g, '$1');
}

function stripBenignWords(text: string): string {
  let out = text;
  for (const word of BENIGN_ALLOWLIST) {
    out = out.split(word).join(' ');
  }
  return out;
}

export function containsProfanity(handle: string): boolean {
  const lowered = handle.toLowerCase();
  const decoded = decodeLeet(lowered);

  // Token-level check (splits on spaces, underscores, hyphens)
  const tokens = decoded
    .split(/[\s_-]+/)
    .map((t) => collapseRepeats(t))
    .filter(Boolean);

  for (const token of tokens) {
    if (BENIGN_ALLOWLIST.includes(token)) continue;
    if (EXACT_TOKEN_BLOCKLIST.includes(token)) return true;
  }

  // Strip known benign words before compact substring scan
  const cleanedLower = stripBenignWords(lowered).replace(/[^a-z0-9]/g, '');
  const cleanedDecoded = stripBenignWords(decoded).replace(/[^a-z]/g, '');
  const compact = collapseRepeats(cleanedDecoded);
  const squashed = collapseAllDoubles(cleanedDecoded);

  for (const stem of SUBSTRING_BLOCKLIST) {
    if (
      cleanedLower.includes(stem) ||
      cleanedDecoded.includes(stem) ||
      compact.includes(stem) ||
      (stem.length >= 4 && squashed.includes(collapseAllDoubles(stem)))
    ) {
      return true;
    }
  }

  return false;
}

export function validateHandle(raw: unknown): HandleValidationResult {
  if (typeof raw !== 'string') {
    return { valid: false, normalized: '', error: 'Enter an arcade handle.' };
  }
  const normalized = raw.trim().replace(/\s+/g, ' ');
  if (normalized.length < HANDLE_MIN_LEN) {
    return {
      valid: false,
      normalized,
      error: `Handle must be at least ${HANDLE_MIN_LEN} characters.`,
    };
  }
  if (normalized.length > HANDLE_MAX_LEN) {
    return {
      valid: false,
      normalized,
      error: `Handle must be ${HANDLE_MAX_LEN} characters or fewer.`,
    };
  }
  if (!HANDLE_ALLOWED_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Use only letters, numbers, spaces, - or _.',
    };
  }
  if (containsProfanity(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Please choose a family-friendly arcade handle.',
    };
  }
  return { valid: true, normalized };
}
