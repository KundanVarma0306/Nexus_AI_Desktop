/**
 * Generates a system context instruction string containing the current dynamic date, time, and timezone.
 * Supports timezone conversion, formatting, and safe fallback behavior.
 */
export function getCurrentDateTimePrompt(clientTime?: string, clientTimezone?: string): string {
  const now = clientTime ? new Date(clientTime) : new Date();
  const timezone = clientTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  
  let localTimeStr = '';
  let tzAbbr = timezone;

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      dateStyle: 'full',
      timeStyle: 'long',
      timeZone: timezone
    });
    localTimeStr = formatter.format(now);
    
    tzAbbr = new Intl.DateTimeFormat('en-US', {
      timeZoneName: 'short',
      timeZone: timezone
    })
      .formatToParts(now)
      .find(part => part.type === 'timeZoneName')?.value || timezone;
  } catch (e) {
    // Fallback if timezone is invalid or unsupported
    console.warn(`Timezone formatting failed for timezone "${timezone}":`, e);
    localTimeStr = now.toString();
  }

  return `[SYSTEM CONTEXT: CURRENT TIME INFO]
- Local Time: ${localTimeStr} (${tzAbbr})
- UTC Time: ${now.toUTCString()}
- Timezone: ${timezone}
- Ensure that if the user asks about the time or date, you respond using this accurate real-time information. Do NOT use outdated or cached time/date contexts.`;
}
