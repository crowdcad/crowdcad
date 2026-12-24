'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Autocomplete, AutocompleteItem, Input } from '@heroui/react';
import { staticSelectorButtonProps } from '@/lib/heroStatic';
import { suggestComplaintCategories } from '@/lib/complaintCategories';
import { useComplaintCategories } from '@/hooks/useComplaintCategories';

type FieldClassNames = Record<string, string>;

/**
 * A call's chief complaint. Free text, unless an admin set complaints to take a category only (Profile > Admin >
 * Chief complaint categories): then it is a list of the tracked categories, ranked as the dispatcher types by the
 * category dictionary ("sob" offers Breathing first), and only a category from the list is kept.
 *
 * `onValueChange` follows typing in free text, and gets the category's name once picked from the list.
 * `onCommit` is for fields that save on blur or Enter (call cards): it gets the value to save.
 */
export default function ChiefComplaintField({
  value,
  onValueChange,
  onCommit,
  label,
  classNames,
  variant = 'flat',
  size,
  radius,
  className,
  autoFocus,
  testId,
}: {
  value: string;
  onValueChange?: (value: string) => void;
  onCommit?: (value: string) => void;
  label: string;
  classNames?: FieldClassNames;
  variant?: 'flat' | 'bordered' | 'faded' | 'underlined';
  size?: 'sm' | 'md' | 'lg';
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full';
  className?: string;
  autoFocus?: boolean;
  testId?: string;
}) {
  const config = useComplaintCategories();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const options = useMemo(() => (config.restrict ? suggestComplaintCategories(text === value ? '' : text, config) : []), [config, text, value]);

  if (!config.restrict) {
    return (
      <Input
        autoFocus={autoFocus}
        label={label}
        labelPlacement="inside"
        variant={variant}
        size={size}
        radius={radius}
        classNames={classNames}
        className={className}
        value={text}
        onValueChange={(v) => {
          setText(v);
          onValueChange?.(v);
        }}
        onBlur={() => {
          if (onCommit && text !== value) onCommit(text);
        }}
        onKeyDown={(e) => {
          if (onCommit && e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        aria-label={label}
        data-testid={testId}
      />
    );
  }

  const pick = (label: string) => {
    setText(label);
    onValueChange?.(label);
    if (onCommit && label !== value) onCommit(label);
  };
  return (
    <Autocomplete
      clearButtonProps={{ 'aria-label': 'Clear' }}
      autoFocus={autoFocus}
      label={label}
      labelPlacement="inside"
      variant={variant}
      size={size}
      radius={radius}
      className={className}
      inputProps={{ classNames }}
      selectorButtonProps={staticSelectorButtonProps}
      inputValue={text}
      onInputChange={setText}
      // The list is already ranked for what's typed.
      defaultFilter={() => true}
      selectedKey={null}
      onSelectionChange={(key) => {
        const option = options.find((o) => o.id === key);
        if (option) pick(option.label);
      }}
      // Only a category is kept: leaving the field puts back the last one picked.
      onBlur={() => setText(value)}
      allowsCustomValue={false}
      listboxProps={{ emptyContent: 'No category matches' }}
      aria-label={label}
      data-testid={testId}
    >
      {options.map((o) => (
        <AutocompleteItem key={o.id} textValue={o.label}>
          {o.label}
        </AutocompleteItem>
      ))}
    </Autocomplete>
  );
}
