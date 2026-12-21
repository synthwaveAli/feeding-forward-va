// ---------------------------------------------------------------------------
// VOLUNTEER SESSIONS — this list is the single source of truth.
//
// The website builds its registration cards from this list, so:
//   * add a line  -> a new registration card appears on the website
//   * remove line -> that card disappears and registration for it is rejected
// After editing, redeploy: Deploy > Manage deployments > pencil > New version.
//
// The key is the session's identity and is saved in the sheet, so keep it
// exactly the same once people have registered. Use "Title — Date" (spaces
// around the em dash). Keep each key unique.
//
// Each value is either a capacity number, or an object with:
//   capacity  (required) whole number, 1 or more
//   date      (optional) 'YYYY-MM-DD' — shows the weekday and date on the card
//   time      (optional) defaults to SESSION_DEFAULTS.time
//   location  (optional) defaults to SESSION_DEFAULTS.location
// Entries with an invalid capacity are ignored (and logged).
// ---------------------------------------------------------------------------
const SESSION_DEFAULTS = {
  time: '1:00 PM – 4:00 PM',
  location: 'Miscellaneous Kitchen',
};

const VOLUNTEER_SESSIONS = {
  'Cooking Session — Jan 3': { capacity: 5, date: '2027-01-03', time: '12:00 PM – 3:00 PM' },
  'Cooking Session — Feb 3': { capacity: 5, date: '2027-02-03' },
};

const SESSION_NAME_SEPARATOR = ' — ';
const WEEKDAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseSessionDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return { weekday: WEEKDAY_NAMES[date.getUTCDay()], label: MONTH_NAMES[month - 1] + ' ' + day };
}

// Validated session list built from VOLUNTEER_SESSIONS, in the order written.
function volunteerSessions() {
  const sessions = [];
  Object.keys(VOLUNTEER_SESSIONS).forEach(function (name) {
    const config = VOLUNTEER_SESSIONS[name];
    const options = typeof config === 'number' ? { capacity: config } : (config || {});
    if (!name.trim() || !Number.isInteger(options.capacity) || options.capacity < 1) {
      console.error('Ignoring invalid session config', name);
      return;
    }
    const parts = name.split(SESSION_NAME_SEPARATOR);
    const parsedDate = options.date ? parseSessionDate(options.date) : null;
    if (options.date && !parsedDate) console.error('Ignoring invalid session date', name, options.date);
    sessions.push({
      session: name,
      capacity: options.capacity,
      title: parts[0].trim() || name,
      label: parsedDate ? parsedDate.label : parts.slice(1).join(SESSION_NAME_SEPARATOR).trim(),
      weekday: parsedDate ? parsedDate.weekday : '',
      time: String(options.time || SESSION_DEFAULTS.time),
      location: String(options.location || SESSION_DEFAULTS.location),
    });
  });
  return sessions;
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function registrationSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('Bind this script to the volunteer spreadsheet.');
  const sheet = spreadsheet.getSheetByName('Responses') || spreadsheet.insertSheet('Responses');
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['name', 'email', 'role', 'session', 'Submitted At (Eastern Time)']);
  }
  return sheet;
}

function sessionCounts(sheet) {
  const rows = sheet.getDataRange().getValues().slice(1);
  return volunteerSessions().map(function (config) {
    return Object.assign({}, config, {
      filled: rows.filter(function (row) { return row[3] === config.session; }).length,
    });
  });
}

function doGet() {
  try {
    return jsonResponse({ ok: true, sessions: sessionCounts(registrationSheet()) });
  } catch (error) {
    console.error('Availability failed', error);
    return jsonResponse({ ok: false, error: 'Availability is temporarily unavailable.' });
  }
}

function doPost(event) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try {
    const payload = JSON.parse(event.postData.contents);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return jsonResponse({ ok: false, code: 'INVALID', error: 'Invalid registration request.' });
    }
    if (payload.action) {
      return jsonResponse({ ok: false, code: 'INVALID', error: 'Invalid registration request.' });
    }
    const session = String(payload.session || '');
    const name = String(payload.name || '').trim();
    const email = String(payload.email || '').trim().toLowerCase();
    const role = String(payload.role || '');
    const knownSession = volunteerSessions().some(function (item) { return item.session === session; });
    if (!knownSession ||
        !name || name.length > 200 || email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        ['Entree', 'Appetizer', 'Dessert'].indexOf(role) === -1) {
      return jsonResponse({ ok: false, code: 'INVALID', error: 'Please enter a valid name, email, role, and session.' });
    }
    locked = lock.tryLock(10000);
    if (!locked) return jsonResponse({ ok: false, error: 'Registration is busy. Please try again.' });
    const sheet = registrationSheet();
    const sessions = sessionCounts(sheet);
    const availability = sessions.find(function (item) { return item.session === session; });
    const duplicate = sheet.getDataRange().getValues().slice(1).some(function (row) {
      return row[3] === session && String(row[1]).trim().toLowerCase() === email;
    });
    if (duplicate) {
      return jsonResponse({ ok: false, code: 'DUPLICATE', error: 'This email is already registered for this session.', sessions: sessions });
    }
    if (availability.filled >= availability.capacity) {
      return jsonResponse({ ok: false, code: 'FULL', error: 'This session is full.', sessions: sessions });
    }
    const headers = sheet.getDataRange().getValues()[0];
    if (String(headers[4]).trim().toLowerCase() === 'source') {
      return jsonResponse({ ok: false, code: 'SETUP_REQUIRED', error: 'Registration is temporarily unavailable while the spreadsheet is updated.' });
    }
    sheet.getRange(sheet.getLastRow() + 1, 5).setNumberFormat('@');
    sheet.appendRow([
      safeSheetValue(name), safeSheetValue(email), role, session,
      formatRegistrationTime(new Date()),
    ]);
    SpreadsheetApp.flush();
    return jsonResponse({ ok: true, sessions: sessionCounts(sheet) });
  } catch (error) {
    console.error('Registration failed', error);
    return jsonResponse({ ok: false, error: 'Registration could not be confirmed. Please try again.' });
  } finally {
    if (locked) lock.releaseLock();
  }
}

function safeSheetValue(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function formatRegistrationTime(date) {
  return Utilities.formatDate(date, 'America/New_York', 'M/d/yyyy h:mm a').toLowerCase();
}

function cleanUpRegistrationSheet() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = registrationSheet();
    const headers = sheet.getDataRange().getValues()[0];
    if (String(headers[4]).trim().toLowerCase() === 'source') {
      sheet.deleteColumn(5);
    }
    sheet.getRange(1, 5).setValue('Submitted At (Eastern Time)');
    const rowCount = sheet.getLastRow() - 1;
    if (rowCount > 0) {
      const range = sheet.getRange(2, 5, rowCount, 1);
      const values = range.getValues().map(function (row) {
        const value = row[0];
        const date = value instanceof Date ? value :
          (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? new Date(value) : null);
        return [date && !isNaN(date.getTime()) ? formatRegistrationTime(date) : value];
      });
      range.setNumberFormat('@');
      range.setValues(values);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}
