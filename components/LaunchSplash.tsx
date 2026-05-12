import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, SafeAreaView, StyleSheet, Text, View } from 'react-native';

type LaunchSplashProps = {
  onFinish: () => void;
};

export default function LaunchSplash({ onFinish }: LaunchSplashProps) {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.88)).current;
  const healthX = useRef(new Animated.Value(-80)).current;
  const appointX = useRef(new Animated.Value(80)).current;
  const wordsOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
          easing: Easing.out(Easing.quad),
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
          easing: Easing.out(Easing.back(1.3)),
        }),
      ]),
      Animated.parallel([
        Animated.timing(wordsOpacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
          easing: Easing.out(Easing.quad),
        }),
        Animated.timing(healthX, {
          toValue: 0,
          duration: 650,
          useNativeDriver: true,
          easing: Easing.out(Easing.cubic),
        }),
        Animated.timing(appointX, {
          toValue: 0,
          duration: 650,
          useNativeDriver: true,
          easing: Easing.out(Easing.cubic),
        }),
      ]),
      Animated.delay(1500),
    ]);

    animation.start(() => {
      onFinish();
    });

    return () => {
      animation.stop();
    };
  }, [appointX, healthX, logoOpacity, logoScale, onFinish, wordsOpacity]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.centerWrap}>
        <Animated.View style={[styles.logoWrap, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}>
          <Image source={require('../assets/logo/HealthAppoint.png')} resizeMode="contain" style={styles.logo} />
        </Animated.View>

        <Animated.View style={[styles.wordRow, { opacity: wordsOpacity }]}>
          <Animated.Text style={[styles.wordHealth, { transform: [{ translateX: healthX }] }]}>Health</Animated.Text>
          <Animated.Text style={[styles.wordAppoint, { transform: [{ translateX: appointX }] }]}>Appoint</Animated.Text>
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F2FBF8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  logoWrap: {
    width: 110,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 110,
    height: 110,
  },
  wordRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordHealth: {
    fontSize: 36,
    fontWeight: '800',
    color: '#0B6B5C',
    letterSpacing: 0.4,
  },
  wordAppoint: {
    fontSize: 36,
    fontWeight: '800',
    color: '#12312C',
    letterSpacing: 0.4,
  },
});
