import { describe, expect, it } from '@jest/globals';
import { searchEmojis } from '../emojiSearch';

describe('searchEmojis', () => {
  it('finds by name first, then by keyword', () => {
    expect(searchEmojis('red heart', 5)[0]).toBe('❤️');
    expect(searchEmojis('Pizza', 5)).toEqual(['🍕']);
    expect(searchEmojis('lol', 32)).toContain('😂');
    expect(searchEmojis('fire', 5)[0]).toBe('🔥'); // not the fire engine
  });

  it('matches the start of words, in any order, ignoring case and spaces', () => {
    expect(searchEmojis('  VIET ', 5)).toEqual(['🇻🇳']);
    expect(searchEmojis('heart red', 5)).toContain('❤️');
    expect(searchEmojis('izza', 5)).toEqual([]);
  });

  it('returns nothing for an empty search and respects the limit', () => {
    expect(searchEmojis('  ', 5)).toEqual([]);
    expect(searchEmojis('face', 10)).toHaveLength(10);
  });
});
