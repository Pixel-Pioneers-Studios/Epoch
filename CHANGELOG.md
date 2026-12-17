# Changelog

What changed in Epoch, newest first.

## 2026-12-17

### Fixed
- **Saves can no longer softlock on a missing job.** A town where everyone already had a job could never get a scribe (or
  farmer, ironsmith, soldier...), so the epoch could not go on. Anyone with a job can now be taught a new one and leaves
  the old one; the lesson says so ("stops being a Potter"). Only the last person doing a job the current goals still
  need is held back, and the option says why.
- Epoch I could lock the same way if nobody was left to become the firekeeper.
- People busy farming or tending the fire showed no lessons, with no reason given.

### Added
- **The save doctor.** When something in the game has gone wrong (nobody can learn the next job, broken numbers in your
  inventory or stats, you or a villager outside the world), a figure of light appears a few steps beside you. Walk up and
  face it (E): it says what is wrong in plain words and mends it, all at once or one thing at a time, then fades and
  autosaves. It is shown on the compass while it waits. When nothing is wrong it never comes.
- Damaged save files are repaired when they are read, instead of disappearing from the save list. The presence tells you
  what had to be repaired.
- **Craft menu.** C opens a list of everything you can make, what each takes and what you have; pick with 1-9 or a click.
  It stays open to make several in a row; C or Esc closes it. In a fight C still makes a spear at once.
- Talking to a worker: "Ask them to set down their work" and "Ask them to stop a moment".
- Favors: villagers come over and ask for something out in the land; it goes on the compass until you bring it back.
- Each epoch's ending is acted out by the people before the summary comes up.
- Finds shut in by thorn, reeds or fallen stone that open once the town has learned the right skill.

### Removed
- **Stamina.** No bar and no limit: sprint, jump, dodge, heavy blows and blocks cost nothing. After a long sprint you
  breathe hard for a moment, only as a look.
