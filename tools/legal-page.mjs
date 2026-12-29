// legal.html: the notice every player can read and the credits the asset licences ask for, from CREDITS.md.
// privacy.html and terms.html: what Google asks for before it lets everybody sign in. The holding page serves them as well.
//   node tools/legal-page.mjs          write it        node tools/legal-page.mjs --check   fail when it is out of date
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), FILE = path.join(ROOT, 'legal.html');
const NOTICE = [
  ['A work of fiction', 'Patna Simulation is an independent game made for entertainment. Its characters, vehicles, police force, events and missions are fictional. Any resemblance to actual persons, living or dead, or to actual events is coincidental.'],
  ['No affiliation or endorsement', 'The game is not affiliated with, sponsored by, approved by or endorsed by any vehicle manufacturer, government body, police force, railway, business or other organisation. Vehicle names in the game are invented. All trademarks, product designs and place names belong to their respective owners.'],
  ['Places and maps', 'The city is an artistic interpretation built from open map data and public references. Streets, buildings, signs and distances may be incomplete, out of date or changed for play. Do not use the game for navigation or as a statement of fact about any place, property or business.'],
  ['Play safely', 'Dangerous driving, violence and damage to property are part of the fiction and are not encouraged. In real life, follow traffic laws, wear a seat belt or a helmet and respect the people around you. Some scenes contain flashing lights.'],
  ['Accounts and privacy', 'You can play as a guest: your progress and settings then stay in your browser. If you choose Continue with Google, the game stores your Google account number, your first name, the times you signed in and your game progress, only to bring that progress to any computer you sign in on. It does not ask for or store your email address, contacts or password, and nothing is sold or used for advertising. One cookie keeps you signed in. Settings, Account, Delete account removes all of it at once.'],
  ['Content concerns', 'If you believe that something in the game infringes your rights or shows you or your business unfairly, please contact the publisher of this site and it will be reviewed promptly.'],
];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s)
  .replace(/!?\[([^\]]*)\]\(([^)\s]+)\)/g, (_, text, url) => /^https?:/.test(url) ? `<a href="${url}" rel="noopener">${text}</a>` : text)
  .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
function credits(md) {
  const out = []; let list = false, table = false;
  const close = () => { if (list) out.push('</ul>'); if (table) out.push('</table></div>'); list = table = false; };
  for (const line of md.split('\n')) {
    const item = line.match(/^\s*- (.*)/), head = line.match(/^(#+) (.*)/);
    if (item) { if (!list) { close(); out.push('<ul>'); list = true; } out.push(`<li>${inline(item[1])}</li>`); }
    else if (line.startsWith('|')) { if (/^\|[\s:|-]+\|$/.test(line)) continue; const first = !table; if (first) { close(); out.push('<div class="wide"><table>'); table = true; } const tag = first ? 'th' : 'td'; out.push(`<tr>${line.split('|').slice(1, -1).map((c) => `<${tag}>${inline(c.trim())}</${tag}>`).join('')}</tr>`); }
    else if (head) { close(); if (head[1].length > 1) out.push(`<h3>${inline(head[2])}</h3>`); }
    else if (line.trim()) { if (list && /^\s/.test(line)) out.push(`<li class="more">${inline(line.trim())}</li>`); else { close(); out.push(`<p>${inline(line)}</p>`); } }
  }
  close(); return out.join('\n');
}
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Legal notice and credits · Patna Simulation</title>
<style>
body{margin:0;background:#0b1018;color:#d5dbe2;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:48px 24px 80px}
h1{font-size:32px;line-height:1.2;color:#fff;margin:0 0 8px}h2{font-size:22px;color:#fff;margin:48px 0 8px}h3{font-size:17px;color:#fff;margin:28px 0 4px}
p{margin:0 0 12px}a{color:#8cc4ff}ul{margin:0 0 12px;padding-left:20px}li{margin:4px 0}.more{list-style:none;color:#a9b3be}code{font-size:.88em;color:#b9c6d3}
main,td,li,p{overflow-wrap:anywhere}.wide{overflow-x:auto}table{border-collapse:collapse;font-size:14px}th,td{text-align:left;vertical-align:top;padding:6px 10px;border-bottom:1px solid #263140;min-width:110px}
</style>
</head>
<body><main>
<p><a href="./">Back to the game</a></p>
<h1>Legal notice</h1>
${NOTICE.map(([title, text]) => `<h3>${title}</h3>\n<p>${text}</p>`).join('\n')}
<p><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a></p>
<p>© 2026 Patna Simulation. All rights reserved. Third-party material stays under its own licence, listed below.</p>
<h2>Credits and licences</h2>
<p>Map data © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>, Open Database Licence 1.0. Several models were changed for the game: rescaled, simplified, repainted, and cleared of maker emblems and number plates. The names below are the titles their authors gave the original works.</p>
${credits(fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8'))}
</main></body></html>
`;
// ---------- /privacy and /terms ----------
const CONTACT = 'Use Send feedback on the first screen of the game, or Feedback in its pause menu.';
const PAGES = {
  privacy: ['Privacy policy', [
    ['', 'Patna Simulation is a free driving and walking game in the browser. This policy says what it stores about you, why, and how to remove it. Last updated: 29 December 2026.'],
    ['Playing as a guest', 'You need no account. Your progress and settings stay in your own browser and are not sent to us. Clearing the browser’s data for this site removes them.'],
    ['Continue with Google', 'If you choose to sign in, Google tells the game your Google account number and your public profile. The game stores the account number, your first name, the time the account was made, how long you stay signed in, and your game progress (such as money and your last position in the city). It does not ask for or store your email address, contacts, photos or password.'],
    ['What it is used for', 'Only to recognise you and to open your progress on any computer you sign in on. It is not sold, not shared with advertisers and not used for advertising or for training AI models. The game’s use of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">Google API Services User Data Policy</a>, including its Limited Use requirements.'],
    ['Feedback', 'If you send feedback, the game stores your message, the contact you may choose to add, and technical details that help to find a fault: your place in the city, vehicle, frame rate, graphics settings and graphics card, screen size, browser and game version. It is not linked to your account, only the maker of the game reads it, and it is deleted after one year at the latest. To limit spam your connection is counted for one day in a scrambled form that does not show your IP address.'],
    ['Cookies', 'One cookie keeps you signed in for up to 180 days, and another lasts for ten minutes while you sign in. There are no advertising or tracking cookies.'],
    ['Who handles it', 'The site and its database run on Cloudflare, which like any web host processes technical data such as your IP address to deliver and protect the site. The live weather in the game comes from Open-Meteo, which receives a request from your browser. Google handles the sign-in itself under its own privacy policy.'],
    ['How long, and how to delete it', 'Your account stays until you delete it. In the game open Settings, Account, Delete account: the account, its progress and every sign-in are removed from the database at once. Cloudflare’s automatic backups of the database expire within 30 days. You can also take away the game’s access in your <a href="https://myaccount.google.com/connections" rel="noopener">Google account</a>.'],
    ['Children', 'A child should sign in only with the permission of a parent or guardian. Playing as a guest needs no personal information.'],
    ['Changes and questions', 'If this policy changes, the new version appears here with its date. ' + CONTACT],
  ]],
  terms: ['Terms of use', [
    ['', 'By playing Patna Simulation you agree to these terms. Last updated: 29 December 2026.'],
    ['The game', 'You may play the game for free for your own entertainment. It is a work of fiction: do not use it for navigation or as a statement of fact about any place, person or business. In real life follow traffic laws.'],
    ['Fair use', 'Do not attack, overload or misuse the site, get into other players’ accounts, or pass the game off as your own work.'],
    ['Accounts', 'Signing in is optional. You can delete your account at any time under Settings, Account. An account that is used to harm the site or other players may be closed.'],
    ['No guarantee', 'The game is offered as it is. It may change, stop for maintenance or end, and saved progress can be lost. As far as the law allows, the publisher is not liable for damage that comes from using the game.'],
    ['Law and questions', 'These terms follow the laws of India. ' + CONTACT],
  ]],
};
const style = page.match(/<style>[\s\S]*?<\/style>/)[0];
const files = { [FILE]: page };
for (const [name, [title, parts]] of Object.entries(PAGES)) files[path.join(ROOT, name + '.html')] = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${title} · Patna Simulation</title>
${style}
</head>
<body><main>
<p><a href="/">Patna Simulation</a></p>
<h1>${title}</h1>
${parts.map(([head, text]) => (head ? `<h3>${head}</h3>\n` : '') + `<p>${text}</p>`).join('\n')}
<p><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of use</a></p>
</main></body></html>
`;
for (const [file, text] of Object.entries(files)) {
  if (!process.argv.includes('--check')) fs.writeFileSync(file, text);
  else if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) { console.error(path.basename(file) + ' is out of date: node tools/legal-page.mjs'); process.exitCode = 1; }
}
