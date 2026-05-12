import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  Image,
  StyleSheet,
  Text,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import { Link, router } from 'expo-router';

import { API_BASE_URL } from '@/constants/api';
import LaunchSplash from '@/components/LaunchSplash';
import { loadAuthSession, saveAuthSession, type AuthSession } from '@/lib/auth-session';

type LoginResponse = {
  token: string;
  user: AuthSession['user'];
  message?: string;
};

export default function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isSplashDone, setIsSplashDone] = useState(false);
  const [nextRoute, setNextRoute] = useState<'/dashboard' | '/complete-profile' | null>(null);
  const didNavigateRef = useRef(false);

  useEffect(() => {
    let isMounted = true;

    const bootstrap = async () => {
      try {
        const session = await loadAuthSession();

        if (!isMounted) {
          return;
        }

        if (session?.token && session.user) {
          setNextRoute(session.user.profileCompleted ? '/dashboard' : '/complete-profile');
        }
      } catch {
        if (isMounted) {
          Alert.alert('Session issue', 'Please sign in again.');
        }
      } finally {
        if (isMounted) {
          setIsCheckingSession(false);
        }
      }
    };

    const guardTimeout = setTimeout(() => {
      if (isMounted) {
        setIsCheckingSession(false);
      }
    }, 3000);

    bootstrap();

    return () => {
      isMounted = false;
      clearTimeout(guardTimeout);
    };
  }, []);

  useEffect(() => {
    if (!isSplashDone || isCheckingSession || !nextRoute || didNavigateRef.current) {
      return;
    }

    didNavigateRef.current = true;
    router.replace(nextRoute);
  }, [isCheckingSession, isSplashDone, nextRoute]);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert('Missing fields', 'Email and password are required.');
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });

      const data = (await response.json()) as LoginResponse & { message?: string };

      if (!response.ok) {
        throw new Error(data.message || 'Login failed');
      }

      await saveAuthSession({ token: data.token, user: data.user });
      router.replace('/dashboard');
    } catch (error) {
      Alert.alert('Login failed', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isSplashDone || isCheckingSession) {
    return <LaunchSplash onFinish={() => setIsSplashDone(true)} />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.backgroundOrbOne} />
          <View style={styles.backgroundOrbTwo} />

          <View style={styles.heroCard}>
            <Image
              source={require('../assets/logo/HealthAppoint.png')}
              resizeMode="contain"
              style={styles.logoImage}
            />
            <Text style={styles.brandTitle}>HealthAppoint</Text>
          </View>

          <View style={styles.formCard}>
            <Text style={styles.cardTitle}>Sign in</Text>
            <Text style={styles.cardCopy}>Welcome back</Text>

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
              placeholderTextColor="#7A8793"
            />

            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
              placeholderTextColor="#7A8793"
            />

            <Pressable
              onPress={handleLogin}
              disabled={isSubmitting}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}>
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Sign in</Text>
              )}
            </Pressable>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>New to HealthAppoint?</Text>
              <Link href="/register" asChild>
                <Pressable>
                  <Text style={styles.footerLink}>Create account</Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: '#F2FBF8',
  },
  scrollContent: {
    flexGrow: 1,
    padding: 20,
    justifyContent: 'center',
    gap: 16,
  },
  backgroundOrbOne: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 220,
    backgroundColor: 'rgba(11, 107, 92, 0.10)',
    top: -70,
    right: -70,
  },
  backgroundOrbTwo: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 160,
    backgroundColor: 'rgba(241, 170, 55, 0.16)',
    bottom: 20,
    left: -50,
  },
  heroCard: {
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  logoImage: {
    width: 90,
    height: 90,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: '#0B6B5C',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    gap: 14,
    borderWidth: 1,
    borderColor: '#D9EEE9',
  },
  cardTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#12312C',
    textAlign: 'center',
  },
  cardCopy: {
    color: '#61717A',
    fontSize: 14,
    marginBottom: 8,
    textAlign: 'center',
  },
  input: {
    backgroundColor: '#F4FAF8',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#12312C',
  },
  primaryButton: {
    backgroundColor: '#0B6B5C',
    paddingVertical: 15,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 4,
  },
  buttonPressed: {
    opacity: 0.88,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  footerText: {
    color: '#61717A',
  },
  footerLink: {
    color: '#0B6B5C',
    fontWeight: '800',
  },
});