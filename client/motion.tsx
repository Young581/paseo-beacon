import { Icon } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
  View,
} from "react-native";

// React Native Web emits warnings if useNativeDriver is true; keep native driver on iOS/Android only.
const USE_NATIVE_DRIVER = Platform.OS !== "web";

/**
 * Subtle fade + gentle vertical glide on mount (no layout height animation, so zero scroll jump).
 */
export function FadeSlideIn({
  children,
  duration = 190,
  offsetY = 6,
  style,
}: {
  children: ReactNode;
  duration?: number;
  offsetY?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [duration, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [offsetY, 0],
  });

  return (
    <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Smoothly animated percentage progress bar (e.g. remaining quota or context window usage).
 */
export function AnimatedProgressBar({
  percent,
  color,
  trackColor,
  height = 6,
  minVisiblePercent = 2,
  duration = 360,
}: {
  percent: number;
  color: string;
  trackColor: string;
  height?: number;
  minVisiblePercent?: number;
  duration?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const target = clamped > 0 ? Math.max(minVisiblePercent, clamped) : 0;
  const widthAnim = useRef(new Animated.Value(target)).current;

  useEffect(() => {
    const anim = Animated.timing(widthAnim, {
      toValue: target,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.start();
    return () => anim.stop();
  }, [duration, target, widthAnim]);

  const animatedWidth = widthAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ["0%", "100%"],
  });

  return (
    <View
      style={{
        height,
        borderRadius: 999,
        backgroundColor: trackColor,
        overflow: "hidden",
      }}
    >
      <Animated.View
        style={{
          height: "100%",
          width: animatedWidth,
          borderRadius: 999,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

/**
 * Smoothly rotates a ChevronRight icon between 0deg (collapsed) and 90deg (expanded).
 */
export function ChevronRotate({
  expanded,
  size = 13,
  color,
}: {
  expanded: boolean;
  size?: number;
  color: string;
}) {
  const rot = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    const anim = Animated.timing(rot, {
      toValue: expanded ? 1 : 0,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    anim.start();
    return () => anim.stop();
  }, [expanded, rot]);

  const rotate = rot.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "90deg"],
  });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name="ChevronRight" size={size} color={color} />
    </Animated.View>
  );
}

/**
 * Continuously spins an Icon (e.g. RefreshCw) while `spinning` is true.
 */
export function SpinningIcon({
  name,
  size,
  color,
  spinning,
}: {
  name: string;
  size: number;
  color: string;
  spinning: boolean;
}) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!spinning) {
      spin.stopAnimation();
      spin.setValue(0);
      return;
    }
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 750,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin, spinning]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <Icon name={name} size={size} color={color} />
    </Animated.View>
  );
}

/**
 * Gentle breathing status indicator dot when `pulse` is true.
 */
export function PulseDot({
  size = 7,
  color,
  pulse = false,
}: {
  size?: number;
  color: string;
  pulse?: boolean;
}) {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!pulse) {
      opacity.stopAnimation();
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.35,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 950,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, pulse]);

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        backgroundColor: color,
        opacity,
      }}
    />
  );
}

/**
 * Pressable with crisp tactile scale + opacity feedback on press.
 */
export function TactilePressable({
  style,
  scaleOnPress = 0.975,
  disabled,
  ...rest
}: Omit<PressableProps, "style"> & {
  style?: StyleProp<ViewStyle>;
  scaleOnPress?: number;
}) {
  return (
    <Pressable
      disabled={disabled}
      {...rest}
      style={({ pressed }) => [
        style,
        pressed && !disabled
          ? { opacity: 0.82, transform: [{ scale: scaleOnPress }] }
          : undefined,
      ]}
    />
  );
}
