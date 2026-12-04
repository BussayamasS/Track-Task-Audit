export type MentionAccount = { id: number; username: string; name: string };

/** Only a standalone @username is a mention; addresses and URLs remain ordinary text. */
export function mentionParts(text: string, people: MentionAccount[]) {
  const parts: { text: string; person?: MentionAccount }[] = [];
  let last = 0;
  const names = new Map(people.map(person => [person.username.toLowerCase(), person]));
  for (const match of text.matchAll(/(^|[\s(\[{"'“‘,:;!?])@([A-Za-z0-9._-]+)/g)) {
    let username = match[2];
    while (username.endsWith(".") && !names.has(username.toLowerCase())) username = username.slice(0, -1);
    const person = names.get(username.toLowerCase());
    if (!person) continue;
    const start = match.index! + match[1].length;
    if (start > last) parts.push({ text: text.slice(last, start) });
    last = start + username.length + 1;
    parts.push({ text: text.slice(start, last), person });
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export const mentionIds = (text: string, people: MentionAccount[]) => [...new Set(mentionParts(text, people).flatMap(part => part.person ? [part.person.id] : []))];
