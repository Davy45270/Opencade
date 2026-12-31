/** Precached for offline play and decoded when the race scene opens. */
export const loaders = import.meta.glob<string>('./horizons/*.webp', { query: '?inline', import: 'default' });
