import { Redirect } from 'expo-router';
import { useAuth } from '@/context/AuthProvider';
import { startRoute } from '@/lib/startRoute';

export default function Index() {
  const { status } = useAuth();
  if (status === 'signedOut' || status === 'needsSignup' || status === 'ready') {
    return <Redirect href={startRoute(status)} />;
  }
  return null;
}
