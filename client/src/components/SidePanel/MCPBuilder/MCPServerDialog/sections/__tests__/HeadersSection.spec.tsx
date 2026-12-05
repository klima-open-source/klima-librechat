import userEvent from '@testing-library/user-event';
import { FormProvider, useForm } from 'react-hook-form';
import { render, screen, within } from '@testing-library/react';
import type { CustomHeaderContext, CustomHeaderFormValue } from '../../utils/headers';
import type { MCPServerFormData } from '../../hooks/useMCPServerForm';
import { createCustomHeaderRow } from '../../utils/headers';
import HeadersSection from '../HeadersSection';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, options?: Record<string, string>) =>
    options?.[0] ? `${key}:${options[0]}` : key,
}));

const createContext = (overrides: Partial<CustomHeaderContext> = {}): CustomHeaderContext => ({
  storedSharedNames: new Set(),
  legacyHeaderNames: [],
  hasStoredList: false,
  ...overrides,
});

function renderSection({
  rows = [],
  context = createContext(),
}: {
  rows?: CustomHeaderFormValue[];
  context?: CustomHeaderContext;
} = {}) {
  const onValid = jest.fn();
  function Wrapper() {
    const methods = useForm<MCPServerFormData>({
      defaultValues: {
        title: 'Server',
        url: 'https://mcp.example.com/mcp',
        type: 'streamable-http',
        auth: { auth_type: 'none' as MCPServerFormData['auth']['auth_type'] },
        customHeaders: rows,
        trust: true,
      },
    });
    return (
      <FormProvider {...methods}>
        <label htmlFor="url">URL</label>
        <input id="url" {...methods.register('url')} />
        <HeadersSection context={context} />
        <button type="button" aria-label="submit" onClick={methods.handleSubmit(onValid)} />
      </FormProvider>
    );
  }
  render(<Wrapper />);
  return { onValid, user: userEvent.setup() };
}

const row = (index: number) =>
  screen.getByRole('group', { name: `com_ui_mcp_custom_header_heading:${index}` });

describe('HeadersSection', () => {
  it('adds rows, focuses the new name, and moves focus sensibly on remove', async () => {
    const { user } = renderSection();
    expect(screen.getByText('com_ui_mcp_custom_headers_empty')).toBeInTheDocument();

    const add = screen.getByRole('button', { name: /com_ui_mcp_custom_header_add/ });
    await user.click(add);
    const firstName = within(row(1)).getByRole('textbox', {
      name: 'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_name',
    });
    expect(firstName).toHaveFocus();

    await user.type(firstName, 'X-First');
    await user.click(add);
    expect(
      within(row(2)).getByRole('textbox', {
        name: 'com_ui_mcp_custom_header_heading:2 com_ui_mcp_custom_header_name',
      }),
    ).toHaveFocus();

    await user.click(
      within(row(1)).getByRole('button', { name: 'com_ui_mcp_custom_header_remove:X-First' }),
    );
    const remaining = within(row(1)).getByRole('textbox', {
      name: 'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_name',
    });
    expect(remaining).toHaveValue('');
    expect(remaining).toHaveFocus();

    await user.click(
      within(row(1)).getByRole('button', { name: 'com_ui_mcp_custom_header_remove:1' }),
    );
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(add).toHaveFocus();
  });

  it('shows a masked value for shared headers and prompt fields for user headers', async () => {
    const { user } = renderSection({ rows: [{ ...createCustomHeaderRow(), name: 'X-Key' }] });
    const group = row(1);

    const value = within(group).getByLabelText(
      'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_value',
    );
    expect(value).toHaveAttribute('type', 'password');
    expect(within(group).queryByText('com_ui_mcp_custom_header_title')).not.toBeInTheDocument();

    await user.click(
      within(group).getByRole('radio', { name: 'com_ui_mcp_custom_header_source_user' }),
    );

    expect(
      within(group).queryByLabelText(
        'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_value',
      ),
    ).not.toBeInTheDocument();
    const title = within(group).getByRole('textbox', {
      name: 'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_title',
    });
    expect(title).toHaveAttribute('placeholder', 'X-Key');
    expect(
      within(group).getByRole('textbox', {
        name: 'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_description',
      }),
    ).toBeInTheDocument();
    expect(
      within(group).getByRole('checkbox', {
        name: 'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_sensitive',
      }),
    ).toBeChecked();
  });

  it('shows the saved placeholder until the URL changes, then asks to re-enter the value', async () => {
    const { user, onValid } = renderSection({
      rows: [{ ...createCustomHeaderRow(), name: 'X-Tenant-Id' }],
      context: createContext({
        hasStoredList: true,
        storedSharedNames: new Set(['x-tenant-id']),
        initialDestination: { url: 'https://mcp.example.com/mcp', type: 'streamable-http' },
      }),
    });
    const value = within(row(1)).getByLabelText(
      'com_ui_mcp_custom_header_heading:1 com_ui_mcp_custom_header_value',
    );
    expect(value).toHaveAttribute('placeholder', 'com_ui_mcp_custom_header_value_saved');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(onValid).toHaveBeenCalledTimes(1);

    const url = screen.getByLabelText('URL');
    await user.clear(url);
    await user.type(url, 'https://other.example.com/mcp');

    expect(value).toHaveAttribute('placeholder', '');
    expect(screen.getByRole('status')).toHaveTextContent(
      'com_ui_mcp_custom_header_reentry_required:X-Tenant-Id',
    );

    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(onValid).toHaveBeenCalledTimes(1);
    expect(value).toHaveAttribute('aria-invalid', 'true');
    expect(value).toHaveAccessibleDescription(
      expect.stringContaining('com_ui_mcp_custom_header_error_reentry'),
    );
  });

  it('lists headers configured outside the form as read-only', () => {
    renderSection({ context: createContext({ legacyHeaderNames: ['X-Legacy', 'X-Other'] }) });
    expect(
      screen.getByText('com_ui_mcp_custom_headers_legacy:X-Legacy, X-Other'),
    ).toBeInTheDocument();
  });

  it('blocks invalid rows client-side and links each error to its field', async () => {
    const { user, onValid } = renderSection({
      rows: [
        { ...createCustomHeaderRow(), name: 'X-Key', value: 'one' },
        { ...createCustomHeaderRow(), name: 'x-key', value: 'two' },
        { ...createCustomHeaderRow(), name: 'Host', value: 'h' },
        { ...createCustomHeaderRow(), name: 'X-Template', value: '{{secret}}' },
        { ...createCustomHeaderRow(), name: 'Bad Name', value: 'line\nbreak' },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(onValid).not.toHaveBeenCalled();

    const nameOf = (index: number) =>
      within(row(index)).getByRole('textbox', {
        name: `com_ui_mcp_custom_header_heading:${index} com_ui_mcp_custom_header_name`,
      });
    const valueOf = (index: number) =>
      within(row(index)).getByLabelText(
        `com_ui_mcp_custom_header_heading:${index} com_ui_mcp_custom_header_value`,
      );

    expect(nameOf(1)).toHaveAttribute('aria-invalid', 'false');
    expect(nameOf(2)).toHaveAccessibleDescription(
      'com_ui_mcp_custom_header_error_duplicate_name:x-key',
    );
    expect(nameOf(3)).toHaveAccessibleDescription(
      'com_ui_mcp_custom_header_error_reserved_name:Host',
    );
    expect(valueOf(4)).toHaveAccessibleDescription(
      expect.stringContaining('com_ui_mcp_custom_header_error_placeholder'),
    );
    expect(nameOf(5)).toHaveAccessibleDescription(
      'com_ui_mcp_custom_header_error_invalid_name:Bad Name',
    );
    expect(valueOf(5)).toHaveAccessibleDescription(
      expect.stringContaining('com_ui_mcp_custom_header_error_invalid_value'),
    );
  });

  it('requires a value for new shared headers but not for user headers', async () => {
    const { user, onValid } = renderSection({
      rows: [
        { ...createCustomHeaderRow(), name: 'X-Shared' },
        { ...createCustomHeaderRow(), name: 'X-Personal', source: 'user' },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'submit' }));
    expect(onValid).not.toHaveBeenCalled();
    expect(
      within(row(1)).getByText('com_ui_mcp_custom_header_error_value_required:X-Shared'),
    ).toBeInTheDocument();
    expect(within(row(2)).queryByRole('alert')).not.toBeInTheDocument();
  });
});
