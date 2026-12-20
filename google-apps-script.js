const VOLUNTEER_SESSIONS = {
  'Cooking Session — Jan 3': 5,
};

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
  return Object.keys(VOLUNTEER_SESSIONS).map(function (session) {
    return {
      session: session,
      capacity: VOLUNTEER_SESSIONS[session],
      filled: rows.filter(function (row) { return row[3] === session; }).length,
    };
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
    if (!Object.prototype.hasOwnProperty.call(VOLUNTEER_SESSIONS, session) ||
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
