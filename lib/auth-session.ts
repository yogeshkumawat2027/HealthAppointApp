import AsyncStorage from '@react-native-async-storage/async-storage';

import { AUTH_SESSION_KEY } from '@/constants/api';

export type UserRole = 'doctor' | 'patient';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  profileCompleted: boolean;
  imageUrl?: string;
  mobileNumber?: string;
  specialization?: string;
  yearsOfExperience?: number;
  bio?: string;
};

export type AuthSession = {
  token: string;
  user: AuthUser;
};

let inMemorySession: string | null = null;

async function readSessionValue() {
  try {
    const value = await AsyncStorage.getItem(AUTH_SESSION_KEY);
    inMemorySession = value;
    return value;
  } catch {
    return inMemorySession;
  }
}

async function writeSessionValue(value: string) {
  inMemorySession = value;

  try {
    await AsyncStorage.setItem(AUTH_SESSION_KEY, value);
  } catch {
    // Fallback to in-memory storage if native storage is unavailable.
  }
}

async function removeSessionValue() {
  inMemorySession = null;

  try {
    await AsyncStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Fallback to in-memory storage if native storage is unavailable.
  }
}

export async function loadAuthSession() {
  const rawSession = await readSessionValue();

  if (!rawSession) {
    return null;
  }

  try {
    return JSON.parse(rawSession) as AuthSession;
  } catch {
    await removeSessionValue();
    return null;
  }
}

export async function saveAuthSession(session: AuthSession) {
  await writeSessionValue(JSON.stringify(session));
}

export async function clearAuthSession() {
  await removeSessionValue();
}

export function isDoctor(user: AuthUser) {
  return user.role === 'doctor';
}