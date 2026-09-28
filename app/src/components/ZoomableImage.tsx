import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type NativeTouchEvent,
} from 'react-native';

import { colors, fontSize, spacing } from '../theme';
import { clampTranslation, fitSize, zoomAround, type Point, type Size } from './zoom';

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
/** Beyond this many pixels a touch is a drag, not a tap. */
const TAP_SLOP = 10;

interface Transform {
  scale: number;
  x: number;
  y: number;
}

const IDENTITY: Transform = { scale: 1, x: 0, y: 0 };

type Touch = Pick<NativeTouchEvent, 'pageX' | 'pageY'>;

const distance = (a: Touch, b: Touch) => Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);

/**
 * A photo to read closely: pinch to zoom (up to ×5), drag when zoomed,
 * double tap to zoom in on a spot or back out. Plain React Native gestures,
 * no extra native module.
 */
export function ZoomableImage({ uri }: { uri: string }) {
  const [view, setView] = useState<Size | null>(null);
  const [image, setImage] = useState<Size | null>(null);
  const [failed, setFailed] = useState(false);
  const container = useRef<View>(null);
  const origin = useRef<Point>({ x: 0, y: 0 });
  const current = useRef<Transform>(IDENTITY);
  const animated = useRef({
    scale: new Animated.Value(1),
    x: new Animated.Value(0),
    y: new Animated.Value(0),
  }).current;
  const gesture = useRef({ start: IDENTITY, touches: [] as Touch[], moved: false, lastTap: 0 });

  const content = view && image ? fitSize(image, view) : null;

  useEffect(() => {
    let alive = true;
    setImage(null);
    setFailed(false);
    Image.getSize(
      uri,
      (width, height) => alive && setImage({ width, height }),
      () => alive && setFailed(true),
    );
    current.current = IDENTITY;
    animated.scale.setValue(1);
    animated.x.setValue(0);
    animated.y.setValue(0);
    return () => {
      alive = false;
    };
  }, [uri, animated]);

  const responder = useMemo(() => {
    const set = (next: Transform) => {
      current.current = next;
      animated.scale.setValue(next.scale);
      animated.x.setValue(next.x);
      animated.y.setValue(next.y);
    };
    const animateTo = (next: Transform) => {
      current.current = next;
      Animated.parallel([
        Animated.timing(animated.scale, { toValue: next.scale, duration: 180, useNativeDriver: false }),
        Animated.timing(animated.x, { toValue: next.x, duration: 180, useNativeDriver: false }),
        Animated.timing(animated.y, { toValue: next.y, duration: 180, useNativeDriver: false }),
      ]).start();
    };
    const toView = (touch: Touch): Point => ({ x: touch.pageX - origin.current.x, y: touch.pageY - origin.current.y });
    const midpoint = (a: Touch, b: Touch): Point => toView({ pageX: (a.pageX + b.pageX) / 2, pageY: (a.pageY + b.pageY) / 2 });
    const begin = (event: GestureResponderEvent) => {
      gesture.current.start = current.current;
      gesture.current.touches = event.nativeEvent.touches.map(({ pageX, pageY }) => ({ pageX, pageY }));
    };
    const clamp = (next: Transform): Transform =>
      content && view ? { scale: next.scale, ...clampTranslation(next, next.scale, content, view) } : IDENTITY;

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        gesture.current.moved = false;
        begin(event);
      },
      onPanResponderMove: (event) => {
        const touches = event.nativeEvent.touches;
        const { start, touches: startTouches } = gesture.current;
        if (touches.length !== startTouches.length) {
          // A finger added or lifted: carry on from here.
          begin(event);
          return;
        }
        if (!view) {
          return;
        }
        if (touches.length >= 2 && startTouches.length >= 2) {
          gesture.current.moved = true;
          const startDistance = distance(startTouches[0], startTouches[1]);
          const scale = Math.min(
            MAX_SCALE,
            Math.max(1, (start.scale * distance(touches[0], touches[1])) / (startDistance || 1)),
          );
          const startFocal = midpoint(startTouches[0], startTouches[1]);
          const focal = midpoint(touches[0], touches[1]);
          const zoomed = zoomAround(startFocal, start.scale, scale, start, view);
          set(clamp({ scale, x: zoomed.x + focal.x - startFocal.x, y: zoomed.y + focal.y - startFocal.y }));
          return;
        }
        const dx = touches[0].pageX - startTouches[0].pageX;
        const dy = touches[0].pageY - startTouches[0].pageY;
        if (Math.abs(dx) + Math.abs(dy) > TAP_SLOP) {
          gesture.current.moved = true;
        }
        if (start.scale > 1) {
          set(clamp({ scale: start.scale, x: start.x + dx, y: start.y + dy }));
        }
      },
      onPanResponderRelease: (event) => {
        if (current.current.scale < 1.05) {
          animateTo(IDENTITY);
        }
        if (gesture.current.moved || !view) {
          return;
        }
        const now = Date.now();
        if (now - gesture.current.lastTap < DOUBLE_TAP_MS) {
          gesture.current.lastTap = 0;
          if (current.current.scale > 1) {
            animateTo(IDENTITY);
          } else {
            const tap = toView(event.nativeEvent.changedTouches[0] ?? event.nativeEvent);
            animateTo(clamp({ scale: DOUBLE_TAP_SCALE, ...zoomAround(tap, 1, DOUBLE_TAP_SCALE, { x: 0, y: 0 }, view) }));
          }
        } else {
          gesture.current.lastTap = now;
        }
      },
    });
  }, [animated, content, view]);

  return (
    <View
      ref={container}
      style={styles.container}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setView({ width, height });
        container.current?.measureInWindow((x, y) => {
          origin.current = { x, y };
        });
      }}
      {...responder.panHandlers}
    >
      {failed ? (
        <Text style={styles.message}>Impossible d'afficher cette image.</Text>
      ) : content ? (
        <Animated.Image
          source={{ uri }}
          style={[
            { width: content.width, height: content.height },
            { transform: [{ translateX: animated.x }, { translateY: animated.y }, { scale: animated.scale }] },
          ]}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <ActivityIndicator color={colors.onPrimary} size="large" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  message: { color: colors.onPrimary, fontSize: fontSize.body, padding: spacing.lg, textAlign: 'center' },
});
