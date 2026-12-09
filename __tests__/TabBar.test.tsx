import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { barPath, TabBar, TABS } from '@/components/TabBar';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

test('ordem das abas definida pelo dono', () => {
  expect(TABS.map((t) => t.label)).toEqual(['Pessoas por perto', 'Fervo', 'Conversas', 'Álbuns', 'Curtidas', 'Perfil']);
});

test('marca a aba ativa e avisa a troca', async () => {
  const onSelect = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><TabBar activeRoute="albuns" onSelect={onSelect} badges={{ notificacoes: 2 }} /></SafeAreaProvider>);
  expect(screen.getByTestId('tab-albuns').props.accessibilityState).toEqual({ selected: true });
  expect(screen.getByLabelText('Fervo: 2 novas')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('tab-curtidas'));
  expect(onSelect).toHaveBeenCalledWith('curtidas');
});

test('cavidade em U simétrica dentro da barra', () => {
  const d = barPath(390, 65, 88);
  expect(d).toContain('M0 0H323.7C');
  expect(d).toContain(' 390 58C');
  expect(d).toContain('456.3 0H780V88H0Z');
});
