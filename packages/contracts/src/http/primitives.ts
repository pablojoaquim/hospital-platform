import { z } from 'zod';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const ISO_UTC_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/u;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/u;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = daysInMonth[month - 1];
  return maxDay !== undefined && day <= maxDay;
}

/** Canonical resource identifier (RFC 9562 UUID string). */
export const uuidSchema = z.string().uuid();

/** Pure calendar date in `YYYY-MM-DD` form. */
export const dateSchema = z
  .string()
  .regex(DATE_PATTERN, 'Expected a YYYY-MM-DD date.')
  .refine((value) => {
    const match = DATE_PATTERN.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return isValidCalendarDate(year, month, day);
  }, 'Invalid calendar date.');

/** ISO-8601 UTC timestamp string ending in `Z` (for example `2026-12-28T14:03:11.123Z`). */
export const isoDateTimeSchema = z
  .string()
  .regex(ISO_UTC_PATTERN, 'Expected an ISO-8601 UTC timestamp ending in Z.')
  .refine((value) => {
    const match = ISO_UTC_PATTERN.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = Number(match[6]);
    return (
      isValidCalendarDate(year, month, day) &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59 &&
      second >= 0 &&
      second <= 59
    );
  }, 'Invalid UTC timestamp.');

/** Opaque base64url pagination cursor (no padding, max 2048 chars). */
export const cursorSchema = z
  .string()
  .min(1)
  .max(2048)
  .regex(BASE64URL_PATTERN, 'Expected an opaque base64url cursor.');

/** Validated request correlation ID (matches `X-Request-Id` header rules). */
export const requestIdSchema = z
  .string()
  .regex(REQUEST_ID_PATTERN, 'Expected 1-64 characters from [A-Za-z0-9_-].');

/** General list limit: integer 1..200, defaulting to 20. */
export const paginationLimitSchema = z.coerce.number().int().min(1).max(200).default(20);
