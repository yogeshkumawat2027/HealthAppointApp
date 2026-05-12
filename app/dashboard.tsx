import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, SafeAreaView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';

import { DoctorDashboard } from '@/components/dashboard/DoctorDashboardModern';
import { PatientDashboard } from '@/components/dashboard/PatientDashboard';
import { API_BASE_URL } from '@/constants/api';
import { clearAuthSession, loadAuthSession, saveAuthSession, type AuthSession } from '@/lib/auth-session';

const apiAuthMe = `${API_BASE_URL}/api/auth/me`;

export default function DashboardScreen() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const bootstrap = async () => {
      try {
        const stored = await loadAuthSession();
        if (!stored?.token || !stored.user) {
          router.replace('/');
          return;
        }

        const meResponse = await fetch(apiAuthMe, {
          headers: {
            Authorization: `Bearer ${stored.token}`,
          },
        });
        const meData = await meResponse.json();
        if (!meResponse.ok) {
          await clearAuthSession();
          router.replace('/');
          return;
        }

        const freshSession: AuthSession = {
          token: stored.token,
          user: meData.user,
        };

        await saveAuthSession(freshSession);

        if (!mounted) {
          return;
        }

        if (!freshSession.user.profileCompleted) {
          router.replace('/complete-profile');
          return;
        }

        setSession(freshSession);
      } catch (error) {
        Alert.alert('Dashboard', error instanceof Error ? error.message : 'Could not load dashboard');
        router.replace('/');
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    bootstrap();

    return () => {
      mounted = false;
    };
  }, []);

  const handleLogout = async () => {
    await clearAuthSession();
    router.replace('/');
  };

  if (loading || !session) {
    return (
      <SafeAreaView style={styles.loaderScreen}>
        <ActivityIndicator size="large" color="#0B6B5C" />
        <Text style={styles.loaderText}>Loading dashboard...</Text>
      </SafeAreaView>
    );
  }

  if (session.user.role === 'doctor') {
    return <DoctorDashboard session={session} onLogout={handleLogout} />;
  }

  return <PatientDashboard session={session} onLogout={handleLogout} />;
}

const styles = StyleSheet.create({
  loaderScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#F2FBF8',
  },
  loaderText: {
    color: '#16423C',
    fontSize: 15,
    fontWeight: '600',
  },
});
