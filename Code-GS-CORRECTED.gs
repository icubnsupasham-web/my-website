/**
 * UPSM ICU Medicine Locker - corrected Google Apps Script
 * Supports a tab named "Medicines" OR an imported default tab such as "Sheet1".
 * Header names are matched flexibly (spaces, punctuation and common variants).
 */

const PREFERRED_SHEET_NAME = "Medicines";

const HEADER_ALIASES = {
  type: ["TABLET/INJECTION", "TABLET INJECTION", "TYPE", "MEDICINE TYPE", "MEDICINE CATEGORY"],
  name: ["NAME OF MEDICINE", "MEDICINE NAME", "NAME", "MEDICINE"],
  box: ["BOX NUMBER", "BOX NO", "BOX", "BOX NO."],
  amount: ["TOTAL AMOUNT", "AMOUNT", "QUANTITY", "TOTAL QUANTITY"],
  expiry: ["EXPIRED DATE", "EXPIRY DATE", "EXPIRY", "EXPIRE DATE"]
};

function normalizeHeader_(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("No active spreadsheet. Open Apps Script from the Google Sheet.");

  // Prefer Medicines only when it actually contains records. An earlier version
  // may have created an empty Medicines tab while the imported data stayed in Sheet1.
  const sheets = ss.getSheets();
  if (!sheets.length) throw new Error("No sheet tab found in this spreadsheet.");

  const preferred = ss.getSheetByName(PREFERRED_SHEET_NAME);
  if (preferred && preferred.getLastRow() > 1) {
    try {
      getColumns_(preferred);
      return preferred;
    } catch (ignored) {
      // The preferred tab may be an empty/incorrect tab; inspect other tabs.
    }
  }

  // Choose a populated tab whose first row resembles the medicine headers.
  for (let i = 0; i < sheets.length; i++) {
    const candidate = sheets[i];
    if (candidate.getLastRow() < 2 || candidate.getLastColumn() < 1) continue;
    try {
      getColumns_(candidate);
      return candidate;
    } catch (ignored) {
      // Try the next tab.
    }
  }

  // If there are no populated tabs, use the preferred tab or the first available tab.
  return preferred || sheets[0];
}

function getColumns_(sheet) {
  if (sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) {
    throw new Error('The "' + sheet.getName() + '" tab is empty. Add column headers in row 1.');
  }

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const normalized = headers.map(normalizeHeader_);
  const columns = {};

  Object.keys(HEADER_ALIASES).forEach(function (key) {
    const aliases = HEADER_ALIASES[key].map(normalizeHeader_);
    columns[key] = normalized.findIndex(function (header) {
      return aliases.indexOf(header) !== -1;
    });
  });

  const missing = Object.keys(columns).filter(function (key) {
    return columns[key] === -1;
  });

  if (missing.length) {
    throw new Error(
      'Header not found in row 1 of "' + sheet.getName() +
      '". Required columns: TABLET/INJECTION, Name of Medicine, Box Number, Total Amount, Expired date. ' +
      'Missing fields: ' + missing.join(", ")
    );
  }
  return columns;
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action ? e.parameter.action : "list";
    if (action !== "list") {
      return json_({ success: false, message: "Unsupported action: " + action });
    }

    const sheet = getSheet_();
    const columns = getColumns_(sheet);
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) return json_([]);

    const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
    const records = [];

    values.forEach(function (row, index) {
      const name = row[columns.name];
      if (name === "" || name === null) return;

      const box = Number(row[columns.box]);
      records.push({
        id: String(index + 2),
        rowNumber: index + 2,
        type: String(row[columns.type] || "TABLET").toUpperCase(),
        name: String(name).trim(),
        box: box,
        amount: Number(row[columns.amount] || 0),
        expiry: row[columns.expiry] instanceof Date
          ? Utilities.formatDate(row[columns.expiry], Session.getScriptTimeZone(), "dd/MM/yyyy")
          : String(row[columns.expiry] || "")
      });
    });

    return json_(records);
  } catch (error) {
    return json_({ success: false, message: String(error.message || error) });
  }
}

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const action = String(data.action || "").toLowerCase();
    const sheet = getSheet_();
    const columns = getColumns_(sheet);
    const lastColumn = sheet.getLastColumn();

    if (action === "add" || action === "update") {
      const name = String(data.name || "").trim();
      const type = String(data.type || "Tablet").trim();
      const box = Number(data.box);
      const amount = Number(data.amount || 0);
      const expiry = String(data.expiry || "").trim();

      if (!name || !["Injection", "Tablet"].includes(type) ||
          !Number.isInteger(box) || box < 1 || box > 400 ||
          !Number.isFinite(amount) || amount < 0 || !expiry) {
        return json_({ success: false, message: "Invalid medicine data." });
      }

      let rowNumber;
      let row;

      if (action === "add") {
        rowNumber = sheet.getLastRow() + 1;
        row = new Array(lastColumn).fill("");
      } else {
        rowNumber = Number(data.id);
        if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > sheet.getLastRow()) {
          return json_({ success: false, message: "Invalid row ID." });
        }
        row = sheet.getRange(rowNumber, 1, 1, lastColumn).getValues()[0];
      }

      row[columns.type] = type.toUpperCase();
      row[columns.name] = name;
      row[columns.box] = box;
      row[columns.amount] = amount;
      row[columns.expiry] = expiry;

      sheet.getRange(rowNumber, 1, 1, lastColumn).setValues([row]);
      return json_({ success: true, id: String(rowNumber), rowNumber: rowNumber });
    }

    if (action === "delete") {
      const rowNumber = Number(data.id);
      if (!Number.isInteger(rowNumber) || rowNumber < 2 || rowNumber > sheet.getLastRow()) {
        return json_({ success: false, message: "Invalid row ID." });
      }
      sheet.deleteRow(rowNumber);
      return json_({ success: true });
    }

    return json_({ success: false, message: "Unsupported action." });
  } catch (error) {
    return json_({ success: false, message: String(error.message || error) });
  }
}
