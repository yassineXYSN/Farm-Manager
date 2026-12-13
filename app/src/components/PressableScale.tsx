import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { motion } from '../theme';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  /** Static style, or one that changes while pressed (e.g. a darker fill). */
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  /** How far it sinks when pressed; rows that span the screen sink less. */
  scale?: number;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const easeOut = Easing.bezier(0.23, 1, 0.32, 1);

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((value) => {
    reduceMotion = value;
  })
  .catch(() => undefined);
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value) => {
  reduceMotion = value;
});

/**
 * A Pressable that sinks slightly under the finger: the screen answers the
 * tap at once, before anything else happens. Transform only, on the native
 * thread; no movement when the phone asks for reduced motion.
 */
export function PressableScale({ style, children, scale = motion.pressScale, onPressIn, onPressOut, ...rest }: Props) {
  const value = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  useEffect(() => () => value.stopAnimation(), [value]);

  const to = (toValue: number, duration: number) =>
    Animated.timing(value, { toValue, duration, easing: easeOut, useNativeDriver: true }).start();

  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(event) => {
        setPressed(true);
        if (!reduceMotion) {
          to(scale, motion.pressMs);
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        to(1, motion.releaseMs);
        onPressOut?.(event);
      }}
      style={[resolved, { transform: [{ scale: value }] }]}
    >
      {typeof children === 'function' ? children({ pressed }) : children}
    </AnimatedPressable>
  );
}
