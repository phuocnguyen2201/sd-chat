import { View, TouchableOpacity, StyleSheet, Text as RNText } from "react-native";
import { Icon } from "@/components/ui/icon";
import ForwardIcon from "lucide-react-native/dist/esm/icons/forward";
import Trash2Icon from "lucide-react-native/dist/esm/icons/trash-2";
import EditIcon from "lucide-react-native/dist/esm/icons/square-pen";
import { useFocusOnMount } from "@/utility/overlayAccessibility";
import { automationLocatorsDataState } from "@/constants/automationLocatorsDataState";
type MessageActionProps = {
  readonly messageId: string;
  readonly msg_type: string;
  readonly isDarkMode: boolean;
  onReaction?: (messageId: string, emoji: string) => void;
  onEdit?: () => void;
  onForward?: () => void;
  onDelete?: () => void;
};

const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "😡"];

const ACTIONS = [
  { id: "edit", icon: EditIcon, label: "Edit", testID: automationLocatorsDataState.chatScreen.editMessageButton },
  { id: "forward", icon: ForwardIcon, label: "Forward", testID: automationLocatorsDataState.chatScreen.forwardMessageButton },
  { id: "delete", icon: Trash2Icon, label: "Delete", testID: automationLocatorsDataState.chatScreen.deleteMessageButton },
];

export function MessageAction({
  messageId,
  msg_type,
  isDarkMode,
  onReaction,
  onEdit,
  onForward,
  onDelete,
}: MessageActionProps) {
  // The panel opens above the message, where a screen reader user would not look
  // for it, so take them to its first button.
  const firstButton = useFocusOnMount();

  const handleAction = (actionId: string) => {
    switch (actionId) {
      case "edit":
        onEdit?.();
        break;
      case "forward":
        onForward?.();
        break;
      case "delete":
        onDelete?.();
        break;
    }
  };
  const textColor = isDarkMode ? "#f5f5f5" : "#262626";
  const deleteColor = isDarkMode ? "#ff6b6b" : "#dc2626";

  return (
    <View style={[styles.panel, isDarkMode && styles.panelDark]}>
      <View style={styles.row}>
        {REACTIONS.map((emoji, index) => (
          <TouchableOpacity
            key={emoji}
            ref={index === 0 ? firstButton : undefined}
            accessibilityRole="button"
            accessibilityLabel={`React with ${emoji}`}
            onPress={() => onReaction?.(messageId, emoji)}
            style={styles.reaction}
          >
            <RNText style={styles.emoji}>{emoji}</RNText>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.divider, isDarkMode && styles.dividerDark]} />

      <View style={styles.row}>
        {ACTIONS.map((action) => {
          // Edit (text only) and delete show only when the caller allows them
          if (action.id === "edit" && (msg_type !== "text" || !onEdit)) {
            return null;
          }
          if (action.id === "delete" && !onDelete) {
            return null;
          }

          const color = action.id === "delete" ? deleteColor : textColor;
          return (
            <TouchableOpacity
              key={action.id}
              testID={action.testID}
              accessibilityRole="button"
              onPress={() => handleAction(action.id)}
              style={styles.action}
              disabled={action.id === "forward" && !onForward}
            >
              <Icon as={action.icon} size="md" style={{ color }} />
              <RNText style={[styles.label, { color }]}>{action.label}</RNText>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: "#fff",
    borderRadius: 22,
    padding: 6,
    marginVertical: 8,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  panelDark: {
    backgroundColor: "#262626",
  },
  row: {
    flexDirection: "row",
  },
  reaction: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  emoji: {
    fontSize: 26,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#dbdbdb",
    marginVertical: 4,
    marginHorizontal: 8,
  },
  dividerDark: {
    backgroundColor: "#4a4a4a",
  },
  action: {
    flex: 1,
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 12,
    marginTop: 4,
  },
});
