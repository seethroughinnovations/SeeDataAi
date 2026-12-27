"use client";
import type { ReactNode } from "react";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

type SelectBoxProps = {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; icon?: ReactNode; hint?: string }[];
  placeholder?: string;
  label: string;
  required?: boolean;
  disabled?: boolean;
};

/** Coss UI–style select built on Base UI. Use for every dropdown in the app. */
export function SelectBox({ value, onChange, options, placeholder = "Select an option", label, required, disabled }: SelectBoxProps) {
  const selected = options.find(option => option.value === value);
  const valid = !!selected;
  const showPlaceholder = !options.some(option => option.value === "") && (!valid || !value || required !== undefined);
  const items: { value: string | null; label: string; icon?: ReactNode; hint?: string }[] = showPlaceholder
    ? [{ value: null as string | null, label: placeholder }, ...options]
    : options;
  return <Select.Root
    value={valid ? value : null}
    onValueChange={next => onChange(next ?? "")}
    items={items}
    disabled={disabled}
    required={required}
    modal={false}
  >
    <div className="select-field">
      <Select.Trigger className="select-box-trigger" aria-label={label}>
        {selected?.icon}
        <Select.Value className="select-box-value" placeholder={placeholder} />
        <Select.Icon className="select-box-icon"><ChevronDown aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          className="select-box-positioner"
          side="bottom"
          align="start"
          sideOffset={4}
          alignItemWithTrigger={false}
          positionMethod="fixed"
          collisionPadding={8}
        >
          <Select.Popup className="select-box-popup">
            <Select.List>
              {items.map(item => item.value === null ? null : (
                <Select.Item key={item.value} value={item.value} className="select-box-item" label={item.label}>
                  <span className="select-box-indicator" aria-hidden="true">
                    <Select.ItemIndicator><Check /></Select.ItemIndicator>
                  </span>
                  {item.icon}
                  <Select.ItemText className="select-box-item-text">{item.label}</Select.ItemText>
                  {item.hint && <small className="select-hint">{item.hint}</small>}
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </div>
  </Select.Root>;
}

export function Dropdown(props: SelectBoxProps) {
  return <SelectBox {...props} />;
}
