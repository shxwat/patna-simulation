// Story mode is off the menu for now: the game opens straight into free roam and story saves are left alone.
// Set ENABLED to true to bring it back. ?storymode shows it in one tab for testing.
const ENABLED = false;
const query = new URLSearchParams(globalThis.location?.search);
export const storyMode = ENABLED || query.has('storymode') || query.has('story');
