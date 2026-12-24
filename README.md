# D20 Combat

First-level Dungeons & Dragons characters fight one on one, in the browser. Either side can be played by you or by the
computer. A sibling of [HERO Combat](https://github.com/GeorgeRuban/HeroCombatApplet).

## Running it

    npm install
    npm run dev      # play it
    npm test         # check the rules
    npm run build    # type-check and build into dist/

## Where things are

- `src/engine/characters.ts`: the characters, weapons and spells
- `src/engine/combat.ts`: the rules; knows nothing of the interface
- `src/engine/ai.ts`: the computer player, and many-fight simulation
- `src/engine/dice.ts`, `rng.ts`: dice, odds, and seedable randomness
- `src/app/arena.ts`: the state behind the interface
- `src/components/`: the interface

## Rules

The 2024 rules, from SRD 5.2.1, with these simplifications:

- The arena is a single lane, 60 feet long, with no cover or darkness, so there is no Hide action.
- You can Attack, cast a spell, Dash, Disengage or Dodge. Other actions, Unarmed Strikes, grappling and shoving are left out.
- Tied Initiative goes to the higher Dexterity modifier, then to chance.
- A fight ends when someone drops to 0 Hit Points. There are no Death Saving Throws.
- Opportunity Attacks are always taken, with the best melee weapon to hand.
- Shield is cast automatically when it would stop a hit. A checkbox turns that off.
- Drawing and stowing weapons, and freeing a hand to cast, is free, and thrown weapons aren't picked up again.
- The Wizard has cast Mage Armor beforehand and recovered the slot with Arcane Recovery.
- A fight still going after 100 rounds is a draw.

## Attribution

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
