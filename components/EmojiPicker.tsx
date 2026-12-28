import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import SearchIcon from 'lucide-react-native/dist/esm/icons/search';
import XIcon from 'lucide-react-native/dist/esm/icons/x';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import { searchEmojis } from '@/utility/emojiSearch';

// Shown before anything is searched.
const COMMON = [
  '😀', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔',
  '😢', '😭', '😡', '😱', '😴', '🥳', '🥺', '🙄',
  '👍', '👎', '👏', '🙏', '💪', '👋', '👌', '🤝',
  '❤️', '💔', '🔥', '🎉', '✨', '💯', '✅', '👀',
];
// shortcut: English search words only, use emojibase's other languages if people need them.
const MAX_RESULTS = 40;

/** Emoji search box with a grid below it, or one line of emojis while the keyboard is open. */
export function EmojiPicker({
  isDarkMode,
  onPick,
  onClose,
}: {
  readonly isDarkMode: boolean;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  // The message box closes this panel, so an open keyboard belongs to the search box.
  const [keyboardOpen, setKeyboardOpen] = useState(() => !!Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const emojis = query.trim() ? searchEmojis(query, MAX_RESULTS) : COMMON;
  const mutedColor = isDarkMode ? '#a8a8a8' : '#737373';

  const items = emojis.map((emoji) => (
    <Pressable
      key={emoji}
      accessibilityRole="button"
      accessibilityLabel={emoji}
      onPress={() => onPick(emoji)}
      style={keyboardOpen ? styles.lineItem : styles.gridItem}
    >
      <Text style={styles.emoji}>{emoji}</Text>
    </Pressable>
  ));

  return (
    <View>
      <View style={[styles.search, isDarkMode && styles.searchDark]}>
        <Icon as={SearchIcon} size="sm" style={{ color: mutedColor }} />
        <TextInput
          testID={automationLocatorsDataState.chatScreen.emojiSearchInput}
          accessibilityLabel="Search emojis"
          style={[styles.input, { color: isDarkMode ? '#f5f5f5' : '#262626' }]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search emojis"
          placeholderTextColor={mutedColor}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        <Pressable
          testID={automationLocatorsDataState.chatScreen.closeEmojisButton}
          accessibilityRole="button"
          accessibilityLabel="Close emojis"
          onPress={onClose}
          style={styles.close}
        >
          <Icon as={XIcon} size="sm" style={{ color: mutedColor }} />
        </Pressable>
      </View>
      {emojis.length === 0 ? (
        <Text style={[styles.empty, { color: mutedColor }]}>No emojis found</Text>
      ) : keyboardOpen ? (
        <ScrollView
          // Back to the best match when the search changes.
          key={query}
          horizontal
          keyboardShouldPersistTaps="always"
          showsHorizontalScrollIndicator={false}
        >
          {items}
        </ScrollView>
      ) : (
        <View style={styles.grid}>{items}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Flat and gray, unlike the white, outlined message box.
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#e5e7eb',
  },
  searchDark: { backgroundColor: '#1a1a1a' },
  input: { flex: 1, minHeight: 48, paddingVertical: 0, fontSize: 14 },
  // Reaches the edge of the box, past its padding.
  close: { width: 48, height: 48, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: 4 },
  gridItem: { width: '12.5%', height: 48, alignItems: 'center', justifyContent: 'center' },
  lineItem: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 26, lineHeight: 34 },
  empty: { minHeight: 48, paddingVertical: 14, textAlign: 'center', fontSize: 14 },
});
