# D20 Combat

First-level Dungeons & Dragons characters fight one on one, in the browser. Use the ones provided or make your own. Either side can be played by you or by the
computer. A sibling of [HERO Combat](https://github.com/GeorgeRuban/HeroCombatApplet).

## Running it

    git clone --recurse-submodules https://github.com/GeorgeRuban/DnDCombatApplet
    npm install
    npm run dev      # play it
    npm test         # check the rules
    npm run build    # type-check and build into dist/

## Where things are

- `src/engine/duel.ts`: the arena, and what makes a fight a duel; knows nothing of the interface
- `src/engine/ai.ts`: the computer player, and many-fight simulation
- `src/app/arena.ts`: the state behind the interface
- `src/components/`: the interface
- `five-floors-down/`: a fixed version of [Five Floors Down](https://github.com/GeorgeRuban/FiveFloorsDown), whose code
  this app shares: the rules of combat (`src/engine/fight.ts`), creating characters (`src/engine/build.ts`,
  `src/components/Creator.tsx`), equipment, spells, dice, and keeping characters in the browser (`src/app/builds.ts`)

If `five-floors-down/` is empty, `git submodule update --init` fills it. To take up a newer version of the shared code, run
`git submodule update --remote`, test, and commit. Don't edit the files there: change them in their own repository.

## Rules

The 2024 rules, from SRD 5.2.1, with these simplifications:

- The arena is a single lane, 60 feet long, with no cover or darkness, so there is no Hide action.
- You can Attack, cast a spell, Dash, Disengage or Dodge. Other actions, Unarmed Strikes, grappling and shoving are left out.
- Tied Initiative goes to the higher Dexterity modifier, then to chance.
- A fight ends when someone drops to 0 Hit Points. There are no Death Saving Throws.
- Opportunity Attacks are always taken, with the best melee weapon to hand, except by someone waiting to cast Shield.
- Shield is cast automatically when it would stop a hit. A checkbox turns that off.
- Drawing and stowing weapons, and freeing a hand to cast, is free, and thrown weapons aren't picked up again.
- The Wizard has cast Mage Armor beforehand and recovered the slot with Arcane Recovery.
- A fight still going after 100 rounds is a draw.

Creating characters:

- Barbarians, Clerics, Fighters, Paladins, Rogues and Wizards only. Clerics are all Protectors.
- Choices that don't matter in a duel, such as skills and languages, are left out, and so are spells the app can't cast.
- Equipment is bought with the gold the class and background give instead of their packages.
- Weapons with Reach are left out. Cleave does nothing, because there is no second enemy.
- A dragonborn's breath weapon is always the 15-foot cone.
- With a shield, there is no attacking with a second weapon.
- Humans and tieflings are Medium. A human's extra feat can't be Skilled or Magic Initiate (Druid).

Things that happen by themselves, where the rules give a choice:

- Heroic Inspiration rerolls the first attack that misses.
- A goliath's boon is used at the first chance, except Cloud's Jaunt. The computer never uses Cloud's Jaunt.
- Push always pushes the full 10 feet.
- Anyone Prone stands up as soon as they have the movement.
- A Rage that would run out is kept up with a Bonus Action, if there's one left.
- Lay on Hands heals as much as it can, and doesn't cure poison.
- The computer never casts Bless, Shield of Faith or Resistance, and Heroism only with nothing better to do.
- Resistance is offered only against damage the enemy can do. Spare the Dying has no use, since a fight ends at 0 Hit Points,
  and nor does Protection from Evil and Good, since nobody here is undead.

## Attribution

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
