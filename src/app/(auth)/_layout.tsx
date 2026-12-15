import { Stack } from 'expo-router';
import { useTheme } from '@/theme';

export const unstable_settings = { anchor: 'boas-vindas' };

export default function AuthLayout() {
  const { C } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }} />;
}
