/**
 * The provider refused because a usage limit was reached. Trying again soon
 * does not help, so the person is told "tomorrow" instead of "try again".
 */
export class ProviderLimitError extends Error {
  override readonly name = 'ProviderLimitError';
}
