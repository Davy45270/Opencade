export const tiles = import.meta.glob<string>('./terrain/*.webp', { query: '?inline', import: 'default' });
export const crowns = import.meta.glob<string>('./trees/*_top.webp', { query: '?inline', import: 'default' });
export const paris = import.meta.glob<string>('./paris/*_dessus.webp', { query: '?inline', import: 'default' });
