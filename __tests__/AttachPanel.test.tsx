import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { AttachPanel, cellSize } from '@/components/AttachPanel';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const recents = Array.from({ length: 12 }, (_, i) => ({ id: String(i), uri: `file:///foto${i}.jpg` }));

function setup(perm: 'granted' | 'denied' | 'undetermined' = 'granted') {
  const props = { onAction: jest.fn(), onPickRecent: jest.fn(), onAskPhotos: jest.fn(), onClose: jest.fn() };
  return { props, view: render(<AttachPanel recents={recents} photosPermission={perm} {...props} />) };
}

test('uma fileira: Câmera | Galeria | Álbum | Local, sem câmera duplicada', async () => {
  await setup().view;
  const row = within(screen.getByTestId('attach-row'));
  expect(row.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Câmera', 'Galeria', 'Álbum', 'Local']);
  expect(screen.getAllByLabelText('Câmera')).toHaveLength(1);
});

test('mostra exatamente 8 fotos recentes', async () => {
  await setup().view;
  expect(within(screen.getByTestId('attach-grid')).getAllByLabelText('Enviar foto recente')).toHaveLength(8);
});

test('4 por linha em telas pequenas, médias e grandes', () => {
  for (const w of [320, 360, 390, 430, 768]) {
    const side = cellSize(w);
    expect(side * 4 + 2 * 3).toBeLessThanOrEqual(w);
    expect(side * 5 + 2 * 4).toBeGreaterThan(w);
  }
});

test('ações, foto e fechar chamam o que devem; fecha o teclado ao abrir', async () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  const { props, view } = setup();
  await view;
  expect(dismiss).toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('attach-album'));
  expect(props.onAction).toHaveBeenCalledWith('album');
  await fireEvent.press(screen.getAllByLabelText('Enviar foto recente')[2]);
  expect(props.onPickRecent).toHaveBeenCalledWith('2');
  await fireEvent.press(screen.getByTestId('attach-close'));
  expect(props.onClose).toHaveBeenCalled();
});

test('sem permissão de fotos pede acesso em vez de mostrar a grade', async () => {
  const { props, view } = setup('undetermined');
  await view;
  expect(screen.queryByTestId('attach-grid')).toBeNull();
  await fireEvent.press(screen.getByText('Permitir acesso às fotos para ver as recentes'));
  expect(props.onAskPhotos).toHaveBeenCalled();
});

test('foto única: chave liga/desliga e mostra o estado', async () => {
  const onToggleOnce = jest.fn();
  const props = { onAction: jest.fn(), onPickRecent: jest.fn(), onAskPhotos: jest.fn(), onClose: jest.fn() };
  const view = await render(<AttachPanel recents={recents} photosPermission="granted" {...props} once={false} onToggleOnce={onToggleOnce} />);
  expect(screen.getByTestId('attach-once').props.accessibilityState).toEqual({ checked: false });
  await fireEvent.press(screen.getByTestId('attach-once'));
  expect(onToggleOnce).toHaveBeenCalledTimes(1);
  await view.rerender(<AttachPanel recents={recents} photosPermission="granted" {...props} once onToggleOnce={onToggleOnce} />);
  expect(screen.getByTestId('attach-once').props.accessibilityState).toEqual({ checked: true });
  expect(screen.getByText('Próxima foto: visualização única')).toBeTruthy();
});

test('sem onToggleOnce (outras telas) não mostra a chave', async () => {
  await setup().view;
  expect(screen.queryByTestId('attach-once')).toBeNull();
});
