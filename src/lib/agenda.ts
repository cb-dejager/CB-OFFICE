import { isDay, type Deadline } from './office';

const dayId = (date: Date) => date.toISOString().slice(0, 10);
export function changeMonth(month: string, shift: number) {
  const d = new Date(`${month}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + shift);
  return dayId(d).slice(0, 7);
}
export function gridDays(month: string) {
  const first = new Date(`${month}-01T12:00:00Z`);
  const skip = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((skip + count) / 7) * 7 }, (_, i) =>
    dayId(new Date(first.getTime() + (i - skip) * 86400000)),
  );
}
export function downloadCalendar(tasks: Deadline[]) {
  const stamp = new Date().toISOString().replaceAll('-', '').replaceAll(':', '').split('.')[0] + 'Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'PRODID:-//CollaBrains Office//Agenda//NL',
  ];
  for (const task of tasks) {
    if (task.done || !isDay(task.actionDate)) continue;
    const title = task.title.replaceAll('\\', '\\\\').replace(/\r?\n/g, '\\n').replace(/[;,]/g, '\\$&');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${task.id}@collabrains.nl`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${task.actionDate.replaceAll('-', '')}`,
      `SUMMARY:${title}`,
    );
    const day = new Date(task.actionDate + 'T09:00:00Z');
    day.setUTCDate(day.getUTCDate() - (task.reminderDays || 0));
    const localHour = Number(
      new Intl.DateTimeFormat('nl-NL', {
        timeZone: 'Europe/Amsterdam',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(day),
    );
    day.setUTCHours(9 - (localHour - 9));
    if (day.getTime() > Date.now())
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:CollaBrains Office',
        `TRIGGER;VALUE=DATE-TIME:${day.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
        'END:VALARM',
      );
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR', '');
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'collabrains-office-agenda.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
