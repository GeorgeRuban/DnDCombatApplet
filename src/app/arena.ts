/**
 * The app's controller: who is fighting, who controls them, and the fight.
 * Engine objects are mutable, so the store bumps a version number on every
 * change and React re-renders from it.
 */
import { step } from '../engine/ai'
import { type Build, CHARACTERS, makeCharacter } from '../../five-floors-down/src/engine/build'
import type { Character } from '../../five-floors-down/src/engine/characters'
import type { Option } from '../../five-floors-down/src/engine/fight'
import { Duel, type Side } from '../engine/duel'
import { loadBuilds, saveBuilds } from '../../five-floors-down/src/app/builds'

export type Controller = 'player' | 'computer'

export const SPEEDS = [0.5, 1, 2, 4]
/** Time between a computer's steps at normal speed. */
const STEP_MS = 900

export class Arena {
  /** Characters the user has made. */
  builds: Build[] = loadBuilds()
  /** Whether they'll still be here next time. */
  saved = true
  characters: [Character, Character] = [CHARACTERS[0], CHARACTERS[3]]
  controllers: [Controller, Controller] = ['player', 'computer']
  combat: Duel | null = null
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

  /** Everyone there is to choose from. */
  get roster(): Character[] {
    return [...CHARACTERS, ...this.builds.map((b) => makeCharacter(b))]
  }

  /** Add a character, or replace the one with the same id. A new one takes the first side. */
  saveBuild(build: Build): void {
    const known = this.builds.some((b) => b.id === build.id)
    this.builds = known ? this.builds.map((b) => (b.id === build.id ? build : b)) : [...this.builds, build]
    this.saved = saveBuilds(this.builds)
    const character = makeCharacter(build)
    if (!known) this.characters[0] = character
    this.characters = this.characters.map((c) => (c.id === build.id ? character : c)) as [Character, Character]
    if (this.characters.some((c) => c.id === build.id)) this.combat = null
    this.changed()
  }

  deleteBuild(id: string): void {
    this.builds = this.builds.filter((b) => b.id !== id)
    this.saved = saveBuilds(this.builds)
    if (this.characters.some((c) => c.id === id)) this.combat = null
    this.characters = this.characters.map((c) => (c.id === id ? CHARACTERS[0] : c)) as [Character, Character]
    this.changed()
  }

  /** Choosing another character abandons the fight. */
  choose(side: Side, id: string): void {
    this.characters[side] = this.roster.find((c) => c.id === id)!
    this.combat = null
    this.changed()
  }

  setController(side: Side, controller: Controller): void {
    this.controllers[side] = controller
    this.changed()
  }

  start(): void {
    this.combat = new Duel(...this.characters)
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
    if (!this.playersTurn || !this.combat!.squares.has(to)) return
    this.combat!.moveTo(to)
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
