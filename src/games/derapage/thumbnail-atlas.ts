/** Only the five catalogue cutouts seen from above are needed on the home page. */
const files = import.meta.glob<string>('./karts/*_top.webp', { eager: true, query: '?inline', import: 'default' });
export function loadTops(): Map<string, HTMLImageElement> {
    const images = new Map<string, HTMLImageElement>();
    for (const [path, url] of Object.entries(files)) {
        const image = new Image();
        image.src = url;
        images.set(path.slice(8, -5), image);
    }
    return images;
}
