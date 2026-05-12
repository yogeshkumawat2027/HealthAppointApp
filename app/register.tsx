import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { API_BASE_URL } from '@/constants/api';
import { saveAuthSession, type AuthUser, type UserRole } from '@/lib/auth-session';

type RegisterResponse = {
  token: string;
  user: AuthUser;
  message?: string;
};

const roleOptions: Array<{ label: string; value: UserRole }> = [
  { label: 'Patient', value: 'patient' },
  { label: 'Doctor', value: 'doctor' },
];

const isUserRole = (value: string): value is UserRole => value === 'patient' || value === 'doctor';

export default function RegisterScreen() {
  const params = useLocalSearchParams<{ role?: string }>();
  const initialRole = isUserRole(params.role ?? '') ? params.role : 'patient';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(initialRole);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRegister = async () => {
    if (isSubmitting) {
      return;
    }

    if (!name.trim() || !email.trim() || !password.trim()) {
      Alert.alert('Missing fields', 'Name, email, and password are required.');
      return;
    }

    setIsSubmitting(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          role,
        }),
      });

      const raw = await response.text();
      let data: RegisterResponse | null = null;

      if (raw) {
        try {
          data = JSON.parse(raw) as RegisterResponse;
        } catch {
          data = null;
        }
      }

      if (!response.ok) {
        throw new Error(data?.message || 'Registration failed');
      }

      if (!data?.token || !data?.user) {
        throw new Error('Invalid response from server');
      }

      await saveAuthSession({ token: data.token, user: data.user });
      router.replace('/complete-profile');
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        Alert.alert('Request timeout', 'Server is taking too long. Please try again in a few seconds.');
      } else {
        Alert.alert('Register failed', error instanceof Error ? error.message : 'Please try again.');
      }
    } finally {
      clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.backgroundOrbOne} />
          <View style={styles.backgroundOrbTwo} />

          <View style={styles.headerWrap}>
            <Image source={require('../assets/logo/HealthAppoint.png')} resizeMode="contain" style={styles.logoImage} />
            <Text style={styles.pageTitle}>HealthAppoint</Text>
            <Text style={styles.pageCopy}>Create account</Text>
          </View>

          <View style={styles.formWrap}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Full name"
              style={styles.input}
              placeholderTextColor="#7A8793"
            />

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

            <Text style={styles.sectionLabel}>Role</Text>
            <View style={styles.segmentWrap}>
              {roleOptions.map((option) => {
                const selected = option.value === role;

                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setRole(option.value)}
                    style={({ pressed }) => [
                      styles.segmentItem,
                      selected && styles.segmentItemActive,
                      pressed && styles.buttonPressed,
                    ]}>
                    <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={handleRegister}
              disabled={isSubmitting}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}>
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Register</Text>
              )}
            </Pressable>

            <Pressable onPress={() => router.back()} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Back to sign in</Text>
            </Pressable>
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
  headerWrap: {
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  logoImage: {
    width: 90,
    height: 90,
  },
  pageTitle: {
    color: '#0B6B5C',
    fontSize: 32,
    fontWeight: '800',
  },
  pageCopy: {
    color: '#4F5E67',
    fontSize: 14,
  },
  formWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#D9EEE9',
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 14,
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
  sectionLabel: {
    color: '#12312C',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#D8E7E3',
    borderRadius: 14,
    backgroundColor: '#F4FAF8',
    padding: 4,
    gap: 6,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 10,
    paddingVertical: 10,
  },
  segmentItemActive: {
    backgroundColor: '#0B6B5C',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#3F525B',
  },
  segmentTextActive: {
    color: '#FFFFFF',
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
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: '#0B6B5C',
    fontWeight: '800',
  },
});