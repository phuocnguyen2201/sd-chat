import data from '@/constants/emojis.json';

/*
  [emoji, name, other words], lowercase ASCII, in the usual keyboard order.
  Generated from emojibase-data 18.0.0 (en), MIT License, Copyright (c)
  2017-2019 Miles Johnson. Emoji 13.0 and older only: phones without a newer
  emoji show an empty box for it.
*/
const EMOJIS = data as [string, string, string][];

/** Emojis whose name or keywords have a word starting with each typed word, best matches first. */
export function searchEmojis(query: string, limit: number): string[] {
  const text = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!text) return [];
  const words = text.split(' ');
  const has = (where: string) => words.every((word) => ` ${where}`.includes(` ${word}`));

  const inName: string[] = [];
  const nameStart: string[] = [];
  const inKeywords: string[] = [];
  for (const [emoji, name, keywords] of EMOJIS) {
    if (name === text) nameStart.unshift(emoji);
    else if (name.startsWith(text)) nameStart.push(emoji);
    else if (has(name)) inName.push(emoji);
    else if (has(`${name} ${keywords}`)) inKeywords.push(emoji);
  }
  return [...nameStart, ...inName, ...inKeywords].slice(0, limit);
}
