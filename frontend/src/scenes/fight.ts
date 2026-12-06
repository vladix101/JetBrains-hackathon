// Fight (7.2): renders the latest snapshot; one-shot events drive effects and sounds.

import type { CharacterId, FighterState, Slot } from '@merge-conflict/shared/constants';
import type { EntitySnapshot, FighterSnapshot, SnapMessage } from '@merge-conflict/shared/protocol';
import { comboHit } from '../data';
import { ComboEffect } from '../render/combo';
import { dripColor, drawDrop } from '../render/drop';
import { HURTBOX, isMirrorTint, type Pose } from '../render/fighters';
import { brokenShield, Hud, swirl } from '../render/hud';
import { JumpEffect } from '../render/jumpFx';
import { createUltEffect, type UltEffect } from '../render/ults';
import { FLOOR_Y, text, WIDTH } from '../render/ui';
import { banner, Vfx } from '../render/vfx';
import { queueCount } from './lobby';
import { msToTicks, type Scene, type SceneContext } from './scene';

/** Ticks of the intro that show "Round N" before "FIGHT!", and how long that lingers. */
const ROUND_CALL_TICKS = 75;
const FIGHT_CALL_TICKS = 30;
/** Past the end of any jump animation: its falling pose. */
const KNOCKED_TICKS = 600;
/** How long a projectile stays on screen after the server removed it. */
const GHOST_HOLD_MS = 250;
const GHOST_FADE_MS = 300;

interface Seen {
  e: EntitySnapshot;
  owner: CharacterId;
  direction: 1 | -1;
  /** Downwards angle of its flight, for projectiles that climb or fall. */
  tilt?: number;
}

/** An entity the server no longer has, still fading out. */
interface Ghost extends Seen {
  at: number;
}

interface Tracked {
  st: FighterState;
  combo: number;
  since: number;
}

export class FightScene implements Scene {
  private snap: SnapMessage | null = null;
  private vfx = new Vfx();
  private hud = new Hud();
  private states = new Map<Slot, Tracked>();
  private entities = new Map<number, Seen>();
  private ghosts: Ghost[] = [];
  private effects: UltEffect[] = [];
  private comboEffects: ComboEffect[] = [];
  /** Slots whose current ult has already put its projectile out. */
  private spawned = new Set<Slot>();
  private roundPhase: SnapMessage['round']['phase'] | null = null;
  private roundPhaseSince = 0;
  private popupSince = new Map<Slot, number>();
  private frozen = false;
  /** Jumps heard so far, to take turns between the two jump sounds. */
  private jumps = 0;
  private jumpEffects: JumpEffect[] = [];
  /** Slots that were hit in the air and are falling, so their jump is not shown from the start. */
  private knocked = new Set<Slot>();

  constructor(private context: SceneContext, private queueLength: number) {}

  onSnap(snap: SnapMessage): void {
    const now = performance.now();
    const { audio } = this.context;
    if (snap.round.phase !== this.roundPhase) {
      // The bell rings as the fighters are let loose, not as the intro starts.
      if (snap.round.phase === 'FIGHT' && this.roundPhase === 'INTRO') audio.play('round_start');
      this.roundPhase = snap.round.phase;
      this.roundPhaseSince = snap.tick;
      if (snap.round.phase === 'INTRO') this.popupSince.clear();
    }

    for (const f of snap.f) {
      const before = this.snap?.f.find((x) => x.slot === f.slot);
      // Holding up jumps again on the landing tick, so only `sf` starting over shows it. A fighter
      // hit in the air goes back to JUMP without having jumped.
      const tookOff = f.st === 'JUMP' && before?.st !== 'HITSTUN' && (before?.st !== 'JUMP' || f.sf < before.sf);
      if (before?.st === 'JUMP' && f.y === 0 && (f.st !== 'JUMP' || tookOff)) this.addJumpEffect(f, 'landing', now);
      if (tookOff) {
        audio.play(this.jumps++ % 2 === 0 ? 'jump1' : 'jump2');
        this.addJumpEffect(f, 'takeoff', now);
      }
      if (f.st === 'JUMP' && before?.st === 'HITSTUN') this.knocked.add(f.slot);
      else if (f.st !== 'JUMP' || tookOff) this.knocked.delete(f.slot);
      // Hits of a combo can follow each other without leaving PUNCH.
      const seen = this.states.get(f.slot);
      if (seen?.st === f.st && seen.combo === f.combo) continue;
      this.states.set(f.slot, { st: f.st, combo: f.combo, since: snap.tick });
      if (f.st === 'PUNCH') {
        audio.play('whoosh');
        const effect = ComboEffect.create(this.context, f);
        if (effect) this.comboEffects.push(effect);
      }
      if (f.st === 'ULT') {
        const effect = createUltEffect(this.context, f, now);
        if (effect) this.effects.push(effect);
      }
    }
    for (const effect of this.effects) {
      const f = snap.f.find((x) => x.slot === effect.slot)!;
      effect.update(snap, this.pose(snap, f), this.vfx, now);
    }

    for (const effect of this.comboEffects) effect.update(snap, now);

    const ids = new Set<number>();
    for (const e of snap.ent) {
      ids.add(e.id);
      this.trackEntity(e, snap);
    }
    for (const [id, seen] of this.entities) {
      if (ids.has(id)) continue;
      this.entities.delete(id);
      // Strikes announce themselves long before; projectiles vanish the moment they hit.
      // Leaking drops and their puddles have their own ending, and a volley's kunai just vanish.
      const { projectile } = this.context.characters()[seen.owner].ult;
      const lingers = seen.e.armedIn === undefined && !projectile?.puddle && !projectile?.volley;
      if (lingers) this.ghosts.push({ ...seen, at: now });
    }
    for (const f of snap.f) this.trackSpawn(f, snap, now);

    const frozen = snap.f.some((f) => f.freeze > 0);
    if (frozen && !this.frozen) this.vfx.flash(now);
    this.frozen = frozen;

    for (const ev of snap.ev) {
      switch (ev.e) {
        case 'hit':
        case 'block': {
          const blocked = ev.e === 'block';
          this.vfx.spark(ev.x ?? 0, FLOOR_Y - (ev.y ?? 0), blocked, now);
          if (!blocked) this.vfx.shake(14, 160, now);
          // The third hit of a combo lands with its own sound.
          const finisher = !blocked && snap.f.some((f) => f.slot !== ev.slot && f.combo === 3);
          audio.play(finisher ? 'hit_finisher' : ev.e);
          break;
        }
        case 'status_on':
          if (ev.status === 'GUARD_BROKEN') this.vfx.announce(`P${ev.slot} GUARD BROKEN`, ev.slot!, now);
          break;
        case 'ult_start': {
          const f = snap.f.find((x) => x.slot === ev.slot);
          if (!f) break;
          this.vfx.announce(this.context.characters()[f.char].ult.name, f.slot, now);
          this.vfx.shake(20, 300, now);
          audio.play(`ult_${f.char}`);
          break;
        }
        case 'ko':
          this.vfx.shake(30, 400, now);
          // The announcer, so it is heard over the fight music.
          audio.announce(['ko'], 0.05);
          break;
        default:
          break;
      }
    }
    this.snap = snap;
  }

  private addJumpEffect(f: FighterSnapshot, moment: 'takeoff' | 'landing', now: number): void {
    const manifest = this.context.sprites.art[f.char]?.manifest;
    if (manifest?.jumpFx) {
      this.jumpEffects.push(new JumpEffect(manifest.jumpFx, moment, f.x, manifest.scale, now));
    }
  }

  /** The snapshot has no direction for entities, so it is taken from their movement. */
  private trackEntity(e: EntitySnapshot, snap: SnapMessage): void {
    const seen = this.entities.get(e.id);
    const owner = snap.f.find((f) => f.slot === e.owner)!;
    let direction = seen?.direction ?? owner.face;
    let tilt = seen?.tilt;
    if (seen && e.x !== seen.e.x) {
      direction = e.x > seen.e.x ? 1 : -1;
      tilt = Math.atan2(seen.e.y - e.y, Math.abs(e.x - seen.e.x));
    }
    this.entities.set(e.id, { e, owner: owner.char, direction, tilt });
  }

  /**
   * A projectile that hits on the tick it spawns is never in a snapshot, which would
   * leave the ult without its visual. It is then shown from the character data.
   */
  private trackSpawn(f: FighterSnapshot, snap: SnapMessage, now: number): void {
    if (f.st !== 'ULT') {
      this.spawned.delete(f.slot);
      return;
    }
    const { startup, projectile } = this.context.characters()[f.char].ult;
    if (!projectile || projectile.puddle || projectile.volley || f.sf < startup || this.spawned.has(f.slot)) return;
    this.spawned.add(f.slot);
    if (snap.ent.some((e) => e.owner === f.slot)) return;
    this.ghosts.push({
      e: {
        id: -f.slot,
        kind: projectile.entityKind,
        owner: f.slot,
        x: f.x + f.face * (projectile.spawnOffsetX + projectile.width / 2),
        y: projectile.bottom,
        w: projectile.width,
        h: projectile.height,
        age: 0,
      },
      owner: f.char,
      direction: f.face,
      at: now,
    });
  }

  private pose(snap: SnapMessage, f: FighterSnapshot): Pose {
    return {
      x: f.x,
      y: FLOOR_Y - f.y,
      face: f.face,
      st: f.st,
      sf: f.sf,
      sd: f.sd,
      combo: f.combo,
      // A jump is timed by the server: holding up starts the next one without leaving the state.
      elapsed: f.st !== 'JUMP' ? snap.tick - (this.states.get(f.slot)?.since ?? snap.tick)
        : this.knocked.has(f.slot) ? KNOCKED_TICKS : f.sf,
      tint: isMirrorTint(f.slot, snap.f[0].char, snap.f[1].char),
    };
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    const { arena, sprites, characters } = this.context;
    arena.draw(ctx, now);
    const snap = this.snap;
    if (!snap) return;

    // Whoever is attacking is drawn on top.
    const attacking = (f: FighterSnapshot) => (f.st === 'PUNCH' || f.st === 'ULT' ? 1 : 0);
    const fighters = [...snap.f].sort((a, b) => attacking(a) - attacking(b));
    const poses = fighters.map((f) => ({ f, pose: this.pose(snap, f) }));

    for (const { f, pose } of poses) sprites.drawUltCharge(ctx, f.char, pose, now);
    this.effects = this.effects.filter((e) => !e.done(now));
    for (const effect of this.effects) effect.drawBack(ctx, now);

    ctx.save();
    ctx.translate(...this.vfx.offset(now));
    // Whatever lies on the floor goes under the fighters, the rest over them.
    const onFloor = (e: EntitySnapshot) => {
      const owner = snap.f.find((f) => f.slot === e.owner)!.char;
      return e.kind === characters()[owner].ult.projectile?.puddle?.entityKind;
    };
    const entities = [...this.entities.values()];
    for (const { e, owner, direction } of entities.filter((x) => onFloor(x.e))) {
      sprites.drawEntity(ctx, e, owner, direction, now);
    }
    this.jumpEffects = this.jumpEffects.filter((e) => !e.done(now));
    for (const effect of this.jumpEffects) effect.drawBack(ctx, now);
    for (const { f, pose } of poses) {
      this.drawShadow(ctx, f);
      sprites.draw(ctx, f.char, pose);
      sprites.drawBodyUlt(ctx, f.char, pose);
      sprites.drawUltGlow(ctx, f.char, pose, now);
      this.drawStatuses(ctx, f, now);
    }
    for (const { e, owner, direction, tilt } of entities.filter((x) => !onFloor(x.e))) {
      if (this.effects.some((effect) => effect.claims(e.id))) continue;
      sprites.drawEntity(ctx, e, owner, direction, now, 1, tilt);
    }
    for (const effect of this.jumpEffects) effect.drawFront(ctx, now);
    this.drawGhosts(ctx, now);
    this.comboEffects = this.comboEffects.filter((e) => !e.done(now));
    for (const effect of this.comboEffects) effect.draw(ctx, now);
    for (const effect of this.effects) effect.drawFront(ctx, now);
    for (const { f, pose } of poses) this.drawPopup(ctx, f.char, f.slot, pose, now);
    this.vfx.drawWorld(ctx, now);
    if (this.context.debug) this.drawBoxes(ctx, snap);
    ctx.restore();

    this.vfx.drawFlash(ctx, now);
    this.hud.draw(ctx, snap, characters(), sprites.art, now);
    for (const f of snap.f) {
      const x = Math.max(60, Math.min(WIDTH - 60, f.x));
      text(ctx, `P${f.slot}`, x, FLOOR_Y - f.y - HURTBOX.height - 70, {
        size: 26, color: f.slot === 1 ? '#ff8a91' : '#8fb0ff',
      });
    }
    this.vfx.drawCutIn(ctx, now);
    this.drawBanner(ctx, snap);
    queueCount(ctx, this.queueLength);
  }

  private drawGhosts(ctx: CanvasRenderingContext2D, now: number): void {
    this.ghosts = this.ghosts.filter((g) => now - g.at < GHOST_HOLD_MS + GHOST_FADE_MS);
    for (const g of this.ghosts) {
      const t = now - g.at;
      const alpha = Math.min(1, 1 - (t - GHOST_HOLD_MS) / GHOST_FADE_MS);
      const e = { ...g.e, age: g.e.age + Math.floor(msToTicks(t)) };
      this.context.sprites.drawEntity(ctx, e, g.owner, g.direction, now, alpha);
    }
  }

  private drawShadow(ctx: CanvasRenderingContext2D, f: FighterSnapshot): void {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(f.x, FLOOR_Y + 6, Math.max(30, 80 - f.y / 8), 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawStatuses(ctx: CanvasRenderingContext2D, f: FighterSnapshot, now: number): void {
    const head = FLOOR_Y - f.y - HURTBOX.height;
    // above the player label
    if (f.fx.includes('GUARD_BROKEN')) brokenShield(ctx, f.x, head - 115, 26, now);
    if (f.fx.includes('REVERSED') && !this.context.sprites.drawStatusIcon(ctx, 'REVERSED', f.x, head - 20, now)) {
      swirl(ctx, f.x, head - 20, 34, now);
    }
    if (f.fx.includes('LEAK')) {
      for (let i = 0; i < 6; i++) {
        const t = (now / 700 + i / 6) % 1;
        drawDrop(ctx, f.x + (i - 2.5) * 22, head + 90 + t * (HURTBOX.height - 120), dripColor(i), 3);
      }
    }
  }

  private drawPopup(
    ctx: CanvasRenderingContext2D, id: CharacterId, slot: Slot, pose: Pose, now: number,
  ): void {
    const { sprites } = this.context;
    const from = sprites.popupFrame(id);
    if (from === null || pose.st !== 'KO' || sprites.frameOf(id, pose) < from) return;
    if (!this.popupSince.has(slot)) this.popupSince.set(slot, now);
    sprites.drawDefeatPopup(ctx, id, pose, now - this.popupSince.get(slot)!, now);
  }

  private drawBanner(ctx: CanvasRenderingContext2D, snap: SnapMessage): void {
    const since = snap.tick - this.roundPhaseSince;
    const { phase, n } = snap.round;
    if (phase === 'INTRO') banner(ctx, since < ROUND_CALL_TICKS ? `ROUND ${n}` : 'FIGHT!');
    else if (phase === 'KO') banner(ctx, snap.f.some((f) => f.st === 'KO') ? 'K.O.' : 'TIME OUT');
    else if (since < FIGHT_CALL_TICKS) banner(ctx, 'FIGHT!');
  }

  /** `?debug=1`: hurtboxes (green), active hitboxes (red) and entities (yellow). */
  private drawBoxes(ctx: CanvasRenderingContext2D, snap: SnapMessage): void {
    ctx.lineWidth = 3;
    for (const f of snap.f) {
      ctx.strokeStyle = '#4ee08f';
      ctx.strokeRect(f.x - HURTBOX.width / 2, FLOOR_Y - f.y - HURTBOX.height, HURTBOX.width, HURTBOX.height);
      const def = this.context.characters()[f.char];
      const punch = comboHit(def, f.combo);
      const attack =
        f.st === 'PUNCH' ? { ...punch, box: punch.hitbox }
        : f.st === 'ULT' && def.ult.hitbox
          ? { startup: def.ult.startup, active: def.ult.active ?? def.ult.dashFrames ?? 0, box: def.ult.hitbox }
          : null;
      if (!attack || f.sf < attack.startup || f.sf >= attack.startup + attack.active) continue;
      const { box } = attack;
      const left = f.face > 0 ? f.x + box.offsetX : f.x - box.offsetX - box.width;
      ctx.strokeStyle = '#ff4f5e';
      ctx.strokeRect(left, FLOOR_Y - f.y - box.offsetY - box.height, box.width, box.height);
    }
    ctx.strokeStyle = '#ffd23e';
    for (const e of snap.ent) ctx.strokeRect(e.x - e.w / 2, FLOOR_Y - e.y - e.h, e.w, e.h);
  }
}
