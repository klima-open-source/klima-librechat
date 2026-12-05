import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { MCP_CUSTOM_HEADERS_DEFAULT_MAX_COUNT } from 'librechat-data-provider';
import { Controller, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Input, Label, Radio, Button, Checkbox, TrashIcon, SecretInput } from '@librechat/client';
import type { CustomHeaderContext, CustomHeaderFormValue } from '../utils/headers';
import type { MCPServerFormData } from '../hooks/useMCPServerForm';
import {
  createCustomHeaderRow,
  hasStoredSharedValue,
  hasDestinationChanged,
  getFormAuthHeaderNames,
  validateCustomHeaderName,
  validateCustomHeaderText,
  validateCustomHeaderValue,
  getCustomHeaderErrorMessage,
} from '../utils/headers';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

interface HeadersSectionProps {
  context: CustomHeaderContext;
}

type FocusTarget = number | 'add' | null;

function describedBy(...ids: Array<string | false | undefined>): string | undefined {
  const value = ids.filter(Boolean).join(' ');
  return value || undefined;
}

export default function HeadersSection({ context }: HeadersSectionProps) {
  const localize = useLocalize();
  const {
    control,
    setFocus,
    formState: { errors },
  } = useFormContext<MCPServerFormData>();
  const { fields, append, remove } = useFieldArray({ control, name: 'customHeaders' });

  const addButtonRef = useRef<HTMLButtonElement | null>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget>(null);

  const rows = useWatch({ control, name: 'customHeaders' });
  const url = useWatch({ control, name: 'url' });
  const type = useWatch({ control, name: 'type' });

  const destinationChanged = hasDestinationChanged(context, { url: url ?? '', type: type ?? '' });
  const reentryNames = useMemo(
    () =>
      destinationChanged
        ? (rows ?? [])
            .filter((row) => !row.value && hasStoredSharedValue(row, context))
            .map((row) => row.name.trim())
        : [],
    [destinationChanged, rows, context],
  );

  /** Focus lands after the field array re-renders: the new row's name, the row that took a
   *  removed row's place, or the add button once the list is empty. */
  useEffect(() => {
    if (focusTarget === null) {
      return;
    }
    if (focusTarget === 'add') {
      addButtonRef.current?.focus();
    } else {
      setFocus(`customHeaders.${focusTarget}.name`);
    }
    setFocusTarget(null);
  }, [focusTarget, fields.length, setFocus]);

  const maxCount = MCP_CUSTOM_HEADERS_DEFAULT_MAX_COUNT;
  const hasReachedMax = fields.length >= maxCount;

  const handleAdd = () => {
    if (hasReachedMax) {
      return;
    }
    append(createCustomHeaderRow(), { focusName: `customHeaders.${fields.length}.name` });
  };

  const handleRemove = (index: number) => {
    const remaining = fields.length - 1;
    remove(index);
    setFocusTarget(remaining === 0 ? 'add' : Math.min(index, remaining - 1));
  };

  const listError = errors.root?.customHeaders?.message;

  return (
    <section aria-labelledby="custom-headers-heading" className="space-y-3">
      <div className="space-y-1">
        <h3 id="custom-headers-heading" className="text-sm font-medium text-text-primary">
          {localize('com_ui_mcp_custom_headers')}
        </h3>
        <p id="custom-headers-description" className="text-xs text-text-secondary">
          {localize('com_ui_mcp_custom_headers_description')}
        </p>
      </div>

      {context.legacyHeaderNames.length > 0 && (
        <p className="rounded-lg border border-border-light bg-surface-secondary p-3 text-xs text-text-secondary">
          {localize('com_ui_mcp_custom_headers_legacy', {
            0: context.legacyHeaderNames.join(', '),
          })}
        </p>
      )}

      {reentryNames.length > 0 && (
        <p
          role="status"
          className="rounded-lg border border-border-medium bg-surface-secondary p-3 text-xs text-text-primary"
        >
          {localize('com_ui_mcp_custom_header_reentry_required', {
            0: reentryNames.join(', '),
          })}
        </p>
      )}

      {fields.length === 0 ? (
        <p className="text-xs text-text-secondary">{localize('com_ui_mcp_custom_headers_empty')}</p>
      ) : (
        <ul className="space-y-3">
          {fields.map((field, index) => (
            <li key={field.id}>
              <HeaderRow
                index={index}
                baseId={`mcp-header-${field.id}`}
                row={rows?.[index]}
                context={context}
                destinationChanged={destinationChanged}
                onRemove={() => handleRemove(index)}
              />
            </li>
          ))}
        </ul>
      )}

      {listError && (
        <p id="custom-headers-error" role="alert" className="text-xs text-text-destructive">
          {listError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          ref={addButtonRef}
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          disabled={hasReachedMax}
          aria-describedby={describedBy(
            'custom-headers-description',
            hasReachedMax && 'custom-headers-max',
          )}
        >
          <Plus className="size-4" aria-hidden="true" />
          {localize('com_ui_mcp_custom_header_add')}
        </Button>
        {hasReachedMax && (
          <span id="custom-headers-max" className="text-xs text-text-secondary">
            {localize('com_ui_mcp_custom_headers_max', { 0: String(maxCount) })}
          </span>
        )}
      </div>
    </section>
  );
}

interface HeaderRowProps {
  index: number;
  baseId: string;
  row?: CustomHeaderFormValue;
  context: CustomHeaderContext;
  destinationChanged: boolean;
  onRemove: () => void;
}

function HeaderRow({ index, baseId, row, context, destinationChanged, onRemove }: HeaderRowProps) {
  const localize = useLocalize();
  const {
    control,
    register,
    clearErrors,
    formState: { errors },
  } = useFormContext<MCPServerFormData>();

  const position = String(index + 1);
  const ids = {
    heading: `${baseId}-heading`,
    name: `${baseId}-name`,
    source: `${baseId}-source`,
    value: `${baseId}-value`,
    title: `${baseId}-title`,
    description: `${baseId}-description`,
    sensitive: `${baseId}-sensitive`,
  };
  const labelId = (field: keyof typeof ids) => `${ids[field]}-label`;
  const errorId = (field: keyof typeof ids) => `${ids[field]}-error`;
  const labelledBy = (field: keyof typeof ids) => `${ids.heading} ${labelId(field)}`;

  const rowErrors = errors.customHeaders?.[index];
  const source = row?.source ?? 'admin';
  const name = row?.name.trim() ?? '';
  const showSavedPlaceholder = !!row && hasStoredSharedValue(row, context) && !destinationChanged;

  const sourceOptions = useMemo(
    () => [
      { value: 'admin', label: localize('com_ui_mcp_custom_header_source_admin') },
      { value: 'user', label: localize('com_ui_mcp_custom_header_source_user') },
    ],
    [localize],
  );

  const errorMessage = (field: 'name' | 'value' | 'title' | 'description') => {
    const message = rowErrors?.[field]?.message;
    if (!message) {
      return null;
    }
    return (
      <p id={errorId(field)} role="alert" className="text-xs text-text-destructive">
        {message}
      </p>
    );
  };

  const toMessage = (code: string | null, headerName?: string) =>
    code ? getCustomHeaderErrorMessage(code, localize, headerName) : true;

  return (
    <div
      role="group"
      aria-labelledby={ids.heading}
      className="space-y-3 rounded-lg border border-border-light p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span id={ids.heading} className="text-sm font-medium text-text-primary">
          {localize('com_ui_mcp_custom_header_heading', { 0: position })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onRemove}
          aria-label={localize('com_ui_mcp_custom_header_remove', { 0: name || position })}
        >
          <TrashIcon aria-hidden="true" />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label id={labelId('name')} htmlFor={ids.name} className="text-sm font-medium">
            {localize('com_ui_mcp_custom_header_name')}
          </Label>
          <Input
            id={ids.name}
            autoComplete="off"
            spellCheck={false}
            placeholder="X-Tenant-Id"
            aria-labelledby={labelledBy('name')}
            aria-invalid={rowErrors?.name ? 'true' : 'false'}
            aria-describedby={describedBy(rowErrors?.name && errorId('name'))}
            className={cn(rowErrors?.name && 'border-border-destructive')}
            {...register(`customHeaders.${index}.name`, {
              validate: (_value, values) =>
                toMessage(
                  validateCustomHeaderName(
                    values.customHeaders,
                    index,
                    getFormAuthHeaderNames(values.auth),
                  ),
                  values.customHeaders[index]?.name.trim(),
                ),
            })}
          />
          {errorMessage('name')}
        </div>

        <div className="space-y-1.5">
          <Label id={labelId('source')} className="text-sm font-medium">
            {localize('com_ui_mcp_custom_header_source')}
          </Label>
          <Controller
            control={control}
            name={`customHeaders.${index}.source`}
            render={({ field }) => (
              <Radio
                options={sourceOptions}
                value={field.value}
                onChange={(next) => {
                  field.onChange(next);
                  clearErrors(`customHeaders.${index}.value`);
                }}
                fullWidth
                wrap
                aria-labelledby={labelledBy('source')}
              />
            )}
          />
        </div>
      </div>

      {source === 'admin' ? (
        <div className="space-y-1.5">
          <Label id={labelId('value')} htmlFor={ids.value} className="text-sm font-medium">
            {localize('com_ui_mcp_custom_header_value')}
          </Label>
          <SecretInput
            id={ids.value}
            autoComplete="new-password"
            data-lpignore="true"
            data-1p-ignore="true"
            controlsOnHover
            placeholder={
              showSavedPlaceholder ? localize('com_ui_mcp_custom_header_value_saved') : ''
            }
            aria-labelledby={labelledBy('value')}
            aria-invalid={rowErrors?.value ? 'true' : 'false'}
            aria-describedby={describedBy(
              `${ids.value}-hint`,
              rowErrors?.value && errorId('value'),
            )}
            className={cn(rowErrors?.value && 'border-border-destructive')}
            {...register(`customHeaders.${index}.value`, {
              validate: (_value, values) =>
                toMessage(
                  validateCustomHeaderValue(
                    values.customHeaders[index],
                    context,
                    hasDestinationChanged(context, { url: values.url, type: values.type }),
                  ),
                  values.customHeaders[index]?.name.trim(),
                ),
            })}
          />
          <p id={`${ids.value}-hint`} className="text-xs text-text-secondary">
            {localize('com_ui_mcp_custom_header_admin_hint')}
          </p>
          {errorMessage('value')}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-text-secondary">
            {localize('com_ui_mcp_custom_header_user_hint')}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label id={labelId('title')} htmlFor={ids.title} className="text-sm font-medium">
                {localize('com_ui_mcp_custom_header_title')}
              </Label>
              <Input
                id={ids.title}
                autoComplete="off"
                placeholder={name}
                aria-labelledby={labelledBy('title')}
                aria-invalid={rowErrors?.title ? 'true' : 'false'}
                aria-describedby={describedBy(rowErrors?.title && errorId('title'))}
                className={cn(rowErrors?.title && 'border-border-destructive')}
                {...register(`customHeaders.${index}.title`, {
                  validate: (value) => toMessage(validateCustomHeaderText('title', value)),
                })}
              />
              {errorMessage('title')}
            </div>
            <div className="space-y-1.5">
              <Label
                id={labelId('description')}
                htmlFor={ids.description}
                className="text-sm font-medium"
              >
                {localize('com_ui_mcp_custom_header_description')}
              </Label>
              <Input
                id={ids.description}
                autoComplete="off"
                aria-labelledby={labelledBy('description')}
                aria-invalid={rowErrors?.description ? 'true' : 'false'}
                aria-describedby={describedBy(rowErrors?.description && errorId('description'))}
                className={cn(rowErrors?.description && 'border-border-destructive')}
                {...register(`customHeaders.${index}.description`, {
                  validate: (value) => toMessage(validateCustomHeaderText('description', value)),
                })}
              />
              {errorMessage('description')}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Controller
              control={control}
              name={`customHeaders.${index}.sensitive`}
              render={({ field }) => (
                <Checkbox
                  id={ids.sensitive}
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  aria-labelledby={labelledBy('sensitive')}
                />
              )}
            />
            <label
              id={labelId('sensitive')}
              htmlFor={ids.sensitive}
              className="cursor-pointer text-sm text-text-primary"
            >
              {localize('com_ui_mcp_custom_header_sensitive')}
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
