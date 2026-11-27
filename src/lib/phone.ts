import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export type Country = { code: CountryCode; dial: string; name: string };

/** Short list shown in the picker; any number typed with a leading + also works. */
export const COUNTRIES: Country[] = [
  { code: 'CA', dial: '+1', name: 'Canada' },
  { code: 'US', dial: '+1', name: 'United States' },
  { code: 'IN', dial: '+91', name: 'India' },
  { code: 'GB', dial: '+44', name: 'United Kingdom' },
  { code: 'AE', dial: '+971', name: 'UAE' },
  { code: 'AU', dial: '+61', name: 'Australia' },
  { code: 'PK', dial: '+92', name: 'Pakistan' },
  { code: 'BD', dial: '+880', name: 'Bangladesh' },
  { code: 'SA', dial: '+966', name: 'Saudi Arabia' },
  { code: 'SG', dial: '+65', name: 'Singapore' },
  { code: 'DE', dial: '+49', name: 'Germany' },
  { code: 'FR', dial: '+33', name: 'France' },
];

/** Turns user input ("416 555 1234", "+91 98765 43210", "(416)555-1234") into E.164, or null. */
export function toE164(input: string, country: CountryCode = 'CA'): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const cleaned = raw.startsWith('00') ? '+' + raw.slice(2) : raw;
  const parsed = parsePhoneNumberFromString(cleaned, country);
  if (!parsed || !parsed.isPossible()) return null;
  return parsed.number; // E.164
}

/** "+14165551234" → "+1 416 555 1234" */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}

/** Supabase stores auth phones without "+". */
export function fromAuthPhone(p?: string | null): string | null {
  if (!p) return null;
  return p.startsWith('+') ? p : '+' + p;
}
