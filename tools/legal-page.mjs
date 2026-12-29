// legal.html: the notice every player can read and the credits the asset licences ask for, from CREDITS.md.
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
<p>© 2026 Patna Simulation. All rights reserved. Third-party material stays under its own licence, listed below.</p>
<h2>Credits and licences</h2>
<p>Map data © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>, Open Database Licence 1.0. Several models were changed for the game: rescaled, simplified, repainted, and cleared of maker emblems and number plates. The names below are the titles their authors gave the original works.</p>
${credits(fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8'))}
</main></body></html>
`;
if (process.argv.includes('--check')) { if (!fs.existsSync(FILE) || fs.readFileSync(FILE, 'utf8') !== page) { console.error('legal.html is out of date: node tools/legal-page.mjs'); process.exit(1); } }
else fs.writeFileSync(FILE, page);
