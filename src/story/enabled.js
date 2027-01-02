// Story mode stands on the title beside Play. Set ENABLED to false to take it off again: story saves are left alone.
const ENABLED = true;
const query = new URLSearchParams(globalThis.location?.search);
export const storyMode = ENABLED || query.has('storymode') || query.has('story');
// The career book with paid services, the garage and property waits for more acts. Until then everything in free roam is
// free. ?storymode opens the book in one tab for testing.
export const careerBook = query.has('storymode');
