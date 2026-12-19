import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Snowflake, Sun } from 'lucide-react';

const key = 'testum.theme';
const options = [
  { value: 'light', label: 'Светлая', Icon: Sun },
  { value: 'dark', label: 'Тёмная', Icon: Moon },
  { value: 'winter', label: 'Зимняя', Icon: Snowflake },
  { value: 'system', label: 'Системная', Icon: Monitor },
] as const;
type Preference = (typeof options)[number]['value'];

function parse(value?: string | null): Preference {
  return value === 'light' || value === 'dark' || value === 'winter' ? value : 'system';
}

function useTheme() {
  const root = document.documentElement;
  const [preference, setPreference] = useState(() => parse(root.dataset.themePreference));

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    function apply() {
      const dark =
        preference === 'dark' ||
        preference === 'winter' ||
        (preference === 'system' && media.matches);
      root.dataset.themePreference = preference;
      root.dataset.theme = dark ? 'dark' : 'light';
      root.style.colorScheme = root.dataset.theme;
    }
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setPreference(parse(event.newValue));
    }
    apply();
    media.addEventListener('change', apply);
    window.addEventListener('storage', sync);
    return () => {
      media.removeEventListener('change', apply);
      window.removeEventListener('storage', sync);
    };
  }, [preference, root]);

  function select(value: Preference) {
    setPreference(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Если хранилище отключено, выбор действует до перезагрузки.
    }
  }
  return { preference, select };
}

export function ThemePicker() {
  const { preference, select } = useTheme();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const active = options.find((item) => item.value === preference)!;

  useEffect(() => {
    if (!open) return;
    choices.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    function outside(e: PointerEvent) {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      className="theme-picker relative"
      ref={container}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const buttons = Array.from(choices.current!.querySelectorAll('button'));
          const i = buttons.indexOf(e.target as HTMLButtonElement);
          buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
        }
      }}
    >
      <button
        ref={trigger}
        className="icon theme-button"
        type="button"
        title={'Тема оформления · ' + active.label}
        aria-label="Тема оформления"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <active.Icon size={19} aria-hidden="true" />
      </button>
      {open && (
        <div ref={choices} role="group" aria-label="Тема оформления" className="pop">
          {options.map(({ value, label, Icon }) => (
            <button
              type="button"
              key={value}
              aria-pressed={preference === value}
              onClick={() => {
                select(value);
                close();
              }}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
              {preference === value && <Check size={17} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
