import { Text } from '@/components/ui/text';
import { Button } from './ui/button';
import { Modal, View } from 'react-native';
import ImageViewer from 'react-native-image-zoom-viewer';

export default function ZoomImage({ image, visible, onClose }: { readonly image: string; readonly visible: boolean; onClose?: () => void }) {
    return (
        <Modal transparent={true} animationType="fade" visible={visible} onRequestClose={onClose}>
           <ImageViewer
                imageUrls={[{ url: image }]}
                enableImageZoom={true}
                enableSwipeDown={true}
                onSwipeDown={onClose}
                onCancel={onClose}
                backgroundColor="rgba(0,0,0,0.9)"
                renderHeader={() => (
                <View style={{ position: 'absolute', top: 40, right: 40, zIndex: 50 }}>
                    <Button onPress={onClose} accessibilityLabel="Close photo" className="bg-gray-800 rounded-full min-h-12 min-w-12 p-2">
                        <Text className="text-white text-lg font-bold">✕</Text>
                    </Button>
                </View>
                )}
            />
        </Modal>

    );
}