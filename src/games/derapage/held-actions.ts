/** Actions in progress. Each one lasts until every key or finger that started it lets go. */
export class HeldActions extends Set<string> {
    private readonly sources = new Map<string, Set<string>>();

    from(id: string, source: string): boolean { return this.sources.get(id)?.has(source) ?? false; }

    press(id: string, source: string): void {
        const sources = this.sources.get(id) ?? new Set<string>();
        this.sources.set(id, sources.add(source));
        this.add(id);
    }

    release(id: string, source: string): void {
        const sources = this.sources.get(id);
        sources?.delete(source);
        if (!sources?.size) this.delete(id);
    }

    override delete(id: string): boolean { this.sources.delete(id); return super.delete(id); }

    override clear(): void { this.sources.clear(); super.clear(); }
}
