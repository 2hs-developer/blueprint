export const PASSWORD_MIN_LENGTH = 8;
export const NAME_MAX_LENGTH = 40;

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function isValidPassword(value: string): boolean {
  return value.length >= PASSWORD_MIN_LENGTH && value.length <= 72;
}

export function isValidName(value: string): boolean {
  const name = value.trim();
  return name.length >= 1 && name.length <= NAME_MAX_LENGTH;
}
