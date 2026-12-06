import { Stack } from 'expo-router';
import { C } from '@/theme';

export const unstable_settings = { anchor: 'boas-vindas' };

export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }} />;
}
