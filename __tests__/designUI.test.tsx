import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Toggle } from '@/components/ui';
import { Enter } from '@/components/Motion';
import { GoogleLogo } from '@/components/GoogleLogo';
import { shortTime } from '@/components/ContactRow';
import { recallPerson, rememberPerson } from '@/lib/personCache';
import { onboardingKey } from '@/lib/onboarding';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('interruptor avisa a troca e respeita desativado', async () => {
  const onChange = jest.fn();
  const { rerender } = await render(<Toggle value={false} onChange={onChange} label="Aparecer em Pessoas por perto" />);
  await fireEvent.press(screen.getByLabelText('Aparecer em Pessoas por perto'));
  expect(onChange).toHaveBeenCalledWith(true);
  expect(screen.getByRole('switch').props.accessibilityState).toEqual({ checked: false, disabled: false });
  await rerender(<Toggle value onChange={onChange} label="Aparecer em Pessoas por perto" disabled />);
  await fireEvent.press(screen.getByLabelText('Aparecer em Pessoas por perto'));
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('animação de entrada mostra o conteúdo', async () => {
  await render(<Enter kind="up" delay={40}><Text>Pessoas por perto</Text></Enter>);
  expect(screen.getByText('Pessoas por perto')).toBeTruthy();
});

test('logo do Google tem as 4 cores oficiais', async () => {
  const { toJSON } = await render(<GoogleLogo />);
  const json = JSON.stringify(toJSON());
  for (const c of ['EA4335', '4285F4', 'FBBC05', '34A853']) expect(json).toContain('"payload":' + (0xff000000 + parseInt(c, 16)));
});

test('horário curto da lista de conversas', () => {
  const now = new Date();
  expect(shortTime(0)).toBe('');
  expect(shortTime(now.getTime())).toMatch(/^\d{2}:\d{2}$/);
  const y = new Date(now); y.setDate(now.getDate() - 1);
  expect(shortTime(y.getTime())).toBe('Ontem');
});

test('cache do perfil tocado e chave de primeiro acesso por conta', () => {
  const profile = { displayName: 'Ana', age: 30, photoURL: null, bio: '', heightCm: null, weightKg: null, bodyType: null, styles: [], lookingFor: [], interests: [], visible: true };
  rememberPerson('u1', { profile, distance: 'Até 5 km' });
  expect(recallPerson('u1')?.distance).toBe('Até 5 km');
  expect(recallPerson('u2')).toBeNull();
  expect(onboardingKey('a')).not.toBe(onboardingKey('b'));
});
