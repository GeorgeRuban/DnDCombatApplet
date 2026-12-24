/**
 * The app's controller: who is fighting, who controls them, and the fight.
 * Engine objects are mutable, so the store bumps a version number on every
 * change and React re-renders from it.
 */
import { step } from '../engine/ai'
import { CHARACTERS, type Character } from '../engine/characters'
import { Combat, type Option, type Side } from '../engine/combat'

export type Controller = 'player' | 'computer'

export const SPEEDS = [0.5, 1, 2, 4]
/** Time between a computer's steps at normal speed. */
const STEP_MS = 900

export class Arena {
  characters: [Character, Character] = [CHARACTERS[0], CHARACTERS[3]]
  controllers: [Controller, Controller] = ['player', 'computer']
  combat: Combat | null = null
  paused = false
  speed = 1
  version = 0
  private listeners = new Set<() => void>()

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getVersion = (): number => this.version

  private changed(): void {
    this.version++
    for (const l of this.listeners) l()
  }

  /** Choosing another character abandons the fight. */
  choose(side: Side, id: string): void {
    this.characters[side] = CHARACTERS.find((c) => c.id === id)!
    this.combat = null
    this.changed()
  }

  setController(side: Side, controller: Controller): void {
    this.controllers[side] = controller
    this.changed()
  }

  start(): void {
    this.combat = new Combat(...this.characters)
    this.paused = false
    this.changed()
  }

  get playersTurn(): boolean {
    return !!this.combat && !this.combat.over && this.controllers[this.combat.current] === 'player'
  }

  get computersTurn(): boolean {
    return !!this.combat && !this.combat.over && !this.playersTurn
  }

  get stepDelay(): number {
    return STEP_MS / this.speed
  }

  computerStep(): void {
    if (!this.computersTurn) return
    step(this.combat!)
    this.changed()
  }

  perform(option: Option): void {
    if (!this.playersTurn) return
    this.combat!.perform(option)
    this.changed()
  }

  move(to: number): void {
    if (!this.playersTurn || !this.combat!.moves.includes(to)) return
    this.combat!.move(to)
    this.changed()
  }

  endTurn(): void {
    if (!this.playersTurn) return
    this.combat!.endTurn()
    this.changed()
  }

  setAutoShield(side: Side, on: boolean): void {
    if (this.combat) this.combat.combatants[side].autoShield = on
    this.changed()
  }

  togglePause(): void {
    this.paused = !this.paused
    this.changed()
  }

  setSpeed(speed: number): void {
    this.speed = speed
    this.changed()
  }
}
