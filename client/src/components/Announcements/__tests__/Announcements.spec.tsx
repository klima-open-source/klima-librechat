import React from 'react';
import { RecoilRoot } from 'recoil';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/extend-expect';
import { render, screen, waitFor } from '@testing-library/react';
import { dataService, QueryKeys } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { TAnnouncementsResponse } from 'librechat-data-provider';
import Announcements from '../index';

jest.mock('librechat-data-provider', () => {
  const actual = jest.requireActual('librechat-data-provider');
  return {
    ...actual,
    dataService: {
      ...actual.dataService,
      getAnnouncements: jest.fn(),
      acknowledgeAnnouncement: jest.fn(),
    },
  };
});

const get = jest.mocked(dataService.getAnnouncements);
const ack = jest.mocked(dataService.acknowledgeAnnouncement);

const pending: TAnnouncementsResponse = {
  announcements: [
    { id: 'models', title: 'New models', content: 'Try **Neon** today' },
    { id: 'tips', title: 'Tips', content: 'Second card', buttonText: 'Close tips' },
  ],
};

function renderAnnouncements(enabled = true) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    logger: { log: () => undefined, warn: () => undefined, error: () => undefined },
  });
  const ui = (on: boolean) => (
    <QueryClientProvider client={queryClient}>
      <RecoilRoot>
        <Announcements enabled={on} />
      </RecoilRoot>
    </QueryClientProvider>
  );
  const utils = render(ui(enabled));
  return { ...utils, queryClient, enable: () => utils.rerender(ui(true)) };
}

beforeEach(() => {
  jest.clearAllMocks();
  get.mockResolvedValue(pending);
  ack.mockImplementation(async (id) => ({ id }));
});

it('waits until enabled, then renders the first card with its markdown', async () => {
  const { enable } = renderAnnouncements(false);

  expect(get).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  enable();
  const dialog = await screen.findByRole('dialog', { name: 'New models' });
  expect(get).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('region', { name: 'New models' })).toHaveTextContent('Try Neon today');
  expect(dialog.querySelector('strong')).toHaveTextContent('Neon');
  expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument();
});

it('acknowledges on click and advances to the next card', async () => {
  const { queryClient } = renderAnnouncements();

  await userEvent.click(await screen.findByRole('button', { name: 'Got it' }));

  expect(ack).toHaveBeenCalledWith('models');
  expect(await screen.findByRole('dialog', { name: 'Tips' })).toBeInTheDocument();
  await waitFor(() =>
    expect(
      queryClient.getQueryData<TAnnouncementsResponse>([QueryKeys.announcements])?.announcements,
    ).toEqual([pending.announcements[1]]),
  );

  await userEvent.click(screen.getByRole('button', { name: 'Close tips' }));
  expect(ack).toHaveBeenLastCalledWith('tips');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('does not close on Escape, matching the terms modal', async () => {
  renderAnnouncements();

  await screen.findByRole('dialog', { name: 'New models' });
  await userEvent.keyboard('{Escape}');

  expect(screen.getByRole('dialog', { name: 'New models' })).toBeInTheDocument();
  expect(ack).not.toHaveBeenCalled();
});

it('renders nothing when loading fails', async () => {
  get.mockRejectedValue(new Error('500'));
  renderAnnouncements();

  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('still advances when the acknowledgement fails', async () => {
  ack.mockRejectedValue(new Error('offline'));
  renderAnnouncements();

  await userEvent.click(await screen.findByRole('button', { name: 'Got it' }));

  expect(await screen.findByRole('dialog', { name: 'Tips' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'New models' })).not.toBeInTheDocument();
});
