/**
 * Warkah
 *
 * Full flow:
 *   1. Customer fills the form on the website
 *   2. A row is saved in this Sheet and the QUOTATION PDF is created automatically
 *      (transport = RM 50 per event day is added by default)
 *   3. The quotation is emailed straight to the customer, and the owner gets a separate summary email with the PDF attached
 *   4. Customer pays the deposit and sends the receipt to the owner
 *   5. Owner types the deposit in the Sheet, creates the INVOICE PDF, checks it, and sends it to the customer
 *
 * Paste this whole file into Extensions > Apps Script of the Google Sheet. Fill in CONFIG, then follow SETUP-GUIDE.md.
 */

/* ============================== CONFIG ============================== */
const CONFIG = {
  OWNER_EMAIL: '3bytree.coffee@gmail.com',   // receives every new quotation, and a copy of everything sent to customers
  BUSINESS_NAME: 'Warkah',
  QUOTATION_TEMPLATE_ID: '1UccAqQZUjmjOKJj4a9tDxkbDoi8JvxtgHBhpVoy9-bw',   // ID of the Google Slides quotation template (long text in its URL between /d/ and /edit)
  INVOICE_TEMPLATE_ID: '1C5VfHbXu_pSaYwkezPfEGQZrDTf0EP0q60AsnryAIfs',     // ID of the Google Slides invoice template
  OUTPUT_FOLDER_ID: '',        // optional Drive folder ID. Leave empty to auto-create "Warkah Quotations"
  LAST_USED_NUMBER: 31,        // your last quotation number (A00031). The next one will be A00032.
  INVOICE_PREFIX: 'INV-',      // invoice number = prefix + quotation number, e.g. INV-A00032
  SHEET_NAME: 'Enquiries',
  TIMEZONE: 'Asia/Kuala_Lumpur',
  RATE_LOW: 6.5,               // per cup, 299 cups and below (based on TOTAL cups in the order)
  RATE_HIGH: 6.0,              // per cup, 300 cups and above
  TIER_AT: 300,
  DEPOSIT_PERCENT: 50,         // deposit required to secure the date
  DEPOSIT_MONTHS_BEFORE: 2,    // deposit deadline: this many months before the event
  BALANCE_DAYS_BEFORE: 14,     // balance deadline: this many days before the event
  TRANSPORT_PER_DAY: 50,       // default transport charge (RM) per event day
  MAX_EVENT_DAYS: 14,
  AUTO_SEND_QUOTATION: true,   // true = email the quotation to the customer straight after they submit. false = owner reviews first
  MAX_AUTO_PER_EMAIL: 3,       // anti-abuse: at most this many automatic emails to the same address within 6 hours
  MIN_MAIL_QUOTA_LEFT: 20      // stop auto-sending when the daily Gmail sending quota left is below this
};

/* Column positions in the Enquiries sheet (1 = column A) */
const COL = {
  TIMESTAMP: 1, QUOTE_NO: 2, STATUS: 3, NAME: 4, PHONE: 5, EMAIL: 6,
  EVENT_TYPE: 7, VENUE: 8, EVENT_DATE: 9, EVENT_TIME: 10, FLAVOURS: 11,
  QTY_COFFEE: 12, QTY_MATCHA: 13, QTY_CHOC: 14, STICKER: 15, NOTES: 16,
  TRANSPORT: 17, TOTAL_CUPS: 18, UNIT_PRICE: 19, TOTAL: 20,
  QUOTE_PDF: 21, QUOTE_SENT_AT: 22, QUOTE_PDF_ID: 23,
  DEPOSIT_DUE: 24, DEPOSIT_PAID: 25, DEPOSIT_DATE: 26,
  INVOICE_NO: 27, INVOICE_PDF: 28, INVOICE_SENT_AT: 29, INVOICE_PDF_ID: 30,
  EVENT_DAYS: 31, EVENT_END_DATE: 32
};
const LAST_COL = COL.EVENT_END_DATE;

const HEADERS = [
  'Timestamp', 'Quotation No.', 'Status', 'Name', 'Phone', 'Email',
  'Event type', 'Venue', 'Event date', 'Event time', 'Latte flavours',
  'Coffee Latte cups', 'Matcha Latte cups', 'Iced Chocolate cups', 'Sticker names', 'Notes',
  'Transport fee (RM)  (auto: RM 50 x days, you may change)', 'Total cups', 'Unit price (RM)', 'Total (RM)',
  'Quotation PDF', 'Quotation sent at', 'Quotation PDF ID',
  'Deposit due (RM)', 'Deposit paid (RM)  << you fill', 'Deposit paid on  << you fill (e.g. 2026-12-20)',
  'Invoice No.', 'Invoice PDF', 'Invoice sent at', 'Invoice PDF ID',
  'Event days (auto)', 'Event end date'
];

const STATUS = {
  NEW: 'New',
  QUOTE_READY: 'Quotation ready',
  QUOTE_SENT: 'Quotation sent',
  DEPOSIT_PAID: 'Deposit paid',
  INVOICE_READY: 'Invoice ready',
  INVOICE_SENT: 'Invoice sent'
};

const REMOVE_MARK = '§REMOVE§';

/* ============================== MENU ============================== */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Warkah')
    .addItem('Quotation: re-create PDF (selected row)', 'recreateQuotationForSelectedRow')
    .addItem('Quotation: send to customer (selected row)', 'sendQuotationForSelectedRow')
    .addSeparator()
    .addItem('Invoice: create PDF (selected row)', 'createInvoiceForSelectedRow')
    .addItem('Invoice: send to customer (selected row)', 'sendInvoiceForSelectedRow')
    .addSeparator()
    .addItem('Set up the sheet (run once)', 'setupSheet')
    .addToUi();
}

/* ============================== SHEET SETUP ============================== */
function setupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CONFIG.SHEET_NAME);
  const maxRows = sheet.getMaxRows();

  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#1E3B2C').setFontColor('#FFFFFF').setWrap(true).setVerticalAlignment('top');
  sheet.setFrozenRows(1);

  // Text-only columns: customer input can never run as a formula
  sheet.getRange(1, COL.TIMESTAMP, maxRows, 2).setNumberFormat('@');
  sheet.getRange(1, COL.NAME, maxRows, COL.FLAVOURS - COL.NAME + 1).setNumberFormat('@');
  sheet.getRange(1, COL.STICKER, maxRows, 2).setNumberFormat('@');
  sheet.getRange(1, COL.DEPOSIT_DATE, maxRows, 1).setNumberFormat('@');
  sheet.getRange(1, COL.INVOICE_NO, maxRows, 1).setNumberFormat('@');
  // Number columns
  sheet.getRange(2, COL.QTY_COFFEE, maxRows - 1, 3).setNumberFormat('0');
  sheet.getRange(2, COL.TRANSPORT, maxRows - 1, 1).setNumberFormat('#,##0.00');
  sheet.getRange(2, COL.UNIT_PRICE, maxRows - 1, 2).setNumberFormat('#,##0.00');
  sheet.getRange(2, COL.DEPOSIT_DUE, maxRows - 1, 2).setNumberFormat('#,##0.00');
  sheet.getRange(2, COL.EVENT_DAYS, maxRows - 1, 1).setNumberFormat('0');
  sheet.getRange(1, COL.EVENT_END_DATE, maxRows, 1).setNumberFormat('@');

  // Status drop-down
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(Object.keys(STATUS).map(function (k) { return STATUS[k]; }), true).build();
  sheet.getRange(2, COL.STATUS, maxRows - 1, 1).setDataValidation(rule);

  // Colour the columns the owner has to fill in
  [COL.DEPOSIT_PAID, COL.DEPOSIT_DATE].forEach(function (c) {
    sheet.getRange(1, c).setBackground('#B4402A');
  });

  sheet.setColumnWidths(1, HEADERS.length, 130);
  sheet.setColumnWidth(COL.VENUE, 200);
  sheet.setColumnWidth(COL.NOTES, 240);
  sheet.hideColumns(COL.QUOTE_PDF_ID);
  sheet.hideColumns(COL.INVOICE_PDF_ID);

  SpreadsheetApp.getUi().alert('Sheet is ready. New enquiries will appear in the "' + CONFIG.SHEET_NAME + '" tab.');
}

/* ============================== RECEIVE ENQUIRY FROM THE WEBSITE ============================== */
function doGet() {
  return ContentService.createTextOutput('Warkah enquiry endpoint is running.');
}

function doPost(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.website) return json_({ ok: true });              // honeypot filled in = bot, ignore silently

    const d = cleanEnquiry_(p);
    const problem = validateEnquiry_(d);
    if (problem) return json_({ ok: false, error: problem });

    const saved = appendEnquiry_(d);                         // row saved + quotation number reserved (under a lock)
    const sheet = getSheet_();

    let result = null, failure = '', sendState = 'off';
    try {
      result = buildQuotation_(sheet, saved.row);            // creates the quotation PDF automatically
    } catch (err) {
      console.error(err);
      failure = String(err && err.message ? err.message : err);
      sendState = 'nopdf';
    }

    if (result && CONFIG.AUTO_SEND_QUOTATION) {
      if (!autoSendAllowed_(d.email)) {
        sendState = 'held';                                  // limit reached: owner sends it manually
      } else {
        try {
          emailQuotation_(sheet, saved.row);                 // to the customer only
          sendState = 'sent';
        } catch (err) {
          console.error(err);
          failure = String(err && err.message ? err.message : err);
          sendState = 'error';
        }
      }
    } else if (result) {
      sendState = 'off';
    }

    notifyOwner_(d, saved, result, failure, sendState);      // the owner's only email (PDF attached)
    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'Server error' });
  }
}

/* Anti-abuse: the form is public and now sends email from this account, so cap how often one address can be mailed */
function autoSendAllowed_(email) {
  try {
    if (MailApp.getRemainingDailyQuota() < CONFIG.MIN_MAIL_QUOTA_LEFT) return false;
    const cache = CacheService.getScriptCache();
    const key = 'auto_' + String(email).toLowerCase().replace(/[^a-z0-9@._+-]/g, '').slice(0, 100);
    const n = parseInt(cache.get(key) || '0', 10);
    if (n >= CONFIG.MAX_AUTO_PER_EMAIL) return false;
    cache.put(key, String(n + 1), 21600);                    // 6 hours (the maximum the cache allows)
    return true;
  } catch (err) {
    console.error(err);
    return true;
  }
}

function appendEnquiry_(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const row = sheet.getLastRow() + 1;
    const now = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm');
    const quoteNo = nextQuoteNo_();                          // caller holds the lock

    sheet.getRange(row, 1, 1, COL.NOTES).setValues([[
      now, quoteNo, STATUS.NEW, d.name, d.phone, d.email,
      d.eventType, d.venue, d.eventDate, d.eventTime, d.flavours,
      d.qtyCoffee, d.qtyMatcha, d.qtyChoc, d.stickerText, d.notes
    ]]);
    sheet.getRange(row, COL.TRANSPORT).setValue(d.eventDays * CONFIG.TRANSPORT_PER_DAY);
    sheet.getRange(row, COL.EVENT_DAYS).setValue(d.eventDays);
    sheet.getRange(row, COL.EVENT_END_DATE).setValue(d.eventEndDate);
    sheet.getRange(row, COL.TOTAL_CUPS, 1, 3).setFormulas([[
      '=SUM(L' + row + ':N' + row + ')',
      '=IF(R' + row + '>=' + CONFIG.TIER_AT + ',' + CONFIG.RATE_HIGH + ',' + CONFIG.RATE_LOW + ')',
      '=R' + row + '*S' + row + '+N(Q' + row + ')'
    ]]);
    SpreadsheetApp.flush();
    return { row: row, quoteNo: quoteNo };
  } finally {
    lock.releaseLock();
  }
}

function cleanEnquiry_(p) {
  const clean = function (v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max); };
  const qty = function (v) { return Math.min(Math.max(parseInt(v, 10) || 0, 0), 5000); };
  const start = clean(p.eventDate, 10);
  const end = clean(p.eventEndDate, 10) || start;           // empty end date = a 1-day event
  const days = daysBetweenIso_(start, end) + 1;             // inclusive; the server works this out, the form's number is never trusted
  return {
    name: clean(p.name, 100),
    phone: clean(p.phone, 30),
    email: clean(p.email, 120),
    eventType: clean(p.eventType, 60),
    venue: clean(p.venue, 200),
    eventDate: start,
    eventEndDate: end,
    eventTime: clean(p.eventTime, 5),
    eventDays: days,
    flavours: clean(p.flavours, 100),
    qtyCoffee: qty(p.qtyCoffee),
    qtyMatcha: qty(p.qtyMatcha),
    qtyChoc: qty(p.qtyChoc),
    stickerText: clean(p.stickerText, 120),
    notes: clean(p.notes, 1000)
  };
}

function validateEnquiry_(d) {
  if (!d.name || !d.phone || !d.email || !d.eventType || !d.venue) return 'Missing details';
  if (!/^\S+@\S+\.\S+$/.test(d.email)) return 'Invalid email';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.eventDate)) return 'Invalid date';
  if (d.eventDate < Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd')) return 'Date is in the past';
  if (!/^\d{2}:\d{2}$/.test(d.eventTime)) return 'Invalid time';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.eventEndDate) || d.eventDays < 1 || d.eventDays > CONFIG.MAX_EVENT_DAYS) return 'Invalid end date';
  if (d.qtyCoffee + d.qtyMatcha + d.qtyChoc < 1) return 'No cups';
  return '';
}

/* Summary email to the OWNER (PDF attached; the customer email itself is NOT copied to the owner) */
function notifyOwner_(d, saved, result, failure, sendState) {
  const cups = d.qtyCoffee + d.qtyMatcha + d.qtyChoc;
  const sheetUrl = SpreadsheetApp.getActiveSpreadsheet().getUrl() + '#gid=' + getSheet_().getSheetId() + '&range=A' + saved.row;
  const lines = [];
  if (sendState === 'sent') lines.push('Quotation ' + saved.quoteNo + ' was created and emailed to the customer automatically. The PDF that was sent is attached.');
  else if (sendState === 'held') lines.push('Quotation ' + saved.quoteNo + ' was created but NOT sent, because the automatic sending limit was reached. Please send it yourself: menu Warkah > Quotation: send to customer.');
  else if (sendState === 'error') lines.push('Quotation ' + saved.quoteNo + ' was created but the email to the customer FAILED: ' + failure + '\nCheck the email address, then use menu Warkah > Quotation: send to customer.');
  else if (sendState === 'off') lines.push('Quotation ' + saved.quoteNo + ' was created (PDF attached) but not sent. Check it, then use menu Warkah > Quotation: send to customer.');
  else lines.push('A new request came in, but the quotation PDF could not be created.', 'Reason: ' + failure, 'Open the sheet and use menu Warkah > Quotation: re-create PDF.');
  lines.push('',
    'Name: ' + d.name,
    'Phone: ' + d.phone,
    'Email: ' + d.email,
    'Event: ' + d.eventType + ', ' + fmtRange_(d.eventDate, d.eventEndDate) + ' ' + fmtTime_(d.eventTime) + ' (' + d.eventDays + ' day' + (d.eventDays > 1 ? 's' : '') + ')',
    'Venue: ' + d.venue,
    'Cups: Coffee ' + d.qtyCoffee + ' / Matcha ' + d.qtyMatcha + ' / Chocolate ' + d.qtyChoc + ' (total ' + cups + ')',
    'Latte flavours: ' + (d.flavours || '-'),
    'Sticker names: ' + (d.stickerText || '-'),
    'Notes: ' + (d.notes || '-'),
    '');
  if (result) {
    lines.push(
      'Drinks: ' + money_(result.calc.total - result.calc.transport),
      'Transport: ' + money_(result.calc.transport) + '  (' + d.eventDays + ' day x ' + money_(CONFIG.TRANSPORT_PER_DAY) + ')',
      'Total: ' + money_(result.calc.total),
      'Deposit (' + CONFIG.DEPOSIT_PERCENT + '%): ' + money_(result.depositDue),
      '',
      'If the venue is far and the transport should be different: change the Transport fee column in the sheet, then menu Warkah > Quotation: re-create PDF, then Quotation: send to customer.'
    );
  }
  lines.push('', 'Sheet row: ' + sheetUrl);

  const subjectHead = sendState === 'sent' ? 'Quotation ' + saved.quoteNo + ' sent: ' : (result ? 'Quotation ' + saved.quoteNo + ' NOT sent: ' : 'New request (no PDF): ');
  const mail = { to: CONFIG.OWNER_EMAIL, subject: subjectHead + d.name + ' (' + cups + ' cups)', body: lines.join('\n') };
  if (result && result.file) mail.attachments = [result.file.getBlob()];
  MailApp.sendEmail(mail);
}

/* ============================== PRICE LOGIC ============================== */
function calcQuote_(qC, qM, qH, transport) {
  const totalCups = qC + qM + qH;
  const rate = totalCups >= CONFIG.TIER_AT ? CONFIG.RATE_HIGH : CONFIG.RATE_LOW;
  const coffee = qC * rate, matcha = qM * rate, choc = qH * rate;
  return { totalCups: totalCups, rate: rate, coffee: coffee, matcha: matcha, choc: choc,
           transport: transport, total: coffee + matcha + choc + transport };
}

/* Reads one row into a plain object */
function readRow_(sheet, row) {
  const display = sheet.getRange(row, 1, 1, LAST_COL).getDisplayValues()[0];
  const nums = sheet.getRange(row, 1, 1, LAST_COL).getValues()[0];
  const get = function (c) { return display[c - 1]; };
  const num = function (c) { return Number(String(nums[c - 1]).replace(/[^0-9.\-]/g, '')) || 0; };
  const q = {
    row: row,
    quoteNo: get(COL.QUOTE_NO), status: get(COL.STATUS),
    name: get(COL.NAME), phone: get(COL.PHONE), email: get(COL.EMAIL),
    eventType: get(COL.EVENT_TYPE), venue: get(COL.VENUE),
    eventDate: get(COL.EVENT_DATE), eventTime: get(COL.EVENT_TIME),
    flavours: get(COL.FLAVOURS).split(',').map(function (s) { return s.trim(); }).filter(String),
    qC: num(COL.QTY_COFFEE), qM: num(COL.QTY_MATCHA), qH: num(COL.QTY_CHOC),
    transportRaw: get(COL.TRANSPORT), transport: Math.max(num(COL.TRANSPORT), 0),
    days: Math.max(parseInt(num(COL.EVENT_DAYS), 10) || 0, 0),
    eventEndDate: get(COL.EVENT_END_DATE),
    quotePdfId: get(COL.QUOTE_PDF_ID),
    depositPaidRaw: get(COL.DEPOSIT_PAID), depositPaid: num(COL.DEPOSIT_PAID), depositDate: get(COL.DEPOSIT_DATE),
    invoiceNo: get(COL.INVOICE_NO), invoicePdfId: get(COL.INVOICE_PDF_ID), invoiceStatusSent: get(COL.INVOICE_SENT_AT)
  };
  q.calc = calcQuote_(q.qC, q.qM, q.qH, q.transport);
  return q;
}

/* Table rows shared by the quotation and the invoice */
function itemMap_(q) {
  const c = q.calc;
  // show "2 x RM 50.00" when the transport is the standard per-day charge, otherwise one line with the amount typed in the sheet
  const transportStandard = q.days > 0 && Math.abs(c.transport - q.days * CONFIG.TRANSPORT_PER_DAY) < 0.005;
  return {
    COFFEE_NAME: q.qC > 0 ? 'Coffee Latte' : REMOVE_MARK,
    FLAVOURS: q.qC > 0 && q.flavours.length ? q.flavours.map(function (f) { return '- ' + f; }).join('   ') : '',
    COFFEE_QTY: String(q.qC), COFFEE_PRICE: money_(c.rate), COFFEE_TOTAL: money_(c.coffee),
    MATCHA_NAME: q.qM > 0 ? 'Matcha Latte' : REMOVE_MARK,
    MATCHA_QTY: String(q.qM), MATCHA_PRICE: money_(c.rate), MATCHA_TOTAL: money_(c.matcha),
    CHOC_NAME: q.qH > 0 ? 'Iced Chocolate' : REMOVE_MARK,
    CHOC_QTY: String(q.qH), CHOC_PRICE: money_(c.rate), CHOC_TOTAL: money_(c.choc),
    TRANSPORT_NAME: c.transport > 0 ? 'Transportation' : REMOVE_MARK,
    TRANSPORT_QTY: transportStandard ? String(q.days) : '1',
    TRANSPORT_PRICE: money_(transportStandard ? CONFIG.TRANSPORT_PER_DAY : c.transport),
    TRANSPORT_TOTAL: money_(c.transport),
    GRAND_TOTAL: plain_(c.total)
  };
}

/* ============================== QUOTATION ============================== */
function buildQuotation_(sheet, row) {
  if (!CONFIG.QUOTATION_TEMPLATE_ID) throw new Error('QUOTATION_TEMPLATE_ID is empty in CONFIG.');
  const q = readRow_(sheet, row);
  if (!q.quoteNo) throw new Error('This row has no quotation number.');

  const map = itemMap_(q);
  map.QUOTE_NO = q.quoteNo;
  map.QUOTE_DATE = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd MMMM yyyy');
  map.CUSTOMER_NAME = q.name;
  map.VENUE = q.venue;
  map.EVENT_DATE = fmtRange_(q.eventDate, q.eventEndDate);
  map.EVENT_TIME = fmtTime_(q.eventTime);

  const file = fillTemplate_(CONFIG.QUOTATION_TEMPLATE_ID, map, 'Quotation ' + q.quoteNo + ' - ' + q.name + '.pdf', 'working copy ' + q.quoteNo);
  const depositDue = round2_(q.calc.total * CONFIG.DEPOSIT_PERCENT / 100);

  sheet.getRange(row, COL.QUOTE_PDF).setValue(file.getUrl());
  sheet.getRange(row, COL.QUOTE_PDF_ID).setValue(file.getId());
  sheet.getRange(row, COL.DEPOSIT_DUE).setValue(depositDue);
  sheet.getRange(row, COL.STATUS).setValue(STATUS.QUOTE_READY);
  return { file: file, calc: q.calc, depositDue: depositDue };
}

function recreateQuotationForSelectedRow() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = selectedRow_(ui, sheet);
  if (!row) return;
  const q = readRow_(sheet, row);
  if (!CONFIG.QUOTATION_TEMPLATE_ID) { ui.alert('Please paste your Slides quotation template ID into CONFIG.QUOTATION_TEMPLATE_ID.'); return; }
  if (q.transportRaw === '' &&
      ui.alert('The Transport fee is empty, so the quotation will have no transport line (normally RM 50 per event day).\nContinue?', ui.ButtonSet.YES_NO) !== ui.Button.YES) {
    sheet.getRange(row, COL.TRANSPORT).activate();
    return;
  }
  if (q.status === STATUS.QUOTE_SENT || q.status === STATUS.INVOICE_SENT) {
    if (ui.alert('This quotation was already sent. Create a new version (same number)?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  if (!q.quoteNo) {
    const lock = LockService.getScriptLock(); lock.waitLock(30000);
    try { sheet.getRange(row, COL.QUOTE_NO).setValue(nextQuoteNo_()); } finally { lock.releaseLock(); }
  }
  const r = buildQuotation_(sheet, row);
  ui.alert('Quotation is ready. Open the link in the "Quotation PDF" column to check it.\n\nTotal: ' + money_(r.calc.total) + '\nDeposit (' + CONFIG.DEPOSIT_PERCENT + '%): ' + money_(r.depositDue));
}

function sendQuotationForSelectedRow() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = selectedRow_(ui, sheet);
  if (!row) return;
  const q = readRow_(sheet, row);
  if (!q.quotePdfId) { ui.alert('There is no quotation PDF for this row yet.'); return; }

  let msg = 'Send quotation ' + q.quoteNo + ' to ' + q.name + ' (' + q.email + ')?';
  if (q.status === STATUS.QUOTE_SENT || q.status === STATUS.INVOICE_SENT) msg = 'This quotation was already sent. Send it again to ' + q.email + '?';
  if (ui.alert(msg, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  emailQuotation_(sheet, row);
  ui.alert('Quotation sent to ' + q.email + '. A copy was also sent to ' + CONFIG.OWNER_EMAIL + '.');
}

/* Sends the quotation PDF of a row to the customer and marks the row as sent. Used by the website flow and the menu. */
function emailQuotation_(sheet, row) {
  const q = readRow_(sheet, row);
  if (!q.quotePdfId) throw new Error('No quotation PDF for this row.');
  const eventDate = fmtRange_(q.eventDate, q.eventEndDate);
  const depositDue = round2_(q.calc.total * CONFIG.DEPOSIT_PERCENT / 100);
  const deadlineIso = addMonthsIso_(q.eventDate, -CONFIG.DEPOSIT_MONTHS_BEFORE);
  const todayIso = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const when = deadlineIso < todayIso ? 'as soon as possible, as your event is coming up soon' : 'by ' + fmtDate_(deadlineIso);
  const transportLine = q.calc.transport > 0 ? 'A transportation charge is included in your quotation.' : '';
  const subject = 'Quotation ' + q.quoteNo + ' - ' + q.eventType + ' on ' + eventDate;
  const plain = [
    'Dear ' + q.name + ',', '',
    'Thank you for choosing ' + CONFIG.BUSINESS_NAME + '. Please find your quotation ' + q.quoteNo + ' attached for your event on ' + eventDate + '.',
    transportLine || null,
    'To secure your date, a deposit of ' + CONFIG.DEPOSIT_PERCENT + '% (' + money_(depositDue) + ') is required ' + when + '. Payment details and terms are in the quotation.', '',
    'After you pay, please send us the payment receipt by reply or WhatsApp, and we will issue your invoice.',
    'If anything needs to change, such as the venue or the number of cups, just reply to this email and we will update your quotation.', '',
    'Brewed with passion, served with a smile.', CONFIG.BUSINESS_NAME
  ].filter(function (l) { return l !== null; }).join('\n');
  const html = '<p>Dear ' + esc_(q.name) + ',</p>' +
    '<p>Thank you for choosing <b>' + esc_(CONFIG.BUSINESS_NAME) + '</b>. Please find your quotation <b>' + esc_(q.quoteNo) + '</b> attached for your event on ' + esc_(eventDate) + '.' +
    (transportLine ? '<br>' + esc_(transportLine) : '') + '</p>' +
    '<p>To secure your date, a deposit of ' + CONFIG.DEPOSIT_PERCENT + '% (<b>' + esc_(money_(depositDue)) + '</b>) is required <b>' + esc_(when) + '</b>. Payment details and terms are in the quotation.</p>' +
    '<p>After you pay, please send us the payment receipt by reply or WhatsApp, and we will issue your invoice.<br>' +
    'If anything needs to change, such as the venue or the number of cups, just reply to this email and we will update your quotation.</p>' +
    '<p><i>Brewed with passion, served with a smile.</i><br>' + esc_(CONFIG.BUSINESS_NAME) + '</p>';

  MailApp.sendEmail({
    to: q.email, subject: subject, body: plain, htmlBody: html,
    attachments: [DriveApp.getFileById(q.quotePdfId).getBlob()],
    name: CONFIG.BUSINESS_NAME, replyTo: CONFIG.OWNER_EMAIL
  });
  sheet.getRange(row, COL.STATUS).setValue(STATUS.QUOTE_SENT);
  sheet.getRange(row, COL.QUOTE_SENT_AT).setValue(nowStr_());
}

/* ============================== INVOICE ============================== */
function createInvoiceForSelectedRow() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = selectedRow_(ui, sheet);
  if (!row) return;
  if (!CONFIG.INVOICE_TEMPLATE_ID) { ui.alert('Please paste your Slides invoice template ID into CONFIG.INVOICE_TEMPLATE_ID.'); return; }
  const q = readRow_(sheet, row);
  if (!q.quoteNo) { ui.alert('This row has no quotation yet.'); return; }
  if (!(q.depositPaid > 0)) {
    ui.alert('Type the amount the customer paid in the "Deposit paid (RM)" column first.');
    sheet.getRange(row, COL.DEPOSIT_PAID).activate();
    return;
  }
  if (!q.depositDate) {
    ui.alert('Type the date the deposit was paid in the "Deposit paid on" column first (for example 2026-12-20).');
    sheet.getRange(row, COL.DEPOSIT_DATE).activate();
    return;
  }
  if (q.invoicePdfId && ui.alert('An invoice already exists for this row. Create a new version (same number)?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  const invoiceNo = q.invoiceNo || (CONFIG.INVOICE_PREFIX + q.quoteNo);
  const balance = Math.max(round2_(q.calc.total - q.depositPaid), 0);
  const map = itemMap_(q);
  map.INVOICE_NO = invoiceNo;
  map.INVOICE_DATE = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd MMMM yyyy');
  map.QUOTE_NO = q.quoteNo;
  map.CUSTOMER_NAME = q.name;
  map.VENUE = q.venue;
  map.EVENT_DATE = fmtRange_(q.eventDate, q.eventEndDate);
  map.EVENT_TIME = fmtTime_(q.eventTime);
  map.DEPOSIT_DATE = /^\d{4}-\d{2}-\d{2}$/.test(q.depositDate) ? fmtDate_(q.depositDate) : q.depositDate;
  map.DEPOSIT_AMOUNT = money_(q.depositPaid);
  map.BALANCE = plain_(balance);
  map.BALANCE_DUE_DATE = fmtDate_(addDaysIso_(q.eventDate, -CONFIG.BALANCE_DAYS_BEFORE));

  const file = fillTemplate_(CONFIG.INVOICE_TEMPLATE_ID, map, 'Invoice ' + invoiceNo + ' - ' + q.name + '.pdf', 'working copy ' + invoiceNo);
  sheet.getRange(row, COL.INVOICE_NO).setValue(invoiceNo);
  sheet.getRange(row, COL.INVOICE_PDF).setValue(file.getUrl());
  sheet.getRange(row, COL.INVOICE_PDF_ID).setValue(file.getId());
  sheet.getRange(row, COL.STATUS).setValue(STATUS.INVOICE_READY);
  ui.alert('Invoice ' + invoiceNo + ' is ready. Open the link in the "Invoice PDF" column to check it.\n\nTotal: ' + money_(q.calc.total) + '\nDeposit received: ' + money_(q.depositPaid) + '\nBalance: ' + money_(balance));
}

function sendInvoiceForSelectedRow() {
  const ui = SpreadsheetApp.getUi();
  const sheet = SpreadsheetApp.getActiveSheet();
  const row = selectedRow_(ui, sheet);
  if (!row) return;
  const q = readRow_(sheet, row);
  if (!q.invoicePdfId) { ui.alert('Create the invoice PDF first (menu: Invoice: create PDF).'); return; }

  let msg = 'Send invoice ' + q.invoiceNo + ' to ' + q.name + ' (' + q.email + ')?';
  if (q.status === STATUS.INVOICE_SENT) msg = 'This invoice was already sent. Send it again to ' + q.email + '?';
  if (ui.alert(msg, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  const balance = Math.max(round2_(q.calc.total - q.depositPaid), 0);
  const due = fmtDate_(addDaysIso_(q.eventDate, -CONFIG.BALANCE_DAYS_BEFORE));
  const eventDate = fmtRange_(q.eventDate, q.eventEndDate);
  const subject = 'Invoice ' + q.invoiceNo + ' - ' + q.eventType + ' on ' + eventDate;
  const plain = [
    'Dear ' + q.name + ',', '',
    'Thank you, we have received your deposit of ' + money_(q.depositPaid) + '. Your date (' + eventDate + ') is now secured.',
    'Please find your invoice ' + q.invoiceNo + ' attached.',
    balance > 0 ? 'The remaining balance of ' + money_(balance) + ' is to be paid no later than ' + due + '.' : 'Your payment is complete. Thank you!', '',
    'Brewed with passion, served with a smile.', CONFIG.BUSINESS_NAME
  ].join('\n');
  const html = '<p>Dear ' + esc_(q.name) + ',</p>' +
    '<p>Thank you, we have received your deposit of <b>' + esc_(money_(q.depositPaid)) + '</b>. Your date (' + esc_(eventDate) + ') is now secured.<br>' +
    'Please find your invoice <b>' + esc_(q.invoiceNo) + '</b> attached.</p>' +
    '<p>' + (balance > 0 ? 'The remaining balance of <b>' + esc_(money_(balance)) + '</b> is to be paid no later than <b>' + esc_(due) + '</b>.' : 'Your payment is complete. Thank you!') + '</p>' +
    '<p><i>Brewed with passion, served with a smile.</i><br>' + esc_(CONFIG.BUSINESS_NAME) + '</p>';

  MailApp.sendEmail({
    to: q.email, subject: subject, body: plain, htmlBody: html,
    attachments: [DriveApp.getFileById(q.invoicePdfId).getBlob()],
    name: CONFIG.BUSINESS_NAME, replyTo: CONFIG.OWNER_EMAIL
  });
  sheet.getRange(row, COL.STATUS).setValue(STATUS.INVOICE_SENT);
  sheet.getRange(row, COL.INVOICE_SENT_AT).setValue(nowStr_());
  ui.alert('Invoice sent to ' + q.email + '. A copy was also sent to ' + CONFIG.OWNER_EMAIL + '.');
}

/* ============================== TEMPLATE -> PDF ============================== */
function fillTemplate_(templateId, map, pdfName, workName) {
  const folder = getFolder_();
  const copy = DriveApp.getFileById(templateId).makeCopy(workName, folder);
  try {
    const pres = SlidesApp.openById(copy.getId());
    Object.keys(map).forEach(function (k) { pres.replaceAllText('{{' + k + '}}', map[k]); });
    removeMarkedRows_(pres);
    pres.saveAndClose();
    const blob = copy.getAs(MimeType.PDF).setName(pdfName);
    return folder.createFile(blob);
  } finally {
    copy.setTrashed(true);
  }
}

function removeMarkedRows_(pres) {
  pres.getSlides().forEach(function (slide) {
    slide.getPageElements().forEach(function (el) {
      if (el.getPageElementType() !== SlidesApp.PageElementType.TABLE) return;
      const table = el.asTable();
      for (let r = table.getNumRows() - 1; r >= 0; r--) {
        if (table.getCell(r, 0).getText().asString().indexOf(REMOVE_MARK) > -1) table.getRow(r).remove();
      }
    });
  });
}

/* ============================== HELPERS ============================== */
function selectedRow_(ui, sheet) {
  const row = sheet.getActiveRange().getRow();
  if (sheet.getName() !== CONFIG.SHEET_NAME || row < 2 || !sheet.getRange(row, COL.NAME).getDisplayValue()) {
    ui.alert('Click on a row that has an enquiry (in the "' + CONFIG.SHEET_NAME + '" tab) first.');
    return 0;
  }
  return row;
}

function getSheet_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) throw new Error('Run "Set up the sheet" first.');
  return sheet;
}

function getFolder_() {
  if (CONFIG.OUTPUT_FOLDER_ID) return DriveApp.getFolderById(CONFIG.OUTPUT_FOLDER_ID);
  const it = DriveApp.getFoldersByName('Warkah Quotations');
  return it.hasNext() ? it.next() : DriveApp.createFolder('Warkah Quotations');
}

/* The caller must hold the script lock */
function nextQuoteNo_() {
  const props = PropertiesService.getScriptProperties();
  const last = parseInt(props.getProperty('LAST_QUOTE_NO') || CONFIG.LAST_USED_NUMBER, 10);
  const n = last + 1;
  props.setProperty('LAST_QUOTE_NO', String(n));
  return 'A' + ('00000' + n).slice(-5);
}

function nowStr_() { return Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm'); }
function round2_(n) { return Math.round(n * 100) / 100; }
function plain_(n) { return Number(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function money_(n) { return 'RM ' + plain_(n); }

function isoToUtc_(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10))) : null;
}
function utcToIso_(d) {
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}
function addDaysIso_(iso, days) {
  const d = isoToUtc_(iso); if (!d) return iso;
  d.setUTCDate(d.getUTCDate() + days);
  return utcToIso_(d);
}
function addMonthsIso_(iso, months) {
  const d = isoToUtc_(iso); if (!d) return iso;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return utcToIso_(d);
}

function daysBetweenIso_(a, b) {      // whole days from a to b (b - a); NaN if either is not YYYY-MM-DD
  const x = isoToUtc_(a), y = isoToUtc_(b);
  return (x && y) ? Math.round((y.getTime() - x.getTime()) / 86400000) : NaN;
}

function fmtRange_(startIso, endIso) { // 2027-07-03 + 2027-07-04 -> "03 - 04 July 2027"; one day -> "03 July 2027"
  if (!endIso || endIso === startIso) return fmtDate_(startIso);
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startIso), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endIso);
  if (!a || !b) return fmtDate_(startIso);
  if (a[1] === b[1] && a[2] === b[2]) return a[3] + ' - ' + fmtDate_(endIso);
  return fmtDate_(startIso) + ' - ' + fmtDate_(endIso);
}

function fmtDate_(iso) {              // 2027-07-03 -> 03 July 2027
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return m[3] + ' ' + months[parseInt(m[2], 10) - 1] + ' ' + m[1];
}
function fmtTime_(hhmm) {             // 09:00 -> 9.00am
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  let h = parseInt(m[1], 10);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12; if (h === 0) h = 12;
  return h + '.' + m[2] + ap;
}
function esc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
