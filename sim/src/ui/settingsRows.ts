/**
 * The rows of the settings screen, as plain data: what each one is called, what can be
 * chosen and how the choice is read and made. The screen (`settingsMenu.ts`) only shows
 * them; `main.ts` says what they do.
 */

interface RowBase {
  /** A short name in small letters, for `data-setting` and tests. */
  id: string;
  /** The heading the row stands under. */
  group: string;
  label: string;
  /** A line of small print under the label; empty for none. */
  note?: () => string;
}

/** One of a few things: stick mode 1, 2 or 3; on or off. */
export interface ChoiceRow extends RowBase {
  kind: 'choice';
  options: readonly { value: string; label: string }[];
  get: () => string;
  set: (value: string) => void;
}

/** A number on a slider. */
export interface RangeRow extends RowBase {
  kind: 'range';
  min: number;
  max: number;
  step: number;
  get: () => number;
  set: (value: number) => void;
  /** The number as the pilot reads it, for example "70 %". */
  format: (value: number) => string;
}

/** Something to do: open another screen, start the tutorial. */
export interface ActionRow extends RowBase {
  kind: 'action';
  /** The words on the button, which may change. */
  button: () => string;
  run: () => void;
  /** False while there is nothing to do; always true when left out. */
  enabled?: () => boolean;
  /** The settings screen closes before the action runs. */
  closes?: boolean;
}

export type SettingsRow = ChoiceRow | RangeRow | ActionRow;

/** The two choices of a switch. */
export const ON_OFF = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
] as const;

/**
 * The choice one to the left or right of the current one; at either end it stays.
 * @returns its value
 */
export function neighbourChoice(row: ChoiceRow, direction: 1 | -1): string {
  const current = row.get();
  const at = row.options.findIndex((option) => option.value === current);
  const next = Math.min(Math.max((at < 0 ? 0 : at) + direction, 0), row.options.length - 1);
  return row.options[next]?.value ?? current;
}

/** A number of a slider one step down or up, on the slider's own steps and within its ends. */
export function steppedValue(row: RangeRow, direction: 1 | -1): number {
  return snappedValue(row, row.get() + direction * row.step);
}

/** Any number as the nearest one the slider can stand on. */
export function snappedValue(row: RangeRow, value: number): number {
  const steps = Math.round((Math.min(Math.max(value, row.min), row.max) - row.min) / row.step);
  // Whole steps from the lower end, without the dust of adding 0.05 twenty times.
  return Math.min(Number((row.min + steps * row.step).toFixed(6)), row.max);
}

/** The row to highlight after moving one up or down; the list does not go round. */
export function neighbourRow(count: number, from: number, direction: 1 | -1): number {
  return Math.min(Math.max(from + direction, 0), Math.max(count - 1, 0));
}

/** A share from 0 to 1 as a percentage, for example "70 %". */
export const formatShare = (value: number): string => `${Math.round(value * 100)} %`;
