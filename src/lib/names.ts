/** Initials for an avatar, derived from a display name or an email address. */
export function initialsFor(value?: string | null) {
  const source = (value ?? '').trim();
  if (!source) return '';
  const words = source
    .replace(/@.*$/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

/** The first word of a display name, for greetings. */
export function firstNameFor(value?: string | null) {
  return (value ?? '').trim().split(/\s+/)[0] ?? '';
}

/** "Good evening" style greeting for the learner's local time. */
export function greetingFor(date = new Date()) {
  const hour = date.getHours();
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Collapse whitespace and cap a display name at 40 characters. */
export function cleanDisplayName(value?: string | null) {
  return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
