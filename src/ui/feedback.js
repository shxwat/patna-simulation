// A message to the makers of the game, from the pause menu or the title. It goes to the game's own server
// (functions/api/[[path]].js) and is read on a private page, feedback.html. No mail address of anyone is involved.
// name in the menu and the line that waits in the empty field
export const KINDS = {
  bug: ['Bug', 'What went wrong, and what did you do just before?'],
  idea: ['Suggestion', 'What would make the game better?'],
  other: ['Other', 'What would you like to tell us?'],
};

// Resolves to '' when it has arrived, else to what the player is told.
export async function sendFeedback(message) {
  try {
    const answer = await fetch('/api/feedback', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(12000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message),
    });
    if (answer.ok) return '';
    return answer.status === 429 ? 'That is enough for today. Please write again tomorrow.' : 'It could not be sent. Your text is still here, try again in a moment.';
  } catch { return 'No connection. Your text is still here, try again in a moment.'; }
}
