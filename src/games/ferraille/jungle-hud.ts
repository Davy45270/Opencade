import { bossAppearance } from '../../engines/ferraille/appearance';
import type { State } from '../../engines/ferraille/engine';
import type { Frame, Lot } from './lot';
import type { FerraillePlan } from './plan';

export const weaponLabels = { single: 'IMPULSION', fan: 'ÉVENTAIL', burst: 'RAFALE', flame: 'FLAMMES', bounce: 'RICOCHET', grenade: 'GRENADES' };
const controls = [
    ['#ferraille-jump', 'saut', 49], ['#ferraille-fire', 'tir', 41],
    ['#ferraille-special', 'super', 41], ['.joystick', 'direction', 82], ['#pause', 'pause', 36],
] as const;

// A clipped view of the decoded atlas. No secondary bitmaps for the panel
// or controls, even on high-density screens.
function percent(value: number): string { return String(100 * value) + '%'; }
function crop(icon: HTMLElement, f: Frame): void {
    const { src, naturalWidth: w, naturalHeight: h } = f.page.image;
    icon.style.backgroundImage = 'url("' + src + '")';
    icon.style.backgroundSize = percent(w / f.w) + ' ' + percent(h / f.h);
    icon.style.backgroundPosition = percent(f.x / (w - f.w)) + ' ' + percent(f.y / (h - f.h));
}

/** Keep the original accessible buttons, pointer captures and safe areas. */
export class JungleHud {
    private icons: HTMLElement[] = [];
    private panel = document.createElement('span');
    private slots: HTMLElement[] = [];
    private used = 0;
    private line = document.createElement('div');
    private details = document.createElement('span');
    private health = document.createElement('span');
    private pointer = document.createElement('span');
    private previous = { phase: 0, exposed: false, shield: false, outside: false, boss: -1, lives: -1, score: -1, ammo: -1, weapon: '', cooldown: -1, rescued: -1, message: '', intro: false };
    constructor(private lot: Lot, private overlay: HTMLDivElement, private head: string) {
        this.panel.className = 'painted-strip';
        this.panel.setAttribute('aria-hidden', 'true');
        this.overlay.classList.add('painted');
        this.details.className = 'sr-only';
        this.pointer.className = 'guardian-pointer';
        this.health.className = 'guardian-health';
        this.health.setAttribute('aria-hidden', 'true');
        this.overlay.replaceChildren(this.panel, this.line, this.details, this.pointer, this.health);
    }
    private clear(): void {
        for (const icon of this.icons) {
            icon.parentElement?.classList.remove('jungle-control');
            icon.remove();
        }
        this.icons.length = 0;
    }
    destroy(): void {
        this.clear();
        this.overlay.classList.remove('painted');
        this.overlay.replaceChildren();
    }
    layout(plan: FerraillePlan): void {
        this.clear();
        const dpr = window.devicePixelRatio || 1;
        this.overlay.hidden = false;
        this.overlay.style.fontSize = String(plan.overlay ? plan.hudFont : 16) + 'px';
        this.pointer.style.left = String(plan.width - plan.hud.x - 56) + 'px';
        this.pointer.style.top = String(plan.field.y + plan.field.h * .32 - plan.hud.y) + 'px';
        // Allow two lines for a long discovery and one for the weapon.
        // Leave the same space when a short message replaces the title.
        this.line.style.lineHeight = plan.overlay ? '' : '17px';
        this.line.style.paddingBlock = plan.overlay ? '' : '1px';
        const reserved = 3 * 17 + 2 + (this.lot.level.guardian ? 10 : 0);
        const available = plan.overlay ? Infinity : Math.max(28, plan.hud.h - reserved);
        this.panel.style.width = String(Math.min(plan.hud.w, 315, 900 / dpr, available * 900 / 156)) + 'px';
        for (const [selector, name, size] of controls) {
            const button = document.querySelector<HTMLElement>(selector);
            const f = this.lot.frames.get(name);
            if (!button || !f) continue;
            const icon = document.createElement('span');
            icon.setAttribute('aria-hidden', 'true');
            icon.className = 'painted-button';
            icon.style.width = icon.style.height = String(Math.min(size, f.w / dpr)) + 'px';
            crop(icon, f);
            button.classList.add('jungle-control');
            button.append(icon);
            this.icons.push(icon);
        }
    }
    private icon(name: string, x: number, y: number, scale: number, counter = false): void {
        const f = this.lot.frames.get(name);
        if (!f) return;
        let slot = this.slots[this.used++];
        if (!slot) {
            slot = document.createElement('span');
            this.slots.push(slot);
            this.panel.append(slot);
        }
        slot.hidden = false;
        if (slot.dataset.frame === name && slot.style.left === percent(x / 900)) return;
        slot.dataset.frame = name;
        slot.style.left = percent(x / 900);
        slot.style.top = percent(y / 156);
        slot.style.width = percent(f.w * scale / 900);
        // Condense digits horizontally within their slots. Even at DPR 4
        // the 94 opaque rows occupy 94 × .72 × 225 / 900 = 16.92 CSS px.
        slot.style.height = percent(f.h * (counter ? .72 : scale) / 156);
        slot.style.minHeight = counter ? '16.5px' : '';
        crop(slot, f);
    }
    draw(s: State, message: string, outside: boolean): void {
        const cooldown = Math.ceil((s.specialCooldown ?? 0) / 60);
        const prev = this.previous, intro = s.ticks < 120;
        const b = s.boss;
        if (prev.phase === (b?.phase ?? 0) && prev.exposed === Boolean(b?.exposed) && prev.shield === s.shield && prev.outside === outside &&
            prev.boss === (s.boss?.hp ?? 0) && prev.lives === s.lives && prev.score === s.score && prev.ammo === s.ammo && prev.weapon === s.weapon && prev.cooldown === cooldown &&
            prev.rescued === s.rescued && prev.message === message && prev.intro === intro) return;
        prev.boss = s.boss?.hp ?? 0; prev.lives = s.lives; prev.score = s.score; prev.ammo = s.ammo; prev.weapon = s.weapon; prev.cooldown = cooldown;
        prev.rescued = s.rescued; prev.message = message; prev.intro = intro;
        prev.phase = b?.phase ?? 0; prev.exposed = Boolean(b?.exposed); prev.shield = s.shield; prev.outside = outside;
        const weapon = weaponLabels[s.weapon] + (s.weapon === 'single' ? '' : ' · ' + String(s.ammo));
        const charge = 'Super-tir ' + (cooldown ? String(cooldown) + ' s' : 'prêt');
        const name = b ? bossAppearance(b, s.ticks, true).name : '';
        const status = b ? name + ' · P' + String(b.phase) + (b.exposed ? ' OUVERT' : ' BLINDÉ') : '';
        const objective = s.cages.length ? 'OTAGES ' + String(s.rescued) + '/' + String(s.cages.length) : s.vehicle ? 'WAGON' : '';
        const duel = b ? status + ' · ' + String(b.hp) + '/' + String(b.maxHp) : '';
        const discovery = (name ? name + ' · ' : '') + this.lot.level.discovery;
        const title = intro ? discovery : message || duel || objective;
        // The announcement keeps its 120 ticks. An early hit takes the weapon's place, whose icon stays.
        this.line.textContent = (title ? title + '\n' : '') + (intro && message ? message + ' · ' + charge.replace('-tir', '') : weapon + ' · ' + charge);
        this.details.textContent = ' ' + String(s.score) + ' pts · Vies ' + String(s.lives) + (s.shield ? ' · BOUCLIER' : '') +
            (message || intro ? ' ' + duel : '') + ' ' + objective;
        this.health.hidden = !b || b.hp <= 0;
        if (b) this.health.style.backgroundSize = percent(Math.max(0, b.hp) / b.maxHp) + ' 100%';
        this.pointer.hidden = !outside;
        this.pointer.textContent = outside ? (b?.exposed ? '♥ →' : '♡ →') : '';
        this.used = 0;
        for (let i = 0; i < 3; i++) this.icon('panneau', 150 + 300 * i, 78, .95);
        this.icon(this.head, 68, 78, .64);
        for (let i = 0; i < s.lives; i++) this.icon('coeur', 142 + i * 52, 78, .42);
        this.icon(s.ammo ? 'bonus-' + s.weapon : 'ecrou', 372, 78, .7);
        const count = String(s.ammo || this.lot.level.index + 1).padStart(2, '0');
        // Leave the rivets clear on both sides of the counter (420..570).
        const compact = count.length === 3;
        for (let i = 0; i < count.length; i++) {
            this.icon(count.charAt(i), compact ? 446 + i * 49 : 462 + i * 57, 78, compact ? .52 : .62, true);
        }
        const score = String(s.score).padStart(6, '0');
        for (let i = 0; i < score.length; i++) this.icon(score.charAt(i), 648 + i * 41, 78, .44, true);
        for (let i = this.used; i < this.slots.length; i++) {
            const slot = this.slots[i];
            if (slot) slot.hidden = true;
        }
    }
}
