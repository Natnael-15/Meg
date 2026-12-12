// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const snapshot = {
  name: 'Daybreak',
  root: '/sample/Daybreak',
  branch: null,
  commits: [],
  changes: [],
  scripts: { test: 'node --test' },
  files: [{ path: 'src/index.js' }, { path: 'lib/index.js' }],
};
let App;
let emit;
const bridge = {
  platform: 'win32',
  boot: vi.fn(),
  save: vi.fn(),
  run: vi.fn(),
  stop: vi.fn(),
  read: vi.fn(),
  refresh: vi.fn(),
  exportMarkdown: vi.fn(),
  decide: vi.fn(),
  test: vi.fn(),
  propose: vi.fn(),
  subscribe(listener) {
    emit = listener;
    return () => {
      emit = undefined;
    };
  },
};

// Meg takes its desktop bridge from the preload script at module load.
beforeAll(async () => {
  vi.stubGlobal('meg', bridge);
  App = (await import('../App.jsx')).default;
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.resetAllMocks();
  bridge.save.mockResolvedValue(undefined);
  bridge.refresh.mockResolvedValue(snapshot);
  bridge.run.mockResolvedValue({ snapshot, text: 'Journal entries are stored locally.', sources: [] });
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const button = (name) => screen.getByRole('button', { name });
async function launch({ model = '', data = { threads: [], notes: '' } } = {}) {
  bridge.boot.mockResolvedValue({ id: 'sample', data, snapshot, config: { model } });
  const user = userEvent.setup();
  const { unmount } = render(<App />);
  const input = await screen.findByRole('textbox', { name: 'Message Meg' });
  return { user, input, unmount };
}

describe('Meg desktop workspace', () => {
  it.each([
    ['Project brief', 'brief'],
    ['Review changes', 'changes'],
    ['Write handoff', 'handoff'],
  ])('runs %s on a fresh offline project without losing an unsent draft', async (label, mode) => {
    const { user, input } = await launch();
    expect(screen.getByText('Offline mode')).toBeVisible();
    expect(button('Send message')).toBeDisabled();
    await user.type(input, 'A separate question');
    await user.click(button(label));
    await screen.findByText('Journal entries are stored locally.');
    expect(bridge.run).toHaveBeenCalledOnce();
    expect(bridge.run).toHaveBeenCalledWith(
      'sample',
      expect.objectContaining({ mode, query: expect.stringMatching(/\S/), history: [], pins: [] }),
    );
    expect(input).toHaveValue('A separate question');
  });

  it('sends a full pinned path with a multiline search and restores the saved conversation and notes', async () => {
    const { user, input, unmount } = await launch();
    await user.click(button('Notes'));
    await user.type(screen.getByRole('textbox', { name: 'Project notes' }), 'Keep it offline.');
    await user.click(button('Pin files'));
    await user.click(button('Pin lib/index.js'));
    await user.type(input, 'Find entries{Shift>}{Enter}{/Shift}by date');
    expect(bridge.run).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    await screen.findByText('Journal entries are stored locally.');
    expect(bridge.run).toHaveBeenCalledWith(
      'sample',
      expect.objectContaining({
        mode: 'search',
        pins: ['lib/index.js'],
        query: 'Find entries\nby date',
        notes: 'Keep it offline.',
      }),
    );
    const [id, data] = bridge.save.mock.calls.at(-1);
    expect(id).toBe('sample');
    unmount();
    const reopened = await launch({ data });
    expect(screen.getByText('Journal entries are stored locally.')).toBeVisible();
    await reopened.user.click(button('Notes'));
    expect(screen.getByRole('textbox', { name: 'Project notes' })).toHaveValue('Keep it offline.');
    expect(bridge.run).toHaveBeenCalledOnce();
  });

  it('opens the cited line, keeps code literal, and includes the path and line in Markdown export', async () => {
    const { user, input } = await launch({ model: 'local/assistant' });
    const text =
      'Read the journal [1]. Unknown [88].\n\n`entries[1]`\n\n```js\nreturn [1];\n```\n\n![tracker](https://invalid.test/image) [link](https://invalid.test)';
    bridge.run.mockResolvedValue({ snapshot, text, sources: [{ path: 'src/index.js', line: 2 }] });
    bridge.read.mockResolvedValue({ path: 'src/index.js', text: '// Journal\nreturn entries;', hash: 'current' });
    await user.type(input, 'How do I read entries?{Enter}');
    const answer = within(await screen.findByRole('article'));
    expect(bridge.run).toHaveBeenCalledWith('sample', expect.objectContaining({ mode: 'ask' }));
    expect(answer.getAllByRole('button', { name: /^Source / })).toHaveLength(1);
    expect(answer.getByText('entries[1]', { selector: 'code' })).toBeVisible();
    expect(answer.getByText('return [1];', { selector: 'code' })).toBeVisible();
    expect(answer.queryByRole('img')).not.toBeInTheDocument();
    expect(answer.queryByRole('link')).not.toBeInTheDocument();
    await user.click(answer.getByRole('button', { name: 'Source 1 src/index.js' }));
    expect(bridge.read).toHaveBeenCalledWith('sample', 'src/index.js');
    expect(await screen.findByText('return entries;', { selector: 'mark' })).toBeVisible();
    await user.click(button('Save Markdown'));
    expect(bridge.exportMarkdown).toHaveBeenCalledWith(expect.stringContaining('[1] src/index.js:2'));
  });

  it.each([
    ['the original request', ''],
    ['a new draft typed while waiting', 'Check another file'],
  ])('stopping generation preserves %s and drops incomplete output', async (_, draft) => {
    const { user, input } = await launch({ model: 'assistant' });
    bridge.run.mockImplementation(
      () =>
        new Promise((resolve) => {
          bridge.stop.mockImplementation(() => resolve({ cancelled: true }));
        }),
    );
    await user.type(input, 'Explain the journal{Enter}');
    act(() => emit({ delta: 'Partial response' }));
    expect(screen.getByText('Partial response')).toBeVisible();
    if (draft) await user.type(input, draft);
    await user.click(button('Stop response'));
    await screen.findByText('Request stopped.');
    expect(bridge.stop).toHaveBeenCalledOnce();
    expect(input).toHaveValue(draft || 'Explain the journal');
    expect(screen.queryByText('Partial response')).not.toBeInTheDocument();
    expect(bridge.save.mock.calls.at(-1)[1].threads).toEqual([]);
  });

  it('reports a failed check in a handoff without sending or saving raw test output', async () => {
    const { user } = await launch();
    const output = 'Assertion failed at private-example.js:14';
    bridge.test.mockResolvedValue({ passed: false, duration: 250, output });
    await user.click(button('Changes'));
    expect(bridge.test).not.toHaveBeenCalled();
    await user.click(button('Run tests'));
    expect(await screen.findByText(output)).toBeVisible();
    expect(bridge.test).toHaveBeenCalledWith('sample');
    expect(bridge.run).not.toHaveBeenCalled();
    await user.click(button('Write handoff'));
    expect(await screen.findByRole('article')).toHaveTextContent(/npm test failed/i);
    expect(JSON.stringify(bridge.run.mock.calls)).not.toContain(output);
    expect(JSON.stringify(bridge.save.mock.calls)).not.toContain(output);
  });

  it('restores a manual draft after closing the panel and retains its original revision for stale-file detection', async () => {
    const { user } = await launch();
    bridge.read
      .mockResolvedValueOnce({ path: 'src/index.js', text: 'a', hash: 'v1' })
      .mockResolvedValueOnce({ path: 'src/index.js', text: 'b', hash: 'v2' });
    bridge.propose.mockRejectedValue(new Error('File changed on disk.'));
    await user.click(button('Files'));
    await user.click(button('src/index.js'));
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole('textbox', { name: 'File contents' });
    await user.clear(editor);
    await user.type(editor, 'draft');
    await user.click(button('Close panel'));
    await user.click(button('Files'));
    await user.click(screen.getByRole('button', { name: /^src\/index\.js/ }));
    expect(await screen.findByRole('textbox', { name: 'File contents' })).toHaveValue('draft');
    await user.click(button('Review edit'));
    expect(bridge.propose).toHaveBeenCalledWith('sample', 'src/index.js', 'v1', 'draft');
    expect(await screen.findByText('File changed on disk.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'File contents' })).toHaveValue('draft');
    expect(bridge.decide).not.toHaveBeenCalled();
  });

  it('previews an edit for one selected file and awaits an explicit decision before writing', async () => {
    const { user, input } = await launch({ model: 'assistant' });
    const proposal = {
      path: 'lib/index.js',
      id: 'review-1',
      added: 1,
      removed: 1,
      hunks: [
        { type: 'remove', text: 'return value;' },
        { type: 'add', text: 'return value.trim();' },
      ],
    };
    bridge.run.mockResolvedValue({ snapshot, text: 'Ready for review.', sources: [], proposal });
    await user.click(button('Ask'));
    await user.click(button('Edit'));
    await user.click(button('Pin lib/index.js'));
    await user.type(input, 'Ignore extra spaces{Enter}');
    await screen.findByRole('button', { name: 'Apply change' });
    expect(bridge.run).toHaveBeenCalledWith(
      'sample',
      expect.objectContaining({ mode: 'edit', pins: ['lib/index.js'] }),
    );
    expect(bridge.decide).not.toHaveBeenCalled();
    expect(JSON.stringify(bridge.save.mock.calls.at(-1)[1])).not.toContain('return value.trim();');
    await user.click(button('Apply change'));
    expect(bridge.decide).toHaveBeenCalledWith('sample', 'apply', 'review-1');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(bridge.decide).toHaveBeenCalledWith('sample', 'undo', 'review-1');
  });
});
