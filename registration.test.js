const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function endpoint() {
  const rows = [];
  let locked = false;
  let flushed = false;
  const errors = [];
  const sheet = {
    getLastRow: () => rows.length,
    appendRow: (row) => {
      if (rows.length) assert.equal(locked, true);
      rows.push(row);
    },
    getDataRange: () => ({ getValues: () => rows }),
    deleteColumn: (column) => rows.forEach((row) => row.splice(column - 1, 1)),
    getRange: (startRow, column, rowCount = 1) => ({
      getValues: () => rows.slice(startRow - 1, startRow - 1 + rowCount).map((row) => [row[column - 1]]),
      setValue: (value) => { rows[startRow - 1][column - 1] = value; },
      setNumberFormat: () => {},
      setValues: (values) => values.forEach((row, index) => {
        rows[startRow - 1 + index][column - 1] = row[0];
      }),
    }),
  };
  const context = vm.createContext({
    console: { error: (...args) => errors.push(args) },
    Utilities: {
      formatDate: (date, timeZone, pattern) => {
        assert.equal(timeZone, 'America/New_York');
        assert.equal(pattern, 'M/d/yyyy h:mm a');
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
          hour: 'numeric', minute: '2-digit', hour12: true,
        }).formatToParts(date);
        const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
        return `${values.month}/${values.day}/${values.year} ${values.hour}:${values.minute} ${values.dayPeriod}`;
      },
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }),
      flush: () => { flushed = true; },
    },
    LockService: { getScriptLock: () => ({
      waitLock: () => { locked = true; },
      tryLock: () => { locked = true; return true; },
      releaseLock: () => { locked = false; },
    }) },
  });
  vm.runInContext(fs.readFileSync('google-apps-script.js', 'utf8'), context);
  return {
    rows, context, errors,
    isFlushed: () => flushed,
    isLocked: () => locked,
    post: (email, extra = {}) => context.doPost({ postData: { contents: JSON.stringify({
      name: 'Volunteer', email, role: 'Entree', session: 'Cooking Session — Jan 3', ...extra,
    }) } }),
  };
}

test('only confirmed sheet rows count, with a hard maximum of five', () => {
  const api = endpoint();
  assert.equal(api.context.doGet().sessions[0].filled, 0);
  for (let index = 1; index <= 5; index++) {
    const result = api.post(`volunteer${index}@example.com`);
    assert.equal(result.ok, true);
    assert.equal(result.sessions[0].filled, index);
    assert.equal(api.isFlushed(), true);
    assert.equal(api.isLocked(), false);
  }
  assert.equal(api.post('sixth@example.com').code, 'FULL');
  assert.equal(api.rows.length, 6);
  api.rows.pop();
  assert.equal(api.context.doGet().sessions[0].filled, 4);
});

test('rejects duplicate emails and invalid registrations without adding rows', () => {
  const api = endpoint();
  assert.equal(api.post('test@example.com').ok, true);
  assert.equal(api.post(' TEST@example.com ').code, 'DUPLICATE');
  assert.equal(api.post('bad-email').code, 'INVALID');
  assert.equal(api.post('other@example.com', { session: 'Unknown' }).code, 'INVALID');
  assert.equal(api.rows.length, 2);
});

test('does not confirm a failed sheet write', () => {
  const api = endpoint();
  api.context.SpreadsheetApp.flush = () => { throw new Error('Write failed'); };
  assert.equal(api.post('test@example.com').ok, false);
  assert.equal(api.errors.length, 1);
  assert.equal(api.isLocked(), false);
});

test('rejects a registration when the capacity lock cannot be acquired', () => {
  const api = endpoint();
  api.context.LockService.getScriptLock = () => ({
    tryLock: () => false,
    releaseLock: () => assert.fail('An unacquired lock must not be released'),
  });
  assert.equal(api.post('test@example.com').ok, false);
  assert.equal(api.rows.length, 0);
});

test('does not expose volunteer details in availability responses', () => {
  const api = endpoint();
  api.post('private@example.com');
  assert.equal(JSON.stringify(api.context.doGet()).includes('private@example.com'), false);
});

test('new registrations omit source and use a readable Eastern timestamp', () => {
  const api = endpoint();
  assert.equal(api.post('test@example.com').ok, true);
  assert.equal(api.rows[0].length, 5);
  assert.equal(api.rows[1].length, 5);
  assert.match(api.rows[1][4], /^\d{1,2}\/\d{1,2}\/\d{4} \d{1,2}:\d{2} (am|pm)$/);
});

test('cleanup preserves registrations, converts Eastern times, and is repeatable', () => {
  const api = endpoint();
  api.rows.push(['name', 'email', 'role', 'session', 'source', 'submittedAt']);
  api.rows.push(['Winter', 'winter@example.com', 'Entree', 'Cooking Session — Jan 3', 'website', '2026-01-19T20:00:00.000Z']);
  api.rows.push(['Summer', 'summer@example.com', 'Dessert', 'Cooking Session — Jan 3', 'website', '2026-03-19T19:00:00.000Z']);
  api.context.cleanUpRegistrationSheet();
  assert.equal(api.rows[0][4], 'Submitted At (Eastern Time)');
  assert.equal(api.rows[1][4], '1/19/2026 3:00 pm');
  assert.equal(api.rows[2][4], '3/19/2026 3:00 pm');
  assert.equal(api.rows[1][1], 'winter@example.com');
  assert.equal(api.context.doGet().sessions[0].filled, 2);
  const before = JSON.stringify(api.rows);
  api.context.cleanUpRegistrationSheet();
  assert.equal(JSON.stringify(api.rows), before);
  assert.equal(api.isLocked(), false);
});

test('legacy source column blocks misaligned writes until cleanup is run', () => {
  const api = endpoint();
  api.rows.push(['name', 'email', 'role', 'session', 'source', 'submittedAt']);
  const result = api.post('test@example.com');
  assert.equal(result.ok, false);
  assert.equal(result.code, 'SETUP_REQUIRED');
  assert.equal(api.rows.length, 1);
  assert.equal(api.isLocked(), false);
  api.context.cleanUpRegistrationSheet();
  assert.equal(api.post('test@example.com').ok, true);
  assert.equal(api.rows[1].length, 5);
});

test('malformed payloads never write rows', () => {
  const api = endpoint();
  assert.equal(api.context.doPost({ postData: { contents: '{broken' } }).ok, false);
  assert.equal(api.context.doPost({ postData: { contents: 'null' } }).code, 'INVALID');
  assert.equal(api.post('test@example.com', { role: 'Unknown' }).code, 'INVALID');
  assert.equal(api.post('test@example.com', { name: ' ' }).code, 'INVALID');
  assert.equal(api.rows.length, 0);
});

test('only January is available and retired August registrations do not affect it', () => {
  const api = endpoint();
  const session = 'Cooking Session — Jan 3';
  assert.equal(api.post('shared@example.com').ok, true);
  api.rows.push(['Previous volunteer', 'shared@example.com', 'Entree', 'Cooking Session — Aug 22', '8/22/2026 1:00 pm']);
  assert.equal(api.post('other@example.com', { session: 'Cooking Session — Aug 22' }).code, 'INVALID');
  assert.equal(api.post('shared@example.com', { session }).code, 'DUPLICATE');
  for (let index = 2; index <= 5; index++) {
    assert.equal(api.post(`january${index}@example.com`, { session }).ok, true);
  }
  assert.equal(api.post('sixth@example.com', { session }).code, 'FULL');
  const sessions = api.context.doGet().sessions;
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].session, session);
  assert.equal(sessions[0].filled, 5);
});

test('website lists only the active January session in the first event card', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const sessions = Array.from(html.matchAll(/data-session="([^"]+)"/g), (match) => match[1]);
  const available = endpoint().context.doGet().sessions.map((item) => item.session);
  assert.deepEqual(sessions, Array.from(available));
  assert.doesNotMatch(html, /Aug 22/);
  assert.match(html, /data-count="600\+" data-suffix="\+"/);
  assert.match(html, /data-count="400\+" data-suffix="\+"/);
  assert.match(html, /<p class="footer__mission">\s*Empowering Teens Nourishing Communities One Meal at a Time\s*<\/p>/);
  assert.match(html, /type="submit">Submit Registration/);
  assert.doesNotMatch(html, /emailVerification|name="code"|restartEmailVerification/);
});

test('direct signup saves immediately without email or property services', () => {
  const api = endpoint();
  const result = api.post('test@example.com', { name: '=Volunteer' });
  assert.equal(result.ok, true);
  assert.equal(result.needsEmailVerification, undefined);
  assert.equal(result.requestId, undefined);
  assert.equal(result.sessions[0].filled, 1);
  assert.equal(api.rows[1][0], "'=Volunteer");
  assert.equal(api.rows[1][1], 'test@example.com');
  assert.equal(api.errors.length, 0);
});

test('retired verification actions cannot register volunteers', () => {
  const api = endpoint();
  for (const action of ['verify', 'requestVerification']) {
    assert.equal(api.post('test@example.com', { action, code: '123456' }).code, 'INVALID');
  }
  assert.equal(api.rows.length, 0);
});

function registrationClient(result) {
  const values = {
    name: 'Test Volunteer', email: 'test@example.com', role: 'Entree', session: 'Cooking Session — Jan 3',
  };
  const button = { disabled: false, textContent: 'Submit Registration' };
  const status = { textContent: '' };
  const requests = [];
  const toasts = [];
  let closed = false;
  let reset = false;
  const form = {
    reportValidity: () => true,
    querySelector: () => button,
    reset: () => { reset = true; },
  };
  const context = vm.createContext({
    registrationPending: false, availabilityRequest: 0,
    document: { getElementById: () => status },
    FormData: class { entries() { return Object.entries(values); } },
    sheetRequest: async (options) => {
      requests.push(JSON.parse(options.body));
      return result;
    },
    renderAvailability: () => {},
    refreshAvailability: () => {},
    showToast: (message) => toasts.push(message),
    closeVolunteerModal: () => { closed = true; },
  });
  const script = fs.readFileSync('script.js', 'utf8');
  vm.runInContext(script.slice(script.indexOf('async function handleVolunteerRegistration('),
    script.indexOf("document.addEventListener('keydown', (e)")), context);
  return { context, form, values, button, status, requests, toasts,
    isClosed: () => closed, isReset: () => reset };
}

test('form confirms a direct signup in one request', async () => {
  const client = registrationClient({ ok: true, sessions: [] });
  await client.context.handleVolunteerRegistration(client.form);
  assert.deepEqual(client.requests, [client.values]);
  assert.equal(client.isReset(), true);
  assert.equal(client.isClosed(), true);
  assert.equal(client.toasts.length, 1);
  assert.match(client.toasts[0], /registration is confirmed/);
  assert.equal(client.button.textContent, 'Submit Registration');
  assert.equal(client.button.disabled, false);
});

test('form preserves details and reports failed registration', async () => {
  const client = registrationClient({ ok: false, code: 'FULL', error: 'This session is full.', sessions: [] });
  await client.context.handleVolunteerRegistration(client.form);
  assert.equal(client.status.textContent, 'This session is full.');
  assert.equal(client.isReset(), false);
  assert.equal(client.isClosed(), false);
  assert.equal(client.toasts.length, 0);
  assert.equal(client.button.disabled, false);
});

test('form does not claim a saved signup when the deployed backend still requests verification', async () => {
  const client = registrationClient({ ok: true, needsEmailVerification: true, requestId: 'old-request', sessions: [] });
  await client.context.handleVolunteerRegistration(client.form);
  assert.match(client.status.textContent, /setup is out of date/);
  assert.equal(client.isReset(), false);
  assert.equal(client.isClosed(), false);
  assert.equal(client.toasts.length, 0);
});
