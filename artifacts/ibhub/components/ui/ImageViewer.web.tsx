import React, { useCallback, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

interface UseImageViewerReturn {
  open: (images: string[], index?: number) => void;
  viewer: React.ReactNode;
}

export function useImageViewer(): UseImageViewerReturn {
  const [visible, setVisible] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  const open = useCallback((urls: string[], startIndex = 0) => {
    setImages(urls);
    setIndex(Math.max(0, Math.min(startIndex, urls.length - 1)));
    setVisible(urls.length > 0);
  }, []);

  const close = useCallback(() => setVisible(false), []);
  const previous = useCallback(() => setIndex(current => Math.max(0, current - 1)), []);
  const next = useCallback(() => setIndex(current => Math.min(images.length - 1, current + 1)), [images.length]);

  const viewer = (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar imagem" onPress={close} style={styles.close}>
          <Text style={styles.controlText}>×</Text>
        </Pressable>
        {images[index] ? (
          <Image source={{ uri: images[index] }} style={styles.image} resizeMode="contain" />
        ) : null}
        {images.length > 1 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Imagem anterior"
              disabled={index === 0}
              onPress={previous}
              style={[styles.arrow, styles.left, index === 0 && styles.disabled]}
            >
              <Text style={styles.controlText}>‹</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Próxima imagem"
              disabled={index === images.length - 1}
              onPress={next}
              style={[styles.arrow, styles.right, index === images.length - 1 && styles.disabled]}
            >
              <Text style={styles.controlText}>›</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </Modal>
  );

  return { open, viewer };
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.94)",
  },
  image: {
    width: "92%",
    height: "88%",
  },
  close: {
    position: "absolute",
    top: 20,
    right: 20,
    zIndex: 2,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  arrow: {
    position: "absolute",
    top: "48%",
    width: 48,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  left: { left: 12 },
  right: { right: 12 },
  disabled: { opacity: 0.25 },
  controlText: {
    color: "#fff",
    fontSize: 42,
    lineHeight: 44,
  },
});