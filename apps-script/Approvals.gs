/**
 * Sign-on approvals. A new person waits until the owner taps Approve or Block.
 *
 * Reference copy, like Code.gs. The owner's cell and email are not in this file:
 * they live in the live script's Project Settings > Script Properties, as
 * OWNER_TEXT (number@vtext.com) and OWNER_EMAIL.
 */
var SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzLO2Z6YsfyOHu8333hnjrMDtJp9W_dUFdUEDtc5CJM9W1hm-agoKY6ATX72xE5XgZg/exec';
var LINK_URL = 'https://scoutsnf.github.io/a.html#'; // short link that forwards to SCRIPT_URL, so it fits in a text
var TEXT_ENDS = new Date('2027-03-31T00:00:00-04:00'); // Verizon ends email-to-text; alerts go by email from here on
var MAX_ALERTS_PER_DAY = 20;

// Run once from the editor: grants permission to send mail, and sends a test alert.
function setup() {
  alertOwner('Test alert', LINK_URL + 'test');
}

function alertOwner(name, link) {
  var props = PropertiesService.getScriptProperties();
  var to = props.getProperty(new Date() < TEXT_ENDS ? 'OWNER_TEXT' : 'OWNER_EMAIL');
  MailApp.sendEmail(to, 'ScoutSNF', name.slice(0, 20) + ' wants in: ' + link);
}

// Called when someone not on either list signs on. Never breaks the sign-on check.
function askOwner(ss, name, email) {
  var lock = LockService.getScriptLock();
  try {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return;
    lock.waitLock(5000);
    var tab = requestsTab(ss);
    if (findRow(tab, 3, email)) return;
    tab.appendRow([new Date(), sheetSafe(name.slice(0, 80)), sheetSafe(email), 'Waiting']);
    SpreadsheetApp.flush();
    if (!underDailyLimit()) return;
    alertOwner(name, LINK_URL + ownerKey(email));
  } catch (err) {
    console.error(err);
  } finally {
    lock.releaseLock();
  }
}

// The page behind the alert link. Returns null for normal app check-ins.
function ownerPage(p) {
  if (!p.owner) return null;
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var requests = requestsTab(ss);
  var row = findRequest(requests, String(p.owner));
  if (!row) return page('This link is not valid.');
  var email = String(requests.getRange(row, 3).getValue()).trim().toLowerCase();
  if (p.choice !== 'approve' && p.choice !== 'block') {
    return page('Let <b>' + esc(requests.getRange(row, 2).getValue()) + '</b><br>' + esc(email) + '<br>use ScoutSNF?',
      button(p.owner, 'approve', 'Approve', '#10201f') + button(p.owner, 'block', 'Block', '#a4302a'));
  }
  var approve = p.choice === 'approve';
  var denied = ss.getSheetByName(DENY_SHEET);
  var approved = ss.getSheetByName('Approved');
  var found;
  if (approve) { while ((found = findRow(denied, 1, email))) denied.deleteRow(found); }
  var target = approve ? approved : denied;
  if (!findRow(target, 1, email)) target.appendRow([sheetSafe(email)]);
  requests.getRange(row, 4).setValue(approve ? 'Approved' : 'Blocked');
  return page('<b>' + esc(email) + '</b> is ' + (approve ? 'approved.' : 'blocked.'));
}

function requestsTab(ss) {
  var tab = ss.getSheetByName('Requests');
  if (!tab) {
    tab = ss.insertSheet('Requests', ss.getNumSheets());
    tab.appendRow(['When', 'Name', 'Email', 'Status']);
    tab.setFrozenRows(1);
  }
  return tab;
}

// Row number of an exact email match, or 0.
function findRow(tab, col, email) {
  var last = tab.getLastRow();
  if (last < 2) return 0;
  var values = tab.getRange(2, col, last - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]).trim().toLowerCase() === email) return i + 2;
  }
  return 0;
}

function underDailyLimit() {
  var props = PropertiesService.getScriptProperties();
  var today = new Date().toISOString().slice(0, 10);
  var parts = (props.getProperty('MAIL_COUNT') || '').split('|');
  var count = parts[0] === today ? Number(parts[1]) : 0;
  if (count >= MAX_ALERTS_PER_DAY) return false;
  props.setProperty('MAIL_COUNT', today + '|' + (count + 1));
  return true;
}

// Row number of the request that a link belongs to, or 0.
function findRequest(tab, key) {
  var last = tab.getLastRow();
  if (last < 2) return 0;
  var values = tab.getRange(2, 3, last - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (ownerKey(String(values[i][0]).trim().toLowerCase()) === key) return i + 2;
  }
  return 0;
}

// A secret code per email address, so only the link in the alert can approve.
function ownerKey(email) {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('OWNER_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('OWNER_SECRET', secret);
  }
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(email, secret)).slice(0, 22);
}

function button(key, choice, label, color) {
  return '<form action="' + SCRIPT_URL + '" method="get" target="_top"><input type="hidden" name="owner" value="' + esc(key) + '">' +
    '<button name="choice" value="' + choice + '" style="width:100%;margin-top:12px;padding:14px;font-size:17px;border:0;border-radius:6px;color:#fff;background:' + color + '">' + label + '</button></form>';
}

function page(message, extra) {
  return HtmlService.createHtmlOutput('<div style="font:18px sans-serif;max-width:340px;margin:60px auto;padding:0 20px;overflow-wrap:anywhere"><p>' + message + '</p>' + (extra || '') + '</div>')
    .setTitle('ScoutSNF').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
