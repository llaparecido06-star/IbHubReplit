import React, { useCallback, useState } from "react";
import ImageViewing from "react-native-image-viewing";

interface UseImageViewerReturn {
  open: (images: string[], index?: number) => void;
  viewer: React.ReactNode;
}

export function useImageViewer(): UseImageViewerReturn {
  const [visible, setVisible] = useState(false);
  const [images, setImages] = useState<{ uri: string }[]>([]);
  const [index, setIndex] = useState(0);

  const open = useCallback((urls: string[], startIndex = 0) => {
    setImages(urls.map(uri => ({ uri })));
    setIndex(startIndex);
    setVisible(true);
  }, []);

  const viewer = (
    <ImageViewing
      images={images}
      imageIndex={index}
      visible={visible}
      onRequestClose={() => setVisible(false)}
      swipeToCloseEnabled
      doubleTapToZoomEnabled
    />
  );

  return { open, viewer };
}
