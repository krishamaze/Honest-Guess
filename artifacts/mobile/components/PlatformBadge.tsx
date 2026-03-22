import React from "react";
import { View, Text, StyleSheet } from "react-native";

type Platform = "instagram" | "threads";

interface PlatformBadgeProps {
  platform: Platform;
  size?: "sm" | "md";
}

export function PlatformBadge({ platform, size = "sm" }: PlatformBadgeProps) {
  const isInstagram = platform === "instagram";
  const label = isInstagram ? "IG" : "TH";
  const color = isInstagram ? "#E1306C" : "#AAAAAA";
  const isSmall = size === "sm";

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: `${color}22`,
          borderColor: `${color}55`,
          paddingHorizontal: isSmall ? 5 : 7,
          paddingVertical: isSmall ? 1 : 3,
          borderRadius: isSmall ? 4 : 6,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          {
            color,
            fontSize: isSmall ? 9 : 11,
            fontFamily: "Inter_600SemiBold",
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  label: {
    letterSpacing: 0.5,
  },
});
