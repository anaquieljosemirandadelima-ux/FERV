import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ThemeProvider, dark, light, makeStyles, useTheme } from '@/theme';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TabBar } from '@/components/TabBar';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

const useBox = makeStyles(({ C }) => ({ box: { backgroundColor: C.bg, color: C.ink } }));

function Probe() {
  const { C, scheme } = useTheme();
  const s = useBox();
  return <Text testID="probe" style={s.box}>{scheme + ':' + C.bg}</Text>;
}

test('fora do provedor vale o tema claro', async () => {
  await render(<Probe />);
  expect(screen.getByTestId('probe').props.children).toBe('light:' + light.bg);
});

test('tema escuro troca cores e estilos', async () => {
  await render(<ThemeProvider scheme="dark"><Probe /></ThemeProvider>);
  const el = screen.getByTestId('probe');
  expect(el.props.children).toBe('dark:' + dark.bg);
  expect(el.props.style).toMatchObject({ backgroundColor: dark.bg, color: dark.ink });
});

test('paletas têm as mesmas chaves e texto sobre amarelo continua escuro', () => {
  expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  expect(dark.onYellow).toBe(light.onYellow);
  expect(dark.bg).toBe('#0F0F11');
});

test('barra de abas mostra o fundo escuro na cavidade', async () => {
  const { toJSON } = await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider scheme="dark"><TabBar activeRoute="conversas" onSelect={() => {}} /></ThemeProvider></SafeAreaProvider>);
  expect(JSON.stringify(toJSON())).toContain(dark.bg);
});
