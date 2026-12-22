import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(__dirname, '../src/services/googleCalendar.ts');

async function loadGoogleCalendarModule() {
  const bundled = await build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
  });
  const code = bundled.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  return import(dataUrl);
}

const gcal = await loadGoogleCalendarModule();

const SAMPLE_CALENDARS = [
  {
    id: 'alice@gmail.com',
    summary: 'Alice Personal',
    primary: true,
    selected: true,
    accessRole: 'owner',
    backgroundColor: '#ff3b1d',
  },
  {
    id: 'work@group.calendar.google.com',
    summary: 'Work Team',
    selected: true,
    accessRole: 'writer',
    backgroundColor: '#2563eb',
  },
  {
    id: 'holidays@group.v.calendar.google.com',
    summary: 'Holidays',
    selected: true,
    accessRole: 'reader',
    backgroundColor: '#10b981',
  },
];

test('toDeterministicGoogleEventId produces valid RFC-2938 base32hex IDs ([a-v0-9])', () => {
  const id1 = gcal.toDeterministicGoogleEventId('8176d063-5807-476b-8db5-765316894f1e');
  const id2 = gcal.toDeterministicGoogleEventId('8176d063-5807-476b-8db5-765316894f1e');
  const id3 = gcal.toDeterministicGoogleEventId('db_1734820000_xyz987');

  assert.equal(id1, id2, 'Same block ID must produce identical Google event ID');
  assert.notEqual(id1, id3, 'Different block IDs must produce distinct Google event IDs');
  assert.match(id1, /^[a-v0-9]{5,1024}$/);
  assert.match(id3, /^[a-v0-9]{5,1024}$/);
});

test('fetchDayEventsFromCalendars pulls multiple calendars in parallel with ZERO write requests', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const method = init?.method || 'GET';
    calls.push({ url: String(url), method });

    if (String(url).includes(encodeURIComponent('alice@gmail.com'))) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'ev_personal_1',
              status: 'confirmed',
              summary: 'Write book chapter',
              start: { dateTime: '2026-12-22T09:00:00-05:00' },
              end: { dateTime: '2026-12-22T10:30:00-05:00' },
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (String(url).includes(encodeURIComponent('work@group.calendar.google.com'))) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'ev_work_1',
              status: 'confirmed',
              summary: 'Product standup',
              start: { dateTime: '2026-12-22T11:00:00-05:00' },
              end: { dateTime: '2026-12-22T11:30:00-05:00' },
            },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response(
      JSON.stringify({
        items: [
          {
            id: 'ev_readonly_1',
            status: 'confirmed',
            summary: 'Company All-Hands',
            start: { dateTime: '2026-12-22T14:00:00-05:00' },
            end: { dateTime: '2026-12-22T15:00:00-05:00' },
          },
        ],
      }),
      { status: 200 }
    );
  };

  const overlays = {
    'holidays@group.v.calendar.google.com:ev_readonly_1': {
      key: 'holidays@group.v.calendar.google.com:ev_readonly_1',
      outcome: 'matched',
      actualDone: 'Attended Q&A',
    },
  };

  const blocks = await gcal.fetchDayEventsFromCalendars({
    accessToken: 'tok_test',
    calendars: SAMPLE_CALENDARS,
    enabledCalendarIds: [
      'primary',
      'work@group.calendar.google.com',
      'holidays@group.v.calendar.google.com',
    ],
    dateKey: '2026-12-22',
    overlays,
  });

  assert.equal(blocks.length, 3, 'Should pull events from all 3 calendars');
  assert.equal(
    calls.every((c) => c.method === 'GET'),
    true,
    'Fetch must NEVER send POST, PATCH, or DELETE calls'
  );

  const readOnlyBlock = blocks.find((b) => b.googleEventId === 'ev_readonly_1');
  assert.ok(readOnlyBlock);
  assert.equal(readOnlyBlock.googleReadOnly, true);
  assert.equal(readOnlyBlock.outcome, 'matched', 'Local check-in overlay applies to read-only events');
});

test('createGoogleCalendarEvent recovers cleanly from 409 Conflict without duplicating', async () => {
  const calls = [];
  const block = {
    id: 'block-uuid-1234',
    date: '2026-12-22',
    startTime: '13:00',
    endTime: '14:00',
    durationMinutes: 60,
    plannedJob: 'Deep focus coding',
    plannedDepth: 'deep',
    outcome: 'unlogged',
  };
  const expectedEventId = gcal.toDeterministicGoogleEventId(block.id);

  globalThis.fetch = async (url, init) => {
    const method = init?.method || 'GET';
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(init.body) : null });

    if (method === 'POST') {
      return new Response(
        JSON.stringify({ error: { message: 'The requested identifier already exists.' } }),
        { status: 409 }
      );
    }

    if (method === 'PATCH') {
      return new Response(
        JSON.stringify({
          id: expectedEventId,
          htmlLink: 'https://calendar.google.com/event?eid=abc',
          updated: '2026-12-22T18:00:00Z',
        }),
        { status: 200 }
      );
    }

    throw new Error(`Unexpected method ${method}`);
  };

  const saved = await gcal.createGoogleCalendarEvent({
    accessToken: 'tok_test',
    calendar: SAMPLE_CALENDARS[0],
    block,
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].body.id, expectedEventId);
  assert.equal(calls[1].method, 'PATCH');
  assert.ok(calls[1].url.endsWith(`/${encodeURIComponent(expectedEventId)}`));
  assert.equal(saved.googleEventId, expectedEventId);
});

test('updateGoogleCalendarEvent uses atomic events.move when switching calendars and skips read-only events', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const method = init?.method || 'GET';
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(init.body) : null });
    return new Response(
      JSON.stringify({
        id: 'ev_100',
        htmlLink: 'https://calendar.google.com/event?eid=100',
        updated: '2026-12-22T19:00:00Z',
      }),
      { status: 200 }
    );
  };

  // 1) Read-only block must trigger 0 network writes
  await gcal.updateGoogleCalendarEvent({
    accessToken: 'tok_test',
    sourceCalendarId: SAMPLE_CALENDARS[2].id,
    block: {
      id: 'ro_1',
      date: '2026-12-22',
      startTime: '09:00',
      endTime: '10:00',
      durationMinutes: 60,
      plannedJob: 'Holiday Event',
      plannedDepth: 'break',
      outcome: 'matched',
      googleEventId: 'ev_ro',
      googleCalendarId: SAMPLE_CALENDARS[2].id,
      googleReadOnly: true,
    },
  });
  assert.equal(calls.length, 0, 'Read-only events must never send PATCH/POST');

  // 2) Moving writable event from Personal -> Work uses POST /move + PATCH (never duplicate POST /events)
  const moved = await gcal.updateGoogleCalendarEvent({
    accessToken: 'tok_test',
    sourceCalendarId: SAMPLE_CALENDARS[0].id,
    targetCalendar: SAMPLE_CALENDARS[1],
    block: {
      id: 'local_1',
      date: '2026-12-22',
      startTime: '15:00',
      endTime: '16:00',
      durationMinutes: 60,
      plannedJob: 'Architecture review',
      plannedDepth: 'deep',
      outcome: 'matched',
      actualDone: 'Completed review',
      googleEventId: 'ev_100',
      googleCalendarId: SAMPLE_CALENDARS[0].id,
      googleReadOnly: false,
      syncSource: 'gcal',
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'POST');
  assert.ok(calls[0].url.includes('/move?destination='), 'Must use Google events.move API');
  assert.equal(calls[1].method, 'PATCH');
  assert.equal(
    calls[1].body.description,
    undefined,
    'External meetings must preserve original Google description'
  );
  assert.equal(moved.googleCalendarId, SAMPLE_CALENDARS[1].id);
});

test('scanDeepBlockDuplicates flags only DeepBlock-created copies and never native events', async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes(encodeURIComponent('alice@gmail.com'))) {
      return new Response(
        JSON.stringify({
          items: [
            {
              // Native meeting (NO deepblockId) — must NEVER be flagged!
              id: 'native_meeting_1',
              status: 'confirmed',
              summary: '1:1 with Sam',
              start: { dateTime: '2026-12-22T10:00:00-05:00' },
              end: { dateTime: '2026-12-22T10:30:00-05:00' },
            },
            {
              // Native meeting #2 with same title/time (NO deepblockId) — must STILL never be flagged!
              id: 'native_meeting_2',
              status: 'confirmed',
              summary: '1:1 with Sam',
              start: { dateTime: '2026-12-22T10:00:00-05:00' },
              end: { dateTime: '2026-12-22T10:30:00-05:00' },
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (String(url).includes(encodeURIComponent('work@group.calendar.google.com'))) {
      return new Response(
        JSON.stringify({
          items: [
            {
              // Accidental DeepBlock copy of '1:1 with Sam' in Work calendar -> MUST be flagged!
              id: 'dup_copy_in_work',
              status: 'confirmed',
              summary: '1:1 with Sam',
              start: { dateTime: '2026-12-22T10:00:00-05:00' },
              end: { dateTime: '2026-12-22T10:30:00-05:00' },
              extendedProperties: {
                private: { deepblockId: 'some_old_id' },
              },
            },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ items: [] }), { status: 200 });
  };

  const candidates = await gcal.scanDeepBlockDuplicates({
    accessToken: 'tok_test',
    calendars: SAMPLE_CALENDARS,
    centerDateKey: '2026-12-22',
    preferredCalendarId: 'alice@gmail.com',
  });

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].eventId, 'dup_copy_in_work');
  assert.equal(candidates[0].calendarId, 'work@group.calendar.google.com');
});
