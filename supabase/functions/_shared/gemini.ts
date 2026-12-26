import type { DraftProvider } from './draft.ts';
import { ProviderLimitError } from './plan-provider.ts';

/**
 * Google Gemini (generateContent REST API). Free tier while the service is
 * being built (owner decision D-27); inputs on the free tier may be used by
 * Google to improve its products, so switch before opening to other people.
 */
export function createGeminiProvider(options: {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}): DraftProvider {
  const send = options.fetch ?? fetch;
  return {
    name: 'gemini',
    async complete(prompt, signal) {
      const request = () =>
        send(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent`,
          {
            method: 'POST',
            signal,
            // The key travels in a header, never in the URL (URLs end up in logs).
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.apiKey },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: prompt.system }] },
              contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
            }),
          },
        );
      let response = await request();
      // The free tier is often briefly overloaded; one more try is cheap.
      if (response.status === 500 || response.status === 503) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (!signal.aborted) response = await request();
      }
      if (response.status === 429) throw new ProviderLimitError('gemini responded 429');
      if (!response.ok) throw new Error(`gemini responded ${response.status}`);
      const data = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      return (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
    },
  };
}
