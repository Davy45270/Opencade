import { previousDay } from '../engines/shared/daily';
import type { Records } from './records';
import type { Preset, ReplayDefinition } from './replay';

const presets = [['detente', 'Détente'], ['normal', 'Normal'], ['expert', 'Expert']] as const;
const format = new Intl.NumberFormat('fr-FR');

export function replayView(replay: ReplayDefinition | undefined, levels: readonly { name: string }[], records: Records, day: number) {
    if (!replay) return undefined;
    const value = (best: number): string => `${format.format(best)} ${replay.record.label}`;
    let total = 0;
    const entries = levels.map(({ name }, index) => {
        const entry = records.levels[index];
        const stars = entry?.stars ?? 0;
        total += stars;
        const label = `${String(index + 1)} · ${name}`;
        if (!stars && (!entry || entry.best === undefined || (entry.best === 0 && !entry.preset))) {
            return entry?.won ? { text: '✓', ariaLabel: `${label}, niveau gagné` } : undefined;
        }
        const best = entry?.best;
        const record = best === undefined ? '' : ` · ${value(best)}`;
        const expert = entry?.preset === 'expert';
        return {
            text: `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${record}${expert ? ' · E' : ''}`,
            ariaLabel: `${label}, ${String(stars)} étoile${stars === 1 ? '' : 's'} sur 3${best === undefined ? '' : `, record ${value(best)}`}${expert ? ', Expert' : ''}`,
        };
    });
    const daily = records.daily;
    const dailyRecord = daily?.day === day ? daily.best : undefined;
    const streak = daily && (daily.lastDay === day || daily.lastDay === previousDay(day)) ? daily.streak ?? 0 : 0;
    const locked = !records.levels[9]?.won;
    const depth = records.endless?.depth;
    const endlessBest = records.endless?.best;
    const marathon = locked ? ' · après le niveau 10' : depth === undefined ? '' :
        ` · profondeur ${String(depth)}${endlessBest === undefined ? '' : ` · ${value(endlessBest)}`}`;
    return {
        total: `★ ${String(total)} / ${String(levels.length * 3)}`,
        levels: entries,
        preset: records.preset ?? 'normal',
        daily: replay.daily ? `★ Défi du jour${dailyRecord === undefined ? '' : ` · record ${value(dailyRecord)}`} · série\u00a0: ${String(streak)}` : undefined,
        endless: replay.endless ? { text: `∞ Marathon${marathon}`, disabled: locked } : undefined,
    };
}

export function renderReplayPanel(
    replay: ReplayDefinition, levels: readonly { name: string }[], records: Records, day: number,
    actions: { preset(preset: Preset): void; daily: () => void; endless: () => void },
): void {
    document.querySelector('#replay-panel')?.remove();
    const list = document.querySelector('#level-list');
    const view = replayView(replay, levels, records, day);
    if (!list || !view) return;
    list.querySelectorAll('button').forEach((button, index) => {
        const entry = view.levels[index];
        if (!entry) return;
        const badge = document.createElement('small');
        badge.className = 'replay-level-record';
        badge.textContent = entry.text;
        button.append(badge);
        button.setAttribute('aria-label', button.disabled ? `${entry.ariaLabel}, verrouillé` : entry.ariaLabel);
    });
    const header = document.createElement('div');
    header.id = 'replay-panel';
    header.addEventListener('keydown', event => {
        if (event.code === 'Space' || event.code === 'Enter') event.stopPropagation();
    });
    const total = document.createElement('p');
    total.textContent = view.total;
    header.append(total);
    if (replay.difficulty) {
        const group = document.createElement('div');
        group.className = 'replay-presets';
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', 'Difficulté');
        for (const [preset, label] of presets) {
            const option = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = 'replay-preset';
            input.value = preset;
            input.checked = preset === view.preset;
            input.addEventListener('change', () => { if (input.checked) actions.preset(preset); });
            option.append(input, label);
            group.append(option);
        }
        header.append(group);
    }
    const addButton = (label: string, click: () => void, disabled = false): void => {
        const button = document.createElement('button');
        button.type = 'button';
        button.disabled = disabled;
        button.textContent = label;
        button.addEventListener('click', click);
        header.append(button);
    };
    if (view.daily) addButton(view.daily, actions.daily);
    if (view.endless) addButton(view.endless.text, actions.endless, view.endless.disabled);
    list.before(header);
}
