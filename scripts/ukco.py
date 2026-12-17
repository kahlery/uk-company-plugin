#!/usr/bin/env python3
"""ukco - UK limited company compliance toolkit (stdlib only).

Deadlines & reminders, calendar export (.ics for Apple/Google/Outlook),
Companies House sync, corporation tax, director salary/dividend planning,
personal tax, VAT and a simple CSV bookkeeping ledger.

All data (one folder per company: profile, knowledge, mail-watch state, ledger) is stored locally in
$UKCO_HOME (default ~/.ukco). On a Starter or Pro plan it can also be synced with uk-company cloud
(https://ukcompany.vafaill.co.uk): `ukco login`, `ukco cloud sync`. `ukco local` shows the local knowledge on the
website without uploading it. Run `ukco.py --help`.
"""
from __future__ import annotations

import argparse
import base64
import calendar
import csv
import datetime as dt
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOME = Path(os.environ.get("UKCO_HOME", Path.home() / ".ukco")).expanduser()
BUNDLED_RATES = ROOT / "data" / "rates.json"
LOCAL_RATES = HOME / "rates.json"  # written by the weekly update job; wins if newer


def _load_rates() -> tuple[dict, Path]:
    bundled = json.loads(BUNDLED_RATES.read_text())
    if LOCAL_RATES.exists():
        try:
            local = json.loads(LOCAL_RATES.read_text())
            if local.get("_updated", "") >= bundled.get("_updated", ""):
                return local, LOCAL_RATES
        except ValueError:
            pass
    return bundled, BUNDLED_RATES


RATES, RATES_PATH = _load_rates()
TODAY = dt.date.today()
if os.environ.get("UKCO_TODAY"):  # for testing
    TODAY = dt.date.fromisoformat(os.environ["UKCO_TODAY"])

D = dt.date


# ----------------------------------------------------------------- helpers
def ssl_context():
    """Verified TLS context; falls back to the OS CA bundle when Python ships without one (python.org macOS builds)."""
    import ssl
    ctx = ssl.create_default_context()
    if not ctx.cert_store_stats().get("x509_ca"):
        for bundle in ("/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt"):
            if os.path.exists(bundle):
                ctx.load_verify_locations(bundle)
                break
    return ctx


def die(msg: str, code: int = 1):
    print(f"error: {msg}", file=sys.stderr)
    sys.exit(code)


def parse_date(s: str | None) -> D | None:
    if not s:
        return None
    return D.fromisoformat(str(s)[:10])


def is_month_end(d: D) -> bool:
    return d.day == calendar.monthrange(d.year, d.month)[1]


def add_months(d: D, n: int, month_end_rule: bool = True) -> D:
    """Add months; if d is a month end (and rule on) the result is a month end."""
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    last = calendar.monthrange(y, m)[1]
    if month_end_rule and is_month_end(d):
        return D(y, m, last)
    return D(y, m, min(d.day, last))


def month_end(y: int, m: int) -> D:
    return D(y, m, calendar.monthrange(y, m)[1])


def gbp(x: float) -> str:
    sign = "-" if x < 0 else ""
    return f"{sign}£{abs(x):,.2f}"


def tax_year_of(d: D) -> str:
    start = d.year if (d.month, d.day) >= (4, 6) else d.year - 1
    return f"{start}-{str(start + 1)[-2:]}"


def year_rates(year: str | None = None) -> dict:
    year = year or tax_year_of(TODAY)
    if year not in RATES["years"]:
        latest = sorted(RATES["years"])[-1]
        print(f"note: no rates for {year}; using {latest}. Update data/rates.json.", file=sys.stderr)
        year = latest
    return RATES["years"][year]


# ----------------------------------------------------------------- storage
def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "company"


def config() -> dict:
    p = HOME / "config.json"
    return json.loads(p.read_text()) if p.exists() else {}


def save_config(c: dict):
    HOME.mkdir(parents=True, exist_ok=True)
    (HOME / "config.json").write_text(json.dumps(c, indent=2))


def company_dir(slug: str) -> Path:
    return HOME / "companies" / slug


def load_company(slug: str | None = None, required: bool = True) -> dict | None:
    slug = slug or os.environ.get("UKCO_COMPANY") or config().get("active")
    if not slug:
        if required:
            die("no company profile yet. Run: ukco.py init --name ... (or ask Claude to set up your company)")
        return None
    p = company_dir(slug) / "profile.json"
    if not p.exists():
        if required:
            die(f"company '{slug}' not found in {HOME}")
        return None
    c = json.loads(p.read_text())
    c["_slug"] = slug
    return c


def save_company(c: dict):
    slug = c.get("_slug") or slugify(c.get("name", "company"))
    c["_slug"] = slug
    d = company_dir(slug)
    d.mkdir(parents=True, exist_ok=True)
    out = {k: v for k, v in c.items() if k != "_slug"}
    (d / "profile.json").write_text(json.dumps(out, indent=2, default=str))
    cfg = config()
    if not cfg.get("active"):
        cfg["active"] = slug
        save_config(cfg)


def norm_number(n) -> str:
    n = str(n or "").strip().upper()
    return n.zfill(8) if n.isdigit() else n


def find_slug_by_number(num) -> str | None:
    num = norm_number(num)
    if not num:
        return None
    for p in sorted((HOME / "companies").glob("*/profile.json")) if (HOME / "companies").exists() else []:
        try:
            if norm_number(json.loads(p.read_text()).get("number")) == num:
                return p.parent.name
        except ValueError:
            continue
    return None


# ----------------------------------------------------------------- profile
PROFILE_KEYS = {
    "name": str, "number": str, "incorporation_date": str, "trading_start": str,
    "ard": str,  # accounting reference date "MM-DD"
    "last_accounts_made_up_to": str, "last_cs_made_up_to": str,
    "vat_registered": bool, "vat_frequency": str,  # quarterly|monthly|annual
    "vat_stagger": int,  # 1: Mar/Jun/Sep/Dec, 2: Apr/Jul/Oct/Jan, 3: May/Aug/Nov/Feb
    "vat_annual_year_end": str,  # MM-DD for annual accounting scheme
    "vat_scheme": str,  # standard|flat_rate|cash
    "flat_rate_pct": float,
    "paye_registered": bool, "paye_quarterly": bool, "pay_day": int,
    "employees_other_than_directors": bool,
    "directors": list, "director_self_assessment": bool, "mtd_itsa": bool,
    "directors_idv_verified": bool, "associated_companies": int,
    "monthly_bookkeeping_reminder": bool, "bookkeeping_day": int,
    "pension_redeclaration_due": str, "notes": str, "tracking_since": str,
    "ct_registered": bool,
}


def coerce(key: str, val: str):
    t = PROFILE_KEYS.get(key, str)
    if t is bool:
        return str(val).lower() in ("1", "true", "yes", "y", "evet", "on")
    if t is int:
        return int(val)
    if t is float:
        return float(val)
    if t is list:
        return [x.strip() for x in str(val).split(",") if x.strip()]
    return val


def default_ard(inc: D) -> str:
    me = month_end(inc.year + 1, inc.month)
    return f"{me.month:02d}-{me.day:02d}"


def cmd_init(a):
    slug = a.company
    if not slug:
        num = a.number or (json.loads(a.json).get("number") if a.json else None) or next(
            (kv.partition("=")[2] for kv in a.set or [] if kv.strip().startswith("number=")), None)
        slug = find_slug_by_number(num) if num else None
    c = (load_company(slug, required=False) if slug else None) or {}
    if a.json:
        c.update(json.loads(a.json))
    for kv in a.set or []:
        k, _, v = kv.partition("=")
        c[k.strip()] = coerce(k.strip(), v)
    for k in ("name", "number", "incorporation_date"):
        v = getattr(a, k, None)
        if v:
            c[k] = v
    if not c.get("name"):
        die("--name is required")
    if not c.get("incorporation_date"):
        die("--incorporation-date YYYY-MM-DD is required (or run ch-sync with a Companies House API key)")
    inc = parse_date(c["incorporation_date"])
    c.setdefault("ard", default_ard(inc))
    c.setdefault("vat_registered", False)
    c.setdefault("paye_registered", False)
    c.setdefault("director_self_assessment", True)
    c.setdefault("monthly_bookkeeping_reminder", True)
    c.setdefault("bookkeeping_day", 7)
    c.setdefault("associated_companies", 0)
    c.setdefault("done", [])
    c.setdefault("tracking_since", TODAY.isoformat())
    if slug:
        c["_slug"] = slug
    save_company(c)
    if a.activate or not config().get("active"):
        cfg = config(); cfg["active"] = c["_slug"]; save_config(cfg)
    print(f"saved company profile '{c['_slug']}' -> {company_dir(c['_slug']) / 'profile.json'}")


def cmd_profile(a):
    c = load_company(a.company)
    if a.set:
        for kv in a.set:
            k, _, v = kv.partition("=")
            c[k.strip()] = coerce(k.strip(), v)
        save_company(c)
        print("updated.")
    print(json.dumps({k: v for k, v in c.items() if k != "_slug"}, indent=2, default=str))


def cmd_companies(a):
    base = HOME / "companies"
    active = config().get("active")
    if a.use:
        if not (base / a.use / "profile.json").exists():
            die(f"no company '{a.use}'")
        cfg = config(); cfg["active"] = a.use; save_config(cfg)
        print(f"active company: {a.use}")
        return
    for p in sorted(base.glob("*/profile.json")) if base.exists() else []:
        prof = json.loads(p.read_text())
        mark = "*" if p.parent.name == active else " "
        print(f"{mark} {p.parent.name:24} {prof.get('name','')} ({prof.get('number','-')})")


# -------------------------------------------------------- companies house
CH_API = "https://api.company-information.service.gov.uk"


def ch_get(path: str, key: str) -> dict:
    req = urllib.request.Request(CH_API + path)
    token = base64.b64encode(f"{key}:".encode()).decode()
    req.add_header("Authorization", f"Basic {token}")
    with urllib.request.urlopen(req, timeout=20, context=ssl_context()) as r:
        return json.loads(r.read().decode())


def cmd_ch_sync(a):
    key = os.environ.get("COMPANIES_HOUSE_API_KEY")
    if not key:
        die("set COMPANIES_HOUSE_API_KEY (free key: https://developer.company-information.service.gov.uk/)")
    num = a.number.upper().zfill(8) if a.number.isdigit() else a.number.upper()
    try:
        p = ch_get(f"/company/{num}", key)
        officers = ch_get(f"/company/{num}/officers?items_per_page=50", key)
    except urllib.error.HTTPError as e:
        die(f"Companies House API: HTTP {e.code} ({'not found' if e.code == 404 else 'check API key'})")
    slug = a.company or find_slug_by_number(num) or slugify(p.get("company_name", num))
    c = load_company(slug, required=False) or {"_slug": slug, "done": []}
    c["_slug"] = slug
    acc = p.get("accounts", {})
    ard = acc.get("accounting_reference_date", {})
    cs = p.get("confirmation_statement", {})
    c.update({
        "name": p.get("company_name"),
        "number": num,
        "incorporation_date": p.get("date_of_creation"),
        "company_status": p.get("company_status"),
        "company_type": p.get("type"),
        "sic_codes": p.get("sic_codes", []),
        "registered_office": p.get("registered_office_address", {}),
    })
    if ard:
        c["ard"] = f"{int(ard['month']):02d}-{int(ard['day']):02d}"
    if acc.get("last_accounts", {}).get("made_up_to"):
        c["last_accounts_made_up_to"] = acc["last_accounts"]["made_up_to"]
    c["ch_accounts"] = {"next_made_up_to": acc.get("next_made_up_to"), "next_due": acc.get("next_due"),
                        "overdue": acc.get("overdue")}
    c["ch_confirmation_statement"] = {"next_made_up_to": cs.get("next_made_up_to"), "next_due": cs.get("next_due"),
                                      "last_made_up_to": cs.get("last_made_up_to"), "overdue": cs.get("overdue")}
    if cs.get("last_made_up_to"):
        c["last_cs_made_up_to"] = cs["last_made_up_to"]
    c["directors"] = [o["name"] for o in officers.get("items", [])
                      if o.get("officer_role") == "director" and not o.get("resigned_on")]
    c["ch_synced_at"] = TODAY.isoformat()
    c.setdefault("tracking_since", TODAY.isoformat())
    for k, v in (("vat_registered", False), ("paye_registered", False), ("director_self_assessment", True),
                 ("monthly_bookkeeping_reminder", True), ("bookkeeping_day", 7), ("associated_companies", 0)):
        c.setdefault(k, v)
    save_company(c)
    if a.activate or config().get("active") in (None, slug):
        cfg = config(); cfg["active"] = slug; save_config(cfg)
    print(json.dumps({k: c.get(k) for k in ("name", "number", "incorporation_date", "company_status", "ard",
                                            "last_accounts_made_up_to", "ch_accounts", "ch_confirmation_statement",
                                            "directors")}, indent=2))
    if acc.get("overdue") or cs.get("overdue"):
        print("\n!! Companies House shows an OVERDUE filing. Deal with it immediately.")


# --------------------------------------------------------------- deadlines
LINKS = {
    "accounts": "https://www.gov.uk/file-your-company-annual-accounts",
    "cs": "https://www.gov.uk/file-your-confirmation-statement-with-companies-house",
    "ct600": "https://www.gov.uk/company-tax-returns",
    "ctpay": "https://www.gov.uk/pay-corporation-tax",
    "vat": "https://www.gov.uk/submit-vat-return",
    "paye": "https://www.gov.uk/pay-paye-tax",
    "sa": "https://www.gov.uk/self-assessment-tax-returns/deadlines",
    "idv": "https://www.gov.uk/guidance/verifying-your-identity-for-companies-house",
    "ctreg": "https://www.gov.uk/limited-company-formation/set-up-your-company-for-corporation-tax",
    "p11d": "https://www.gov.uk/employer-reporting-expenses-benefits",
    "mtd": "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax",
}


def ev(eid, date, title, cat, authority, desc="", penalty="", link=""):
    return {"id": eid, "date": date.isoformat(), "title": title, "category": cat, "authority": authority,
            "description": desc, "penalty": penalty, "link": link}


def accounting_periods(c: dict, horizon: D):
    """Yield (start, end, is_first) for company accounting periods (periods of account)."""
    inc = parse_date(c["incorporation_date"])
    mm, dd = (int(x) for x in c.get("ard", default_ard(inc)).split("-"))

    def ard_in(year):
        return D(year, mm, min(dd, calendar.monthrange(year, mm)[1]))

    last = parse_date(c.get("last_accounts_made_up_to"))
    if last:
        start, first = last + dt.timedelta(days=1), False
    else:
        # first period: ends on the first ARD at least ~6 months and at most 18 months after incorporation
        end = ard_in(inc.year)
        while end <= add_months(inc, 6, False):
            end = ard_in(end.year + 1)
        start, first = inc, True
        yield start, end, first
        start, first = end + dt.timedelta(days=1), False
    while start <= horizon:
        end = ard_in(start.year)
        if end < start:
            end = ard_in(start.year + 1)
        yield start, end, first
        start = end + dt.timedelta(days=1)


def build_events(c: dict, frm: D, to: D) -> list[dict]:
    out: list[dict] = []
    inc = parse_date(c["incorporation_date"])
    horizon = to + dt.timedelta(days=400)
    ch_acc = c.get("ch_accounts") or {}
    ch_next_mut = parse_date(ch_acc.get("next_made_up_to"))
    ch_next_due = parse_date(ch_acc.get("next_due"))

    # --- annual accounts, CT600, CT payment
    for start, end, first in accounting_periods(c, horizon):
        if (end - start).days > 366 + 184:
            break
        if first and (end - start).days > 366:
            acc_due = max(add_months(inc, 21, False), add_months(end, 3))
        else:
            acc_due = add_months(end, 9)
        if ch_next_mut and ch_next_due and end == ch_next_mut:
            acc_due = ch_next_due
        label = f"{start:%d %b %Y} – {end:%d %b %Y}"
        out.append(ev(f"accounts-{end}", acc_due, f"File annual accounts at Companies House (period {label})",
                      "accounts", "Companies House",
                      "Prepare statutory accounts (micro-entity FRS 105 / small FRS 102 1A), approve by the board, "
                      "sign and file. Use /uk-company:accounts.",
                      "£150 up to 1 month late, rising to £1,500 (doubled if late two years running).",
                      LINKS["accounts"]))
        # CT accounting periods: max 12 months each
        ct_periods = []
        s = start
        while s <= end:
            e = min(add_months(s, 12, False) - dt.timedelta(days=1), end)
            ct_periods.append((s, e))
            s = e + dt.timedelta(days=1)
        file_due = add_months(end, 12, False)
        for i, (s, e) in enumerate(ct_periods):
            sfx = f" (CT period {i + 1}/{len(ct_periods)})" if len(ct_periods) > 1 else ""
            out.append(ev(f"ctpay-{e}", add_months(e, 9, False) + dt.timedelta(days=1),
                          f"Pay Corporation Tax for period ending {e:%d %b %Y}{sfx}", "corporation_tax", "HMRC",
                          "Due 9 months + 1 day after the CT period end (companies with profits > £1.5m pay in "
                          "quarterly instalments instead). Reference: 17-character CT payment reference.",
                          "Late payment interest runs from the due date.", LINKS["ctpay"]))
            out.append(ev(f"ct600-{e}", file_due,
                          f"File Company Tax Return CT600 for period ending {e:%d %b %Y}{sfx}", "corporation_tax",
                          "HMRC", "CT600 + iXBRL accounts + tax computation via HMRC-recognised software. "
                          "Use /uk-company:corporation-tax.",
                          "£100 at day 1, +£100 at 3 months, then 10% of unpaid tax at 6 and 12 months.",
                          LINKS["ct600"]))

    # --- register for corporation tax
    ts = parse_date(c.get("trading_start")) or inc
    if (TODAY - ts).days < 200 and not c.get("ct_registered"):
        out.append(ev(f"ctreg-{ts}", add_months(ts, 3, False), "Register for Corporation Tax (within 3 months of starting to trade)",
                      "corporation_tax", "HMRC", "Needs the company UTR (posted to the registered office).",
                      "Penalty possible if not registered.", LINKS["ctreg"]))

    # --- confirmation statement
    ch_cs = c.get("ch_confirmation_statement") or {}
    last_cs = parse_date(c.get("last_cs_made_up_to"))
    review = add_months(last_cs, 12, False) if last_cs else add_months(inc, 12, False)
    while review <= horizon:
        due = review + dt.timedelta(days=14)
        if parse_date(ch_cs.get("next_made_up_to")) == review and ch_cs.get("next_due"):
            due = parse_date(ch_cs["next_due"])
        out.append(ev(f"cs-{review}", due, f"File Confirmation Statement (review date {review:%d %b %Y})",
                      "companies_house", "Companies House",
                      "Confirm officers, PSCs, shareholders, SIC codes, registered office and registered email. "
                      "Since Nov 2025 directors/PSCs must have verified their identity (GOV.UK One Login) to file. "
                      "Fee payable online (check current fee on gov.uk).",
                      "Failure is a criminal offence; the company can be struck off.", LINKS["cs"]))
        if not c.get("directors_idv_verified"):
            out.append(ev(f"idv-{review}", due, "Make sure every director & PSC has verified identity at Companies House",
                          "companies_house", "Companies House",
                          "Verify via GOV.UK One Login, then give the personal code to the company. Required before/with "
                          "the confirmation statement. Mark done with: ukco.py profile --set directors_idv_verified=true",
                          "Directors acting without verification commit an offence.", LINKS["idv"]))
            break
        review = add_months(review, 12, False)

    # --- VAT
    if c.get("vat_registered"):
        freq = (c.get("vat_frequency") or "quarterly").lower()
        if freq == "monthly":
            ends = [month_end(y, m) for y in range(frm.year - 1, to.year + 1) for m in range(1, 13)]
        elif freq == "annual":
            mm, dd = (int(x) for x in (c.get("vat_annual_year_end") or "03-31").split("-"))
            ends = [D(y, mm, min(dd, calendar.monthrange(y, mm)[1])) for y in range(frm.year - 1, to.year + 2)]
        else:
            first_m = {1: 3, 2: 4, 3: 5}[int(c.get("vat_stagger") or 1)]
            months = [((first_m - 1 + 3 * k) % 12) + 1 for k in range(4)]
            ends = [month_end(y, m) for y in range(frm.year - 1, to.year + 2) for m in sorted(months)]
        for e in ends:
            due = add_months(e, 2, True) if freq == "annual" else add_months(e, 1, True) + dt.timedelta(days=7)
            out.append(ev(f"vat-{e}", due, f"Submit VAT return & pay VAT (period ending {e:%d %b %Y})", "vat", "HMRC",
                          "Submit through Making Tax Digital compatible (or bridging) software. Direct debit is "
                          "collected 3 working days after the due date. Use /uk-company:vat.",
                          "Points-based late submission penalties; late payment penalties from day 16 + interest.",
                          LINKS["vat"]))

    # --- PAYE
    if c.get("paye_registered"):
        for y in range(frm.year - 1, to.year + 2):
            for m in range(1, 13):
                pay = D(y, m, 22)
                if c.get("paye_quarterly") and m not in (1, 4, 7, 10):
                    continue
                per = "quarter" if c.get("paye_quarterly") else "tax month"
                out.append(ev(f"payepay-{pay}", pay, f"Pay PAYE/NIC to HMRC (for {per} ending 5 {D(y, m, 5):%b %Y})",
                              "payroll", "HMRC", "22nd if paying electronically (19th by cheque). If no employees "
                              "were paid this month, send an EPS by the 19th instead.",
                              "Late payment penalties and interest.", LINKS["paye"]))
                if c.get("pay_day"):
                    pd = D(y, m, min(int(c["pay_day"]), calendar.monthrange(y, m)[1]))
                    out.append(ev(f"fps-{pd}", pd, "Run payroll and send FPS on or before payday", "payroll", "HMRC",
                                  "Full Payment Submission via payroll software (e.g. HMRC Basic PAYE Tools). "
                                  "Use /uk-company:payroll.", "Late filing penalties £100–£400/month.",
                                  LINKS["paye"]))
            out.append(ev(f"p60-{y}", D(y, 5, 31), "Give P60s to all employees/directors", "payroll", "HMRC",
                          "After the final FPS of the tax year (by 19 April).", "", LINKS["paye"]))
            out.append(ev(f"p11d-{y}", D(y, 7, 6), "Submit P11D / P11D(b) for benefits in kind (if any)", "payroll",
                          "HMRC", "Skip if no BIKs or all payrolled. Director's loan > £10k interest-free is a BIK.",
                          "£100 per 50 employees per month late.", LINKS["p11d"]))
            out.append(ev(f"class1a-{y}", D(y, 7, 22), "Pay Class 1A NIC on benefits in kind (if any)", "payroll",
                          "HMRC", "", "", LINKS["p11d"]))
            out.append(ev(f"ea-{y}", D(y, 4, 19), "Claim Employment Allowance for the new tax year via EPS (if eligible)",
                          "payroll", "HMRC", "Not available if a director is the only employee paid above the "
                          "secondary threshold.", "", LINKS["paye"]))

    # --- Directors' self assessment & MTD ITSA
    if c.get("director_self_assessment", True):
        for y in range(frm.year - 1, to.year + 2):
            out.append(ev(f"sa-{y}", D(y, 1, 31),
                          f"Directors: file Self Assessment {y-2}-{str(y-1)[-2:]} and pay balancing payment + 1st payment on account",
                          "personal_tax", "HMRC", "Dividends above the £500 allowance must be declared. "
                          "Use /uk-company:director-tax.", "£100 immediately, then daily penalties after 3 months.",
                          LINKS["sa"]))
            out.append(ev(f"poa2-{y}", D(y, 7, 31), "Directors: 2nd Self Assessment payment on account", "personal_tax",
                          "HMRC", "", "Interest on late payment.", LINKS["sa"]))
            out.append(ev(f"sareg-{y}", D(y, 10, 5), "Register for Self Assessment if newly required for last tax year",
                          "personal_tax", "HMRC", "Only if a director/shareholder is not already registered.", "",
                          LINKS["sa"]))
    if c.get("mtd_itsa"):
        for y in range(frm.year - 1, to.year + 2):
            for (m, d_, lab) in ((8, 7, "Q1 (6 Apr–5 Jul)"), (11, 7, "Q2 (6 Jul–5 Oct)"), (2, 7, "Q3 (6 Oct–5 Jan)"),
                                 (5, 7, "Q4 (6 Jan–5 Apr)")):
                out.append(ev(f"mtd-{y}-{m}", D(y, m, d_), f"MTD for Income Tax quarterly update {lab}",
                              "personal_tax", "HMRC", "Only for directors with self-employment/property income "
                              "above the MTD threshold.", "", LINKS["mtd"]))

    # --- Bookkeeping & internal reminders
    if c.get("monthly_bookkeeping_reminder", True):
        bd = int(c.get("bookkeeping_day") or 7)
        for y in range(frm.year - 1, to.year + 2):
            for m in range(1, 13):
                d0 = D(y, m, min(bd, calendar.monthrange(y, m)[1]))
                out.append(ev(f"books-{d0:%Y-%m}", d0, "Monthly bookkeeping: import bank statement, categorise, save receipts",
                              "bookkeeping", "Internal", "Use /uk-company:bookkeeping. Keep records for 6 years.", "", ""))
    if c.get("pension_redeclaration_due"):
        d0 = parse_date(c["pension_redeclaration_due"])
        out.append(ev(f"pension-{d0}", d0, "Workplace pension re-declaration of compliance (The Pensions Regulator)",
                      "payroll", "The Pensions Regulator", "Every 3 years from staging date.", "Fines possible.", ""))

    done = set(c.get("done", []))
    # routine recurring items dated before tracking started are assumed handled
    tracked = parse_date(c.get("tracking_since"))
    routine = {"vat", "payroll", "personal_tax", "bookkeeping"}
    res = []
    for e in out:
        d0 = parse_date(e["date"])
        if tracked and d0 < tracked and e["category"] in routine:
            continue
        # statutory filings (accounts, CT, confirmation statement) stay visible until marked done
        if (frm <= d0 or e["category"] not in routine) and d0 <= to and e["id"] not in done:
            e["days_left"] = (d0 - TODAY).days
            res.append(e)
    # de-dup by id
    seen, uniq = set(), []
    for e in sorted(res, key=lambda x: (x["date"], x["category"])):
        if e["id"] not in seen:
            seen.add(e["id"]); uniq.append(e)
    return uniq


def window(a) -> tuple[D, D]:
    frm = parse_date(a.since) if getattr(a, "since", None) else TODAY - dt.timedelta(days=getattr(a, "overdue_days", 120))
    to = TODAY + dt.timedelta(days=a.days)
    return frm, to


def filter_cats(events, a):
    if getattr(a, "category", None):
        cats = set(a.category.split(","))
        events = [e for e in events if e["category"] in cats]
    if getattr(a, "no_bookkeeping", False):
        events = [e for e in events if e["category"] != "bookkeeping"]
    return events


def cmd_deadlines(a):
    c = load_company(a.company)
    events = filter_cats(build_events(c, *window(a)), a)
    if a.json:
        print(json.dumps(events, indent=2)); return
    print(f"{c['name']} ({c.get('number', 'no number')}) — today {TODAY:%d %b %Y}\n")
    if not events:
        print("No open deadlines in this window."); return
    for e in events:
        dl = e["days_left"]
        flag = "OVERDUE " if dl < 0 else ("URGENT  " if dl <= 14 else ("soon    " if dl <= 45 else "        "))
        print(f"{flag}{e['date']}  ({dl:+4d}d)  [{e['authority']}] {e['title']}")
        if a.verbose:
            if e["description"]: print(f"{'':30}{e['description']}")
            if e["penalty"]: print(f"{'':30}Penalty: {e['penalty']}")
            print(f"{'':30}id: {e['id']}")
    print("\nMark one done: ukco.py done <id>   (ids shown with -v)")


def cmd_done(a):
    c = load_company(a.company)
    c.setdefault("done", [])
    for i in a.ids:
        if i not in c["done"]:
            c["done"].append(i)
    if a.undo:
        c["done"] = [x for x in c["done"] if x not in a.ids]
    save_company(c)
    print(("unmarked: " if a.undo else "marked done: ") + ", ".join(a.ids))


# --------------------------------------------------------------- calendar
def ics_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def ics_fold(line: str) -> str:
    b = line.encode()
    if len(b) <= 75:
        return line
    parts, cur = [], b""
    for ch in line:
        e = ch.encode()
        if len(cur) + len(e) > (75 if not parts else 74):
            parts.append(cur.decode()); cur = b""
        cur += e
    parts.append(cur.decode())
    return "\r\n ".join(parts)


def cmd_ics(a):
    c = load_company(a.company)
    events = filter_cats(build_events(c, TODAY - dt.timedelta(days=30), TODAY + dt.timedelta(days=a.days)), a)
    alarms = [int(x) for x in a.alarms.split(",") if x.strip()]
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ukco//UK Company Compliance//EN", "CALSCALE:GREGORIAN",
         "METHOD:PUBLISH", f"X-WR-CALNAME:{ics_escape(c['name'])} – UK compliance", "X-WR-TIMEZONE:Europe/London"]
    for e in events:
        d0 = parse_date(e["date"])
        uid = hashlib.sha1(f"{c.get('number') or c['_slug']}:{e['id']}".encode()).hexdigest() + "@ukco"
        desc = "\n".join(x for x in (e["description"], f"Penalty: {e['penalty']}" if e["penalty"] else "",
                                      e["link"], f"ukco id: {e['id']}") if x)
        L += ["BEGIN:VEVENT", f"UID:{uid}", f"DTSTAMP:{now}", f"DTSTART;VALUE=DATE:{d0:%Y%m%d}",
              f"DTEND;VALUE=DATE:{d0 + dt.timedelta(days=1):%Y%m%d}",
              f"SUMMARY:{ics_escape('[' + c['name'] + '] ' + e['title'])}", f"DESCRIPTION:{ics_escape(desc)}",
              f"CATEGORIES:{ics_escape(e['category'])}", "TRANSP:TRANSPARENT"]
        if e["link"]:
            L.append(f"URL:{e['link']}")
        for n in ([0] if e["category"] == "bookkeeping" else alarms):
            L += ["BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:{ics_escape(e['title'])}",
                  f"TRIGGER:-P{n}D" if n else "TRIGGER:PT9H", "END:VALARM"]
        L.append("END:VEVENT")
    L.append("END:VCALENDAR")
    out = Path(a.out or (company_dir(c["_slug"]) / f"{c['_slug']}-deadlines.ics")).expanduser()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\r\n".join(ics_fold(x) for x in L) + "\r\n", encoding="utf-8")
    print(f"wrote {len(events)} events -> {out}")


# ------------------------------------------------------------ calculators
def corporation_tax(profit: float, period_days: int = 365, associates: int = 0, augmented: float | None = None):
    ct = RATES["corporation_tax"]
    if profit <= 0:
        return {"taxable_profit": profit, "tax": 0.0, "effective_rate": 0.0, "band": "loss"}
    f = period_days / 365 / (associates + 1)
    lower, upper = ct["lower_limit"] * f, ct["upper_limit"] * f
    A = augmented if augmented is not None else profit
    if A <= lower:
        tax, band = profit * ct["small_profits_rate"], "small profits rate 19%"
    elif A >= upper:
        tax, band = profit * ct["main_rate"], "main rate 25%"
    else:
        mr = (upper - A) * (profit / A) * ct["marginal_relief_fraction"]
        tax, band = profit * ct["main_rate"] - mr, "main rate with marginal relief (26.5% marginal)"
    return {"taxable_profit": round(profit, 2), "tax": round(tax, 2), "effective_rate": round(tax / profit, 4),
            "band": band, "lower_limit": round(lower, 2), "upper_limit": round(upper, 2)}


def personal_tax(salary: float, dividends: float, other: float = 0.0, year: str | None = None) -> dict:
    """England/Wales/NI income tax on non-savings income + dividends, and employee NIC on salary."""
    r = year_rates(year)
    ns = salary + other
    total = ns + dividends
    pa = r["personal_allowance"]
    if total > r["pa_taper_threshold"]:
        pa = max(0.0, pa - (total - r["pa_taper_threshold"]) / 2)
    t_ns = max(0.0, ns - pa)
    t_div = max(0.0, dividends - max(0.0, pa - ns))
    brb, add_thr = r["basic_rate_band"], r["additional_rate_threshold"]
    bands = [(0, brb, "basic"), (brb, add_thr, "higher"), (add_thr, float("inf"), "additional")]

    def slice_tax(start, amount, rates):
        tax, pos, rem = 0.0, start, amount
        for lo, hi, name in bands:
            if rem <= 0: break
            if pos >= hi: continue
            take = min(rem, hi - max(pos, lo))
            tax += take * rates[name]; pos += take; rem -= take
        return tax

    it_ns = slice_tax(0, t_ns, r["income_tax"])
    allowance = min(r["dividend_allowance"], t_div)
    it_div = slice_tax(t_ns + allowance, t_div - allowance, r["dividend_tax"])
    n = r["employee_nic"]
    ee_nic = max(0.0, min(salary, n["upper_earnings_limit"]) - n["primary_threshold"]) * n["main_rate"] + \
        max(0.0, salary - n["upper_earnings_limit"]) * n["upper_rate"]
    return {"personal_allowance": round(pa, 2), "income_tax_on_salary_other": round(it_ns, 2),
            "dividend_tax": round(it_div, 2), "employee_nic": round(ee_nic, 2),
            "total": round(it_ns + it_div + ee_nic, 2)}


def employer_nic(salary: float, year=None) -> float:
    e = year_rates(year)["employer_nic"]
    return max(0.0, salary - e["secondary_threshold"]) * e["rate"]


def cmd_ct(a):
    res = corporation_tax(a.profit, a.period_days, a.associates)
    print(json.dumps(res, indent=2) if a.json else
          f"Taxable profit {gbp(res['taxable_profit'])} -> CT {gbp(res['tax'])} "
          f"({res['effective_rate']*100:.2f}%, {res['band']})")


def cmd_personal(a):
    res = personal_tax(a.salary, a.dividends, a.other, a.year)
    print(json.dumps(res, indent=2))


def plan(profit, salary, n, ea, associates, other, year, retain=0.0):
    er = employer_nic(salary, year)
    ea_amt = year_rates(year)["employer_nic"]["employment_allowance"] if ea else 0
    er_total = max(0.0, er * n - ea_amt)
    taxable = profit - n * salary - er_total
    if taxable < -0.005:
        return None  # salary + employer NIC would exceed profit
    ct = corporation_tax(taxable, 365, associates)["tax"] if taxable > 0 else 0.0
    distributable = max(0.0, taxable - ct - retain)
    div = distributable / n
    pt = personal_tax(salary, div, other, year)
    take = salary + div - pt["total"]
    return {"salary_each": round(salary, 2), "dividend_each": round(div, 2), "employer_nic_total": round(er_total, 2),
            "corporation_tax": round(ct, 2), "personal_tax_each": pt, "take_home_each": round(take, 2),
            "total_tax_all": round(ct + er_total + n * pt["total"], 2)}


def cmd_salary_dividend(a):
    year = a.year
    r = year_rates(year)
    cands = {"zero salary": 0.0, "secondary threshold": r["employer_nic"]["secondary_threshold"],
             "lower earnings limit": r["lower_earnings_limit"], "personal allowance": r["personal_allowance"]}
    rows = {k: plan(a.profit, v, a.directors, a.employment_allowance, a.associates, a.other, year, a.retain)
            for k, v in cands.items()}
    rows = {k: v for k, v in rows.items() if v}
    tries = (plan(a.profit, s, a.directors, a.employment_allowance, a.associates, a.other, year, a.retain)
             for s in range(0, int(min(a.profit / max(a.directors, 1), 150000)) + 1, 10))
    best = max((t for t in tries if t), key=lambda x: x["take_home_each"])
    rows["optimal (search)"] = best
    if a.json:
        print(json.dumps(rows, indent=2)); return
    print(f"Profit before director pay {gbp(a.profit)}, {a.directors} director-shareholder(s), "
          f"EA={'yes' if a.employment_allowance else 'no'}, other income each {gbp(a.other)}, retain {gbp(a.retain)}\n")
    print(f"{'strategy':24}{'salary':>12}{'dividend':>12}{'CT':>11}{'erNIC':>10}{'pers.tax':>11}{'take-home':>12}")
    for k, v in rows.items():
        print(f"{k:24}{gbp(v['salary_each']):>12}{gbp(v['dividend_each']):>12}{gbp(v['corporation_tax']):>11}"
              f"{gbp(v['employer_nic_total']):>10}{gbp(v['personal_tax_each']['total']):>11}{gbp(v['take_home_each']):>12}")
    print("\nAssumes all post-tax profit (less --retain) paid as dividends, England/Wales/NI rates, no student loan / "
          "pension. Salary must be paid through PAYE (RTI). Dividends need distributable reserves.")


def cmd_vat_calc(a):
    v = RATES["vat"]
    if a.flat_rate:
        turnover_gross = a.sales_net * (1 + v["standard_rate"])
        due = turnover_gross * a.flat_rate / 100
        lct = a.goods_costs < max(turnover_gross * 0.02, 0) or a.goods_costs < 1000 / 4 * (a.months / 3)
        print(json.dumps({"scheme": "flat rate", "gross_turnover": round(turnover_gross, 2), "vat_due": round(due, 2),
                          "vat_charged": round(a.sales_net * v["standard_rate"], 2),
                          "limited_cost_trader_test_fails": bool(lct),
                          "note": "If limited cost trader, use 16.5%."}, indent=2))
        return
    out_vat = a.sales_net * v["standard_rate"] if a.output_vat is None else a.output_vat
    in_vat = a.input_vat
    print(json.dumps({"box1": round(out_vat, 2), "box2": 0, "box3": round(out_vat, 2), "box4": round(in_vat, 2),
                      "box5": round(out_vat - in_vat, 2), "box6": round(a.sales_net), "box7": round(a.purchases_net),
                      "box8": 0, "box9": 0}, indent=2))


def cmd_rates(a):
    print(json.dumps({"tax_year": a.year or tax_year_of(TODAY), **year_rates(a.year),
                      "corporation_tax": RATES["corporation_tax"], "vat": RATES["vat"],
                      "verify": RATES["_verify"]}, indent=2))


# ---------------------------------------------------------------- ledger
LEDGER_FIELDS = ["id", "date", "description", "amount", "category", "vat", "notes", "source"]
CATEGORIES = {
    # income
    "sales": ("income", "Turnover"), "other_income": ("income", "Other income"),
    "interest_income": ("income", "Interest received (taxable)"),
    # allowable expenses
    "cost_of_sales": ("expense", "Cost of sales"), "subcontractors": ("expense", "Subcontractors"),
    "salaries": ("expense", "Net wages/salaries paid"), "paye_nic": ("expense", "PAYE/NIC paid to HMRC"),
    "employer_pension": ("expense", "Employer pension contributions"), "rent": ("expense", "Rent & rates"),
    "utilities": ("expense", "Utilities"), "phone_internet": ("expense", "Phone & internet"),
    "software": ("expense", "Software & subscriptions"), "office": ("expense", "Office costs & stationery"),
    "travel": ("expense", "Travel"), "mileage": ("expense", "Mileage allowance (approved rates)"),
    "subsistence": ("expense", "Subsistence (business travel)"), "advertising": ("expense", "Advertising & marketing"),
    "professional_fees": ("expense", "Legal & professional fees"), "bank_charges": ("expense", "Bank charges"),
    "insurance": ("expense", "Insurance"), "training": ("expense", "Training"),
    "equipment_small": ("expense", "Small equipment"), "repairs": ("expense", "Repairs & maintenance"),
    "use_of_home": ("expense", "Use of home (£6/week or agreed rent)"), "interest_paid": ("expense", "Interest paid"),
    "staff_welfare": ("expense", "Staff welfare / annual party (≤£150pp)"), "sundry": ("expense", "Sundry"),
    "companies_house_fees": ("expense", "Companies House fees"),
    # disallowable for CT (still P&L expenses)
    "entertainment": ("disallowable", "Client entertainment (not deductible)"),
    "fines": ("disallowable", "Fines & penalties (not deductible)"),
    "depreciation": ("disallowable", "Depreciation (add back; claim capital allowances)"),
    "donations": ("disallowable", "Non-charity donations"),
    # balance sheet / non-P&L
    "capex": ("capital", "Fixed assets (capital allowances / AIA)"),
    "dividends_paid": ("equity", "Dividends paid"), "share_capital": ("equity", "Share capital introduced"),
    "director_loan": ("dla", "Director's loan account (+ director lends / − director withdraws)"),
    "vat_payment": ("tax", "VAT paid to / refunded by HMRC"), "ct_payment": ("tax", "Corporation tax paid"),
    "loan": ("liability", "Loan received / repaid"), "transfer": ("transfer", "Transfer between own accounts"),
    "uncategorised": ("unknown", "Needs categorising"),
}


def ledger_path(c) -> Path:
    return company_dir(c["_slug"]) / "ledger.csv"


def rules_path(c) -> Path:
    return company_dir(c["_slug"]) / "rules.json"


def read_ledger(c) -> list[dict]:
    p = ledger_path(c)
    if not p.exists():
        return []
    with p.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write_ledger(c, rows):
    p = ledger_path(c)
    p.parent.mkdir(parents=True, exist_ok=True)
    rows.sort(key=lambda r: (r["date"], r["id"]))
    with p.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=LEDGER_FIELDS)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in LEDGER_FIELDS})


def parse_amount(s: str) -> float:
    s = (s or "").strip().replace("£", "").replace(",", "")
    if not s:
        return 0.0
    neg = s.startswith("(") and s.endswith(")")
    v = float(s.strip("()"))
    return -v if neg else v


def parse_any_date(s: str, fmt: str | None) -> D:
    s = s.strip()
    for f in [fmt] if fmt else ["%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d %b %Y", "%d/%m/%y", "%d %B %Y", "%d.%m.%Y",
                                 "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S"]:
        try:
            return dt.datetime.strptime(s, f).date()
        except ValueError:
            continue
    die(f"cannot parse date '{s}' (use --date-format)")


def find_col(headers, *cands):
    low = {h.lower().strip(): h for h in headers}
    for c in cands:
        for h_low, h in low.items():
            if c == h_low or c in h_low:
                return h
    return None


def apply_rules(c, rows) -> int:
    rp = rules_path(c)
    rules = json.loads(rp.read_text()) if rp.exists() else []
    n = 0
    for r in rows:
        if r.get("category") not in ("", "uncategorised", None):
            continue
        for rule in rules:
            if re.search(rule["pattern"], r["description"], re.I):
                amt = float(r["amount"])
                if rule.get("sign") == "in" and amt < 0 or rule.get("sign") == "out" and amt > 0:
                    continue
                r["category"] = rule["category"]
                if rule.get("vat_rate") is not None and not r.get("vat"):
                    rate = float(rule["vat_rate"])
                    r["vat"] = f"{abs(amt) * rate / (1 + rate):.2f}"
                n += 1
                break
    return n


def cmd_ledger(a):
    c = load_company(a.company)
    rows = read_ledger(c)
    if a.action == "import":
        with open(a.file, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            hdr = reader.fieldnames or []
            dcol = a.date_col or find_col(hdr, "date", "transaction date", "posted")
            desc = a.desc_col or find_col(hdr, "description", "details", "narrative", "reference", "name", "payee", "memo")
            amt = a.amount_col or find_col(hdr, "amount", "value")
            inc = a.in_col or find_col(hdr, "paid in", "money in", "credit", "in")
            outc = a.out_col or find_col(hdr, "paid out", "money out", "debit", "out")
            if not dcol or not desc or not (amt or (inc and outc)):
                die(f"could not detect columns in {hdr}; pass --date-col/--desc-col/--amount-col or --in-col/--out-col")
            existing = {r["id"] for r in rows}
            added = 0
            for raw in reader:
                if not (raw.get(dcol) or "").strip():
                    continue
                d0 = parse_any_date(raw[dcol], a.date_format)
                v = parse_amount(raw[amt]) if amt else parse_amount(raw.get(inc)) - parse_amount(raw.get(outc))
                if a.invert:
                    v = -v
                text = (raw.get(desc) or "").strip()
                rid = hashlib.sha1(f"{d0}|{text}|{v:.2f}|{a.account}".encode()).hexdigest()[:10]
                if rid in existing:
                    continue
                existing.add(rid)
                rows.append({"id": rid, "date": d0.isoformat(), "description": text, "amount": f"{v:.2f}",
                             "category": "uncategorised", "vat": "", "notes": "", "source": a.account})
                added += 1
            n = apply_rules(c, rows)
            write_ledger(c, rows)
            print(f"imported {added} new transactions ({n} auto-categorised by rules). Ledger: {ledger_path(c)}")
    elif a.action == "add":
        d0 = parse_date(a.date) or TODAY
        rid = hashlib.sha1(f"{d0}|{a.description}|{a.amount}|manual|{len(rows)}".encode()).hexdigest()[:10]
        if a.category not in CATEGORIES:
            die(f"unknown category. Choose from: {', '.join(CATEGORIES)}")
        rows.append({"id": rid, "date": d0.isoformat(), "description": a.description, "amount": f"{a.amount:.2f}",
                     "category": a.category, "vat": f"{a.vat:.2f}" if a.vat else "", "notes": a.notes or "",
                     "source": "manual"})
        write_ledger(c, rows)
        print(f"added {rid}")
    elif a.action == "list":
        sel = [r for r in rows if not a.uncategorised or r["category"] in ("", "uncategorised")]
        if a.from_:
            sel = [r for r in sel if r["date"] >= a.from_]
        if a.to:
            sel = [r for r in sel if r["date"] <= a.to]
        if a.json:
            print(json.dumps(sel[-a.limit:], indent=2)); return
        for r in sel[-a.limit:]:
            print(f"{r['id']}  {r['date']}  {float(r['amount']):>11,.2f}  {r['category']:18} {r['description'][:60]}")
        print(f"\n{len(sel)} rows")
    elif a.action == "set":
        # a.items: "id=category[:vat]" ...
        idx = {r["id"]: r for r in rows}
        for item in a.items:
            rid, _, rest = item.partition("=")
            cat, _, vat = rest.partition(":")
            if rid not in idx:
                die(f"no row {rid}")
            if cat not in CATEGORIES:
                die(f"unknown category '{cat}'. Choose from: {', '.join(CATEGORIES)}")
            idx[rid]["category"] = cat
            if vat:
                idx[rid]["vat"] = vat
        write_ledger(c, rows)
        print(f"updated {len(a.items)} rows")
    elif a.action == "rule":
        rp = rules_path(c)
        rules = json.loads(rp.read_text()) if rp.exists() else []
        if a.pattern:
            if a.category not in CATEGORIES:
                die(f"unknown category. Choose from: {', '.join(CATEGORIES)}")
            rules.append({"pattern": a.pattern, "category": a.category, "sign": a.sign,
                          "vat_rate": a.vat_rate})
            rp.parent.mkdir(parents=True, exist_ok=True)
            rp.write_text(json.dumps(rules, indent=2))
            n = apply_rules(c, rows); write_ledger(c, rows)
            print(f"rule added; {n} rows categorised")
        else:
            print(json.dumps(rules, indent=2))
    elif a.action == "categories":
        for k, (kind, label) in CATEGORIES.items():
            print(f"{k:22} {kind:12} {label}")
    elif a.action == "report":
        ledger_report(c, rows, a)


def ledger_report(c, rows, a):
    frm, to = a.from_ or "0000", a.to or "9999"
    sel = [r for r in rows if frm <= r["date"] <= to]
    vat_reg = bool(c.get("vat_registered")) and (c.get("vat_scheme") or "standard") != "flat_rate"
    sums: dict[str, float] = {}
    out_vat = in_vat = box6 = box7 = 0.0
    for r in sel:
        amt = float(r["amount"])
        vat = float(r["vat"] or 0)
        cat = r["category"] or "uncategorised"
        kind = CATEGORIES.get(cat, ("unknown",))[0]
        net = amt - (vat if amt > 0 else -vat) if vat_reg else amt
        sums[cat] = sums.get(cat, 0.0) + net
        if vat_reg and kind in ("income",):
            out_vat += vat; box6 += net
        elif vat_reg and kind in ("expense", "disallowable", "capital") and cat not in ("salaries", "paye_nic", "employer_pension"):
            in_vat += vat; box7 += -net
    kinds = lambda k: {cat: v for cat, v in sums.items() if CATEGORIES.get(cat, ("unknown",))[0] == k}
    income, exp, dis, cap = kinds("income"), kinds("expense"), kinds("disallowable"), kinds("capital")
    turnover = sum(income.values())
    expenses = -sum(exp.values()) - sum(dis.values())
    profit = turnover - expenses
    addbacks = -sum(dis.values())
    capex = -sum(cap.values())
    taxable = profit + addbacks - max(0.0, capex)
    days = ((parse_date(a.to) or TODAY) - (parse_date(a.from_) or (parse_date(sel[0]["date"]) if sel else TODAY))).days + 1
    ct = corporation_tax(taxable, min(max(days, 1), 365), int(c.get("associated_companies") or 0))
    dla = sum(float(r["amount"]) for r in rows if r["category"] == "director_loan" and r["date"] <= to)
    divs = -sums.get("dividends_paid", 0.0)
    unc = [r for r in sel if r["category"] in ("", "uncategorised")]
    rep = {
        "period": {"from": a.from_, "to": a.to}, "vat_registered_net_figures": vat_reg,
        "income": {k: round(v, 2) for k, v in income.items()}, "turnover": round(turnover, 2),
        "expenses": {k: round(-v, 2) for k, v in {**exp, **dis}.items()}, "total_expenses": round(expenses, 2),
        "accounting_profit_cash_basis": round(profit, 2), "disallowable_addbacks": round(addbacks, 2),
        "capital_expenditure_AIA": round(capex, 2), "taxable_profit_estimate": round(taxable, 2),
        "corporation_tax_estimate": ct, "dividends_paid": round(divs, 2),
        "post_tax_profit_estimate": round(profit - ct["tax"], 2),
        "directors_loan_balance": round(dla, 2),
        "uncategorised_count": len(unc),
    }
    if vat_reg:
        rep["vat_boxes_estimate"] = {"box1": round(out_vat, 2), "box4": round(in_vat, 2),
                                     "box5": round(out_vat - in_vat, 2), "box6": round(box6), "box7": round(box7)}
    warnings = []
    if unc:
        warnings.append(f"{len(unc)} uncategorised transactions — figures incomplete.")
    if dla < 0:
        r = year_rates()
        warnings.append(f"Director's loan account overdrawn by {gbp(-dla)}: repay within 9 months of year end or "
                        f"s455 tax at {r['s455_rate']*100:.2f}% applies; over £10,000 is a benefit in kind.")
    if divs > max(0.0, profit - ct["tax"]) and divs > 0:
        warnings.append("Dividends exceed this period's post-tax profit — check distributable reserves "
                        "(brought-forward retained earnings) or they may be unlawful (treated as DLA).")
    if not c.get("vat_registered") and turnover > 0:
        warnings.append("Monitor rolling 12-month taxable turnover against the £90,000 VAT threshold.")
    rep["warnings"] = warnings
    rep["note"] = ("Cash-basis approximation from bank transactions. Statutory accounts need accruals "
                   "(debtors, creditors, prepayments, accruals, depreciation, closing bank balance check).")
    if a.json:
        print(json.dumps(rep, indent=2)); return
    print(f"P&L {a.from_ or 'start'} → {a.to or 'today'}  ({'net of VAT' if vat_reg else 'gross'})")
    for k, v in rep["income"].items(): print(f"  {CATEGORIES[k][1]:46}{gbp(v):>14}")
    print(f"  {'TURNOVER':46}{gbp(turnover):>14}")
    for k, v in rep["expenses"].items(): print(f"  {CATEGORIES.get(k, ('', k))[1]:46}{gbp(v):>14}")
    print(f"  {'TOTAL EXPENSES':46}{gbp(expenses):>14}")
    print(f"  {'PROFIT BEFORE TAX':46}{gbp(profit):>14}")
    print(f"  {'+ disallowable add-backs':46}{gbp(addbacks):>14}")
    print(f"  {'− capital allowances (AIA)':46}{gbp(-capex):>14}")
    print(f"  {'TAXABLE PROFIT (est.)':46}{gbp(taxable):>14}")
    print(f"  {'Corporation tax (est.) ' + ct.get('band', ''):46}{gbp(ct['tax']):>14}")
    print(f"  {'Dividends paid':46}{gbp(divs):>14}")
    print(f"  {'Director loan balance (+ owed to director)':46}{gbp(dla):>14}")
    if vat_reg:
        print("  VAT (est.): " + ", ".join(f"{k}={v}" for k, v in rep["vat_boxes_estimate"].items()))
    for w in warnings: print(f"  ! {w}")



# ---------------------------------------------------------------- config
def cmd_config(a):
    cfg = config()
    for kv in a.set or []:
        k, _, v = kv.partition("=")
        k, v = k.strip(), v.strip()
        if k == "notify_email":
            # One address or several separated by commas; every one gets each email.
            addrs = [x.strip() for x in re.split(r"[,;\s]+", v) if x.strip()]
            bad = [x for x in addrs if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", x)]
            if bad:
                sys.exit(f"ukco: not an email address: {', '.join(bad)}")
            v = ", ".join(dict.fromkeys(addrs))
        cfg[k] = v
    if a.set:
        save_config(cfg)
    print(json.dumps(cfg, indent=2))


# ------------------------------------------------------------ rates set
def _rate_targets() -> list[Path]:
    """Files a rate change is written to: the local override plus the plugin source, if known."""
    targets = [LOCAL_RATES]
    src = config().get("plugin_source_dir")
    if src and (Path(src).expanduser() / "data" / "rates.json").exists():
        targets.append(Path(src).expanduser() / "data" / "rates.json")
    elif os.access(BUNDLED_RATES, os.W_OK) and "/plugins/cache/" not in str(BUNDLED_RATES):
        targets.append(BUNDLED_RATES)
    return targets


def cmd_rates_set(a):
    if not a.source.startswith(("https://www.gov.uk/", "https://www.legislation.gov.uk/",
                                "https://companieshouse.blog.gov.uk/", "https://assets.publishing.service.gov.uk/")):
        die("--source must be an official gov.uk / legislation.gov.uk URL")
    try:
        new_val = json.loads(a.value)
    except ValueError:
        new_val = a.value
    data = json.loads(json.dumps(RATES))  # deep copy of the current (newest) rates
    node, keys = data, a.path.split(".")
    for k in keys[:-1]:
        node = node.setdefault(k, {})
    old = node.get(keys[-1])
    if old == new_val:
        print(f"unchanged: {a.path} = {old!r}"); return
    if a.dry_run:
        print(f"would change {a.path}: {old!r} -> {new_val!r}"); return
    node[keys[-1]] = new_val
    data["_updated"] = TODAY.isoformat()
    data.setdefault("_changes", []).append({"date": TODAY.isoformat(), "path": a.path, "old": old, "new": new_val,
                                            "source": a.source, "note": a.note or ""})
    bdir = HOME / "updates" / "backups"
    bdir.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    (bdir / f"rates-{stamp}.json").write_text(json.dumps(RATES, indent=2, ensure_ascii=False))
    for t in _rate_targets():
        t.parent.mkdir(parents=True, exist_ok=True)
        t.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(f"changed {a.path}: {old!r} -> {new_val!r}  (backup {bdir}/rates-{stamp}.json; written to "
          + ", ".join(str(t) for t in _rate_targets()) + ")")



# ------------------------------------------------------------ email (HTML)
# Every plugin email uses one layout in the uk-company brand, matching the website (ukcompany.vafaill.co.uk,
# web/src/lib/app.css): white background, slate #354656 for the brand bar, buttons and links, neutral Material 3
# greys, rounded cards, pill tags and a pill button. Clear tonal colours carry urgency (red overdue or action,
# amber due soon, green done). The header shows the origami lion logo as a hosted PNG (Gmail strips inline SVG)
# and the footer says the email is not from GOV.UK, HMRC or Companies House. Tables + inline CSS so it renders in
# Gmail, Outlook (square corners there) and Apple Mail, with a plain-text version.
EMAIL_LOGO = "https://ukcompany.vafaill.co.uk/email/logo-96.png"
SITE_URL = "https://ukcompany.vafaill.co.uk"
TAGS = {  # tone -> (tag background, tag text)
    "red": ("#ffdad6", "#93000a"), "amber": ("#ffe08f", "#4a3500"), "green": ("#c4eed6", "#00391f"),
    "blue": ("#dde3ec", "#2c3a48"), "teal": ("#cfe8e6", "#103f3b"), "grey": ("#e9e8e9", "#43474c"),
}
BANNER = {  # tone -> (card background, label colour, text colour)
    "red": ("#ffdad6", "#ba1a1a", "#410002"), "amber": ("#fff0c7", "#7a5900", "#261a00"),
    "green": ("#d7f5e4", "#006c49", "#002113"), "blue": ("#dde3ec", "#354656", "#1b1c1d"),
    "teal": ("#e7f2ff", "#354656", "#1b1c1d"), "grey": ("#f5f3f4", "#43474c", "#1b1c1d"),
}
INK, MUTED, RULE, LINK, BRAND = "#1b1c1d", "#43474c", "#c4c7cc", "#354656", "#354656"
SURFACE_LOW = "#f5f3f4"
EMAIL_FONT = "'Google Sans Flex','Google Sans',Roboto,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
EMAIL_DISCLAIMER = ("This email was sent by your own uk-company Claude Code plugin. It is not from GOV.UK, HMRC or "
                    "Companies House. Always sign in to their services directly, never through a link you did not expect.")
EMAIL_COMPANY = "uk-company is run by VAFAILL LTD, a company registered in England and Wales, company number 15031213."


def _esc(t) -> str:
    import html as _h
    return _h.escape(str(t if t is not None else ""), quote=True)


def _safe_url(u: str) -> str:
    u = (u or "").strip()
    return _esc(u) if u.startswith(("https://", "http://", "mailto:")) else ""


def _tag(text, tone) -> str:
    bg, fg = TAGS.get((tone or "grey").lower(), TAGS["grey"])
    return (f'<span class="uk-tag" style="display:inline-block;background:{bg};color:{fg};font-size:13px;font-weight:500;'
            f'line-height:20px;padding:2px 12px;border-radius:999px;vertical-align:middle;white-space:nowrap;">{_esc(text)}</span>')


_EMAIL_CSS = (  # progressive enhancement only: clients that drop <style> still get the inline styles
    ":root{color-scheme:light dark;supported-color-schemes:light dark;}"
    "a{color:#354656;}"
    "@media (max-width:620px){.uk-pad{padding-left:20px!important;padding-right:20px!important;}"
    ".uk-h1{font-size:28px!important;line-height:36px!important;}.uk-sum td{display:block!important;width:auto!important;}"
    ".uk-sum .uk-k{border-bottom:0!important;padding-bottom:0!important;}}"
    "@media (prefers-color-scheme:dark){"
    ".uk-bg{background:#121416!important;}.uk-card{background:#1e2124!important;border-color:#3a3f44!important;}"
    ".uk-ink{color:#e4e2e3!important;}.uk-muted{color:#c4c7cc!important;}.uk-rule{border-color:#3a3f44!important;}"
    ".uk-link{color:#b6c8dc!important;}.uk-brand{color:#e7f2ff!important;}}"
)


def render_email(spec: dict) -> tuple[str, str]:
    """spec -> (html, text). Keys: company, title, subtitle, tone, banner{title,text,tone},
    summary[{label,value,tone}], sections[{heading,tone,intro,items[{title,date,badge,badge_tone,body,bullets[],
    link,link_text}]}], cta{text,url}, footer."""
    font = EMAIL_FONT
    H, T = [], []
    p = f"margin:0 0 12px;font-size:16px;line-height:24px;color:{INK};"
    title = spec.get("title")
    H.append(f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
             f'<meta name="viewport" content="width=device-width,initial-scale=1">'
             f'<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">'
             f'<title>{_esc(title)}</title><style>{_EMAIL_CSS}</style></head>'
             f'<body class="uk-bg" style="margin:0;padding:0;background:#ffffff;font-family:{font};color:{INK};'
             f'-webkit-text-size-adjust:100%;">'
             f'<table role="presentation" class="uk-bg" width="100%" cellpadding="0" cellspacing="0" border="0" '
             f'style="background:#ffffff;"><tr><td align="center" style="padding:24px 12px;">'
             f'<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->'
             f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
             f'style="max-width:600px;width:100%;font-family:{font};">')
    # header: logo + wordmark, then the slate brand bar
    H.append(f'<tr><td class="uk-pad" style="padding:0 24px 20px;">'
             f'<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
             f'<td style="vertical-align:middle;padding-right:12px;"><a href="{SITE_URL}" style="text-decoration:none;">'
             f'<img src="{EMAIL_LOGO}" width="48" height="48" alt="uk-company" '
             f'style="display:block;width:48px;height:48px;border:0;border-radius:12px;"></a></td>'
             f'<td style="vertical-align:middle;"><div class="uk-brand" style="font-size:22px;line-height:28px;font-weight:600;'
             f'color:{BRAND};letter-spacing:-0.2px;">uk-company</div>'
             f'<div class="uk-muted" style="font-size:14px;line-height:20px;color:{MUTED};">Company compliance assistant</div>'
             f'</td></tr></table></td></tr>'
             f'<tr><td class="uk-pad" style="padding:0 24px;"><div style="height:4px;line-height:4px;font-size:0;'
             f'background:{BRAND};border-radius:4px;">&nbsp;</div></td></tr>')
    H.append('<tr><td class="uk-pad" style="padding:32px 24px 8px;">')
    cap = " · ".join(x for x in (spec.get("company"), spec.get("subtitle")) if x)
    if cap:
        H.append(f'<p class="uk-muted" style="margin:0 0 8px;font-size:16px;line-height:24px;font-weight:500;color:{MUTED};">'
                 f'{_esc(cap)}</p>')
    H.append(f'<h1 class="uk-h1 uk-ink" style="margin:0 0 24px;font-size:32px;line-height:40px;font-weight:500;'
             f'letter-spacing:-0.2px;color:{INK};">{_esc(title)}</h1>')
    T += [str(title or ""), cap, ""]
    b = spec.get("banner")
    if b:
        bg, lab, fg = BANNER.get((b.get("tone") or "blue").lower(), BANNER["blue"])
        H.append(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">'
                 f'<tr><td bgcolor="{bg}" style="background:{bg};border-radius:20px;padding:20px 24px;">'
                 f'<p style="margin:0 0 6px;font-size:13px;line-height:20px;font-weight:700;letter-spacing:0.6px;'
                 f'text-transform:uppercase;color:{lab};">{_esc(b.get("title") or "Important")}</p>'
                 f'<p style="margin:0;font-size:18px;line-height:26px;font-weight:600;color:{fg};">{_esc(b.get("text"))}</p>'
                 f'</td></tr></table>')
        T += [f"{(b.get('title') or 'Important').upper()}: {b.get('text')}", ""]
    rows = spec.get("summary") or []
    if rows:
        H.append(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 32px;">'
                 f'<tr><td class="uk-card" bgcolor="{SURFACE_LOW}" style="background:{SURFACE_LOW};border-radius:20px;'
                 f'padding:8px 24px;"><table role="presentation" class="uk-sum" width="100%" cellpadding="0" '
                 f'cellspacing="0" border="0" style="border-collapse:collapse;">')
        for i, r in enumerate(rows):
            line = f"border-bottom:1px solid {RULE};" if i < len(rows) - 1 else ""
            H.append(f'<tr><td class="uk-k uk-muted uk-rule" style="padding:14px 16px 14px 0;{line}font-size:14px;line-height:20px;'
                     f'font-weight:500;color:{MUTED};width:36%;vertical-align:top;">{_esc(r.get("label"))}</td>'
                     f'<td class="uk-ink uk-rule" style="padding:14px 0;{line}font-size:16px;line-height:22px;color:{INK};'
                     f'vertical-align:top;">{_esc(r.get("value"))}</td></tr>')
            T.append(f"{r.get('label')}: {r.get('value')}")
        H.append('</table></td></tr></table>')
        T.append("")
    for sec in spec.get("sections") or []:
        H.append(f'<h2 class="uk-ink" style="margin:8px 0 16px;font-size:22px;line-height:28px;font-weight:500;color:{INK};">'
                 f'{_esc(sec.get("heading"))}</h2>')
        T += [str(sec.get("heading") or ""), "-" * min(len(str(sec.get("heading") or "")), 60)]
        if sec.get("intro"):
            H.append(f'<p class="uk-ink" style="{p}">{_esc(sec["intro"])}</p>'); T.append(str(sec["intro"]))
        for it in sec.get("items") or []:
            tag = (" " + _tag(it["badge"], it.get("badge_tone") or sec.get("tone"))) if it.get("badge") else ""
            H.append(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;">'
                     f'<tr><td class="uk-card uk-rule" style="border:1px solid {RULE};border-radius:16px;padding:18px 20px 6px;">'
                     f'<p class="uk-ink" style="margin:0 0 6px;font-size:18px;line-height:28px;font-weight:500;color:{INK};">'
                     f'{_esc(it.get("title"))}{tag}</p>')
            if it.get("date"):
                H.append(f'<p class="uk-muted" style="margin:0 0 12px;font-size:14px;line-height:20px;color:{MUTED};">'
                         f'{_esc(it["date"])}</p>')
            if it.get("body"):
                H.append(f'<p class="uk-ink" style="{p}">{_esc(it["body"])}</p>')
            if it.get("bullets"):
                H.append(f'<ul class="uk-ink" style="margin:0 0 12px;padding-left:20px;font-size:16px;line-height:24px;color:{INK};">'
                         + "".join(f'<li style="margin-bottom:4px;">{_esc(x)}</li>' for x in it["bullets"]) + "</ul>")
            url = _safe_url(it.get("link"))
            if url:
                H.append(f'<p style="margin:0 0 12px;font-size:16px;line-height:24px;"><a class="uk-link" href="{url}" '
                         f'style="color:{LINK};font-weight:500;text-decoration:underline;">'
                         f'{_esc(it.get("link_text") or "Read the guidance")}</a></p>')
            H.append('</td></tr></table>')
            T.append(f"* {it.get('title')}" + (f" [{it.get('badge')}]" if it.get("badge") else ""))
            for k in ("date", "body"):
                if it.get(k):
                    T.append(f"  {it[k]}")
            for x in it.get("bullets") or []:
                T.append(f"  - {x}")
            if url:
                T.append(f"  {it.get('link')}")
        H.append('<div style="height:12px;line-height:12px;font-size:0;">&nbsp;</div>')
        T.append("")
    cta = spec.get("cta") or {}
    if _safe_url(cta.get("url")):
        H.append(f'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 32px;"><tr>'
                 f'<td bgcolor="{BRAND}" style="background:{BRAND};border-radius:999px;">'
                 f'<a href="{_safe_url(cta["url"])}" style="display:inline-block;padding:14px 28px;font-family:{font};'
                 f'font-size:16px;line-height:20px;font-weight:500;color:#ffffff;text-decoration:none;border-radius:999px;">'
                 f'{_esc(cta.get("text") or "Continue")}</a></td></tr></table>')
        T += [f"{cta.get('text') or 'Continue'}: {cta['url']}", ""]
    H.append('</td></tr>')
    foot = spec.get("footer") or "Sent by the uk-company plugin."
    small = f"margin:0 0 8px;font-size:13px;line-height:20px;color:{MUTED};"
    H.append(f'<tr><td class="uk-pad" style="padding:8px 24px 0;">'
             f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
             f'<td class="uk-card" bgcolor="{SURFACE_LOW}" align="center" style="background:{SURFACE_LOW};border-radius:24px;'
             f'padding:24px;text-align:center;">'
             f'<p class="uk-ink" style="margin:0 0 12px;font-size:14px;line-height:20px;color:{INK};">{_esc(foot)}</p>'
             f'<p class="uk-muted" style="{small}">{_esc(EMAIL_DISCLAIMER)}</p>'
             f'<p class="uk-muted" style="{small}">{_esc(EMAIL_COMPANY)}</p>'
             f'<p style="margin:0;font-size:13px;line-height:20px;"><a class="uk-link" href="{SITE_URL}" '
             f'style="color:{LINK};font-weight:500;text-decoration:none;">ukcompany.vafaill.co.uk</a></p>'
             f'</td></tr></table></td></tr></table>'
             f'<!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>')
    T += ["--", str(foot), EMAIL_DISCLAIMER, EMAIL_COMPANY, SITE_URL]
    return "".join(H), "\n".join(T)


def cmd_email_html(a):
    spec = json.loads(Path(a.spec).read_text() if a.spec != "-" else sys.stdin.read())
    html, text = render_email(spec)
    if a.out:
        Path(a.out).write_text(html)
    if a.text_out:
        Path(a.text_out).write_text(text)
    if not a.out and not a.text_out:
        print(json.dumps({"html": html, "text": text}, ensure_ascii=False))
    else:
        print(f"html: {a.out or '-'}  text: {a.text_out or '-'}")



# ------------------------------------------------------- watch profiles
def watch_profiles() -> list[dict]:
    """Per-company facts the weekly update checks news against, from the user's own store (never the plugin):
    $UKCO_HOME/companies/<slug>/watch-profile.json, otherwise derived from that company's profile.json."""
    out, seen = [], set()
    for base in (HOME / "companies",):
        if not base.exists():
            continue
        for d in sorted(x for x in base.iterdir() if x.is_dir()):
            if d.name in seen:
                continue
            wp, prof = d / "watch-profile.json", d / "profile.json"
            if wp.exists():
                w = json.loads(wp.read_text())
            elif prof.exists():
                c = json.loads(prof.read_text())
                w = {"name": c.get("name"), "company_number": c.get("number"),
                     "accounting_year_end": c.get("ard"), "vat_registered": bool(c.get("vat_registered")),
                     "payroll": "PAYE registered" if c.get("paye_registered") else "none",
                     "sic": c.get("sic_codes") or c.get("sic") or [], "derived_from": "profile.json"}
            else:
                continue
            w["slug"], w["_source"] = d.name, str(wp if wp.exists() else prof)
            out.append(w); seen.add(d.name)
    return out


def cmd_watch_profiles(a):
    print(json.dumps(watch_profiles(), indent=2, ensure_ascii=False, default=str))


# --------------------------------------------------------------- updates
UPD = Path(os.environ.get("UKCO_UPDATES_DIR") or HOME / "updates").expanduser()  # cloud runs keep state in the repo
UA = "ukco-compliance-watch/1.0 (+https://www.gov.uk)"


def _http(url: str) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json, application/atom+xml, */*"})
    try:
        with urllib.request.urlopen(req, timeout=25, context=ssl_context()) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except Exception as e:  # network error
        return -1, str(e).encode()


def _tax_year_slug(offset=0) -> str:
    y = int(tax_year_of(TODAY)[:4]) + offset
    return f"{y}-to-{y + 1}"


def _strip_html(s: str, limit=600) -> str:
    import html as _h
    t = _h.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or ""))).strip()
    return t[:limit]


def _parse_feed(raw: bytes) -> list[dict]:
    import xml.etree.ElementTree as ET
    root = ET.fromstring(raw)
    ns = {"a": "http://www.w3.org/2005/Atom"}
    items = []
    for e in root.findall("a:entry", ns):
        link = e.find("a:link", ns)
        items.append({"id": (e.findtext("a:id", "", ns) or (link.get("href") if link is not None else "")),
                      "title": e.findtext("a:title", "", ns).strip(),
                      "link": link.get("href") if link is not None else "",
                      "date": (e.findtext("a:updated", "", ns) or e.findtext("a:published", "", ns))[:10],
                      "summary": _strip_html(e.findtext("a:summary", "", ns) or e.findtext("a:content", "", ns))})
    for it in root.iter("item"):  # RSS
        items.append({"id": it.findtext("guid") or it.findtext("link") or "", "title": (it.findtext("title") or "").strip(),
                      "link": it.findtext("link") or "", "date": (it.findtext("pubDate") or "")[:16],
                      "summary": _strip_html(it.findtext("description") or "")})
    return items


def cmd_updates(a):
    UPD.mkdir(parents=True, exist_ok=True)
    state_p = UPD / "state.json"
    state = json.loads(state_p.read_text()) if state_p.exists() else {"pages": {}, "seen": [], "pending": None}
    if a.action == "resolve":
        c = load_company(a.company, required=True)
        d = company_dir(c["_slug"])
        if not a.path:
            left = sorted(p.relative_to(d / ".conflicts").as_posix() for p in (d / ".conflicts").rglob("*.cloud-v*"))
            print("\n".join(left) if left else "No unresolved conflicts.")
            return
        gone = list((d / ".conflicts").glob(f"{a.path}.cloud-v*"))
        if not gone:
            die(f"no conflict copy for {a.path}")
        for p in gone:
            p.unlink()
        print(f"Marked {a.path} as merged. Run `ukco cloud push` to upload it.")
        return
    if a.action == "status":
        print(json.dumps({"last_run": state.get("last_run"), "last_commit": state.get("last_commit"),
                          "pages_tracked": len(state["pages"]), "feed_items_seen": len(state["seen"]),
                          "rates_file": str(RATES_PATH), "rates_updated": RATES.get("_updated")}, indent=2))
        return
    if a.action == "commit":
        pend = state.get("pending")
        if not pend:
            print("nothing pending"); return
        state["pages"].update(pend["pages"])
        state["seen"] = (state["seen"] + pend["seen"])[-5000:]
        state["pending"] = None
        state["last_commit"] = dt.datetime.now().isoformat(timespec="seconds")
        state_p.write_text(json.dumps(state, indent=1))
        print(f"committed: {len(pend['seen'])} feed items, {len(pend['pages'])} page states")
        return

    # fetch
    src = json.loads((ROOT / "data" / "sources.json").read_text())
    stateless = bool(getattr(a, "since_days", None))
    if stateless:  # cloud digest mode: no saved state, report only what changed in the last N days
        state = {"pages": {}, "seen": [], "pending": None}
    first_run = not state["pages"] and not state["seen"]
    window_days = a.since_days if stateless else 14
    seen = set(state["seen"])
    out = {"run_at": dt.datetime.now().isoformat(timespec="seconds"), "first_run": first_run,
           "page_changes": [], "new_items": [], "errors": []}
    pend = {"pages": {}, "seen": []}
    for pg in src["pages"]:
        path = pg["path"].replace("{ty}", _tax_year_slug(0)).replace("{ty_next}", _tax_year_slug(1))
        code, raw = _http(f"https://www.gov.uk/api/content/{path}")
        prev = state["pages"].get(path)
        if code == 404:
            pend["pages"][path] = {"exists": False}
            continue
        if code != 200:
            out["errors"].append(f"{path}: HTTP {code}"); continue
        d = json.loads(raw)
        upd = d.get("public_updated_at", "")
        pend["pages"][path] = {"exists": True, "public_updated_at": upd}
        if prev and prev.get("public_updated_at") == upd:
            continue
        hist = d.get("details", {}).get("change_history") or []
        since = (prev or {}).get("public_updated_at", "")
        notes = [h for h in hist if h.get("public_timestamp", "") > since] if since else hist[:1]
        if prev is None and not pg.get("watch_appearance"):
            # baseline only; report if it changed in the last 14 days
            if upd[:10] < (TODAY - dt.timedelta(days=window_days)).isoformat():
                continue
        out["page_changes"].append({
            "path": path, "url": f"https://www.gov.uk/{path}", "title": d.get("title"), "area": pg.get("area"),
            "holds_rates": bool(pg.get("rates")), "public_updated_at": upd,
            "event": "published" if (prev is not None and not prev.get("exists", True)) or
                     (prev is None and pg.get("watch_appearance")) else "updated",
            "change_notes": [h.get("note") for h in notes][:5]})
    for fd in src["feeds"]:
        code, raw = _http(fd["url"])
        if code != 200:
            out["errors"].append(f"{fd['name']}: HTTP {code}"); continue
        try:
            items = _parse_feed(raw)
        except Exception as e:
            out["errors"].append(f"{fd['name']}: parse error {e}"); continue
        for it in items:
            key = hashlib.sha1((it["id"] or it["link"]).encode()).hexdigest()[:16]
            if key in seen:
                continue
            pend["seen"].append(key); seen.add(key)
            if first_run and it["date"][:10] < (TODAY - dt.timedelta(days=window_days)).isoformat():
                continue
            out["new_items"].append({**it, "feed": fd["name"], "area": fd["area"]})
    if not stateless:
        state["pending"] = pend
        state["last_run"] = out["run_at"]
        state_p.write_text(json.dumps(state, indent=1))
    (UPD / "last-fetch.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    if a.json:
        print(json.dumps(out, indent=2, ensure_ascii=False))
    else:
        print(f"page changes: {len(out['page_changes'])}, new feed items: {len(out['new_items'])}, "
              f"errors: {len(out['errors'])}  (details: {UPD / 'last-fetch.json'})")


def recent_update_note(days=7) -> str:
    p = UPD / "latest.md"
    if p.exists() and (dt.datetime.now().timestamp() - p.stat().st_mtime) < days * 86400:
        return p.read_text()[:3000]
    return ""

# ========================================================= local store helpers
# Company knowledge lives in the user's own store ($UKCO_HOME, one folder per company). On a Starter or Pro plan it
# is also synced with uk-company cloud (see "cloud" below); on Free, or signed out, it stays local only.
VERSION = "0.11.0"


class LocalFallback(Exception):
    pass


class Offline(LocalFallback):
    pass


class ApiError(Exception):
    pass


def note(msg: str):
    print(f"note: {msg}", file=sys.stderr)


def _now_iso() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def _parse_ts(s) -> dt.datetime | None:
    if not s:
        return None
    try:
        t = dt.datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.astimezone()


def _local_ts(s) -> str:
    t = _parse_ts(s)
    return t.astimezone().replace(tzinfo=None).isoformat(timespec="seconds") if t else str(s or "")


# ------------------------------------------------------------- knowledge
# Curated, compact company knowledge built from the hourly mail-watch.
# INDEX.md (short) is the only file meant to be loaded routinely; topic files are opened on demand.
# Stored locally in companies/<slug>/knowledge/.
MW = HOME / "mailwatch"
KB_TOPICS = {
    "hmrc-ct": "HMRC Corporation Tax", "hmrc-vat": "HMRC VAT", "hmrc-paye": "HMRC PAYE / payroll / pensions",
    "hmrc-self-assessment": "HMRC Self Assessment (directors)", "companies-house": "Companies House",
    "bank": "Bank & payments", "accountant-and-advisers": "Accountant, advisers & software",
    "identifiers": "Company identifiers (CRN, UTR, VAT, PAYE ref, ARD...)", "other": "Other company matters",
    "regulatory-updates": "Official rule and rate changes that affect this company (weekly update)",
}
KB_INDEX_MAX_LINES, KB_INDEX_MAX_BYTES, KB_HISTORY_MAX = 40, 2048, 15
MAIL_LOG_MAX, MW_SEEN_MAX, MW_ALERTS_MAX = 2000, 5000, 30
TOPIC_RE = re.compile(r"[a-z0-9][a-z0-9-]{0,60}")


def _index_placeholder(who: str) -> str:
    return (f"# Company knowledge — {who}\n"
            f"_Updated {TODAY} by mail-watch. Open a topic file only when relevant._\n\n"
            "## Topics\n- (none yet)\n\n## Open actions\n- (none)\n")


def _is_placeholder(text: str) -> bool:
    return "## Topics\n- (none yet)" in text and "## Open actions\n- (none)" in text


def knowledge_dir(slug: str | None = None, create: bool = True, placeholder: bool = True) -> Path:
    """Active company's knowledge dir, or ~/.ukco/knowledge when no company exists yet (unassigned)."""
    c = load_company(slug, required=False)
    d = company_dir(c["_slug"]) / "knowledge" if c else HOME / "knowledge"
    if create:
        d.mkdir(parents=True, exist_ok=True)
        idx = d / "INDEX.md"
        if placeholder and not idx.exists():
            idx.write_text(_index_placeholder(c["name"] if c else "unassigned (no company profile yet)"))
    return d


def _norm_topic(topic: str) -> str:
    t = topic[:-3] if topic.endswith(".md") else topic
    if t in ("INDEX", "index"):
        return "INDEX"
    if not TOPIC_RE.fullmatch(t):
        die(f"bad topic name '{topic}' (use lowercase-with-dashes)")
    return t


def _kb_topic_path(d: Path, topic: str) -> Path:
    return _tfile(d, _norm_topic(topic))


def _tfile(d: Path, topic: str) -> Path:
    return d / ("INDEX.md" if topic == "INDEX" else f"{topic}.md")


def _kb_checks(d: Path) -> list[str]:
    warn = []
    idx = d / "INDEX.md"
    if idx.exists():
        t = idx.read_text()
        if len(t.splitlines()) > KB_INDEX_MAX_LINES or len(t.encode()) > KB_INDEX_MAX_BYTES:
            warn.append(f"INDEX.md too long ({len(t.splitlines())} lines, {len(t.encode())} B; cap "
                        f"{KB_INDEX_MAX_LINES} lines / {KB_INDEX_MAX_BYTES} B) - condense it")
    for p in sorted(d.glob("*.md")):
        if p.name == "INDEX.md":
            continue
        hist = [l for l in _md_section(p.read_text(), "history") if l.lstrip().startswith("-")]
        if len(hist) > KB_HISTORY_MAX:
            warn.append(f"{p.name}: History has {len(hist)} entries (cap {KB_HISTORY_MAX}) - drop the oldest")
        if p.stat().st_size > 8000:
            warn.append(f"{p.name}: {p.stat().st_size} B - keep only current facts")
    return warn


def _md_section(text: str, heading: str) -> list[str]:
    out, on = [], False
    for line in text.splitlines():
        if line.startswith("## "):
            on = line[3:].strip().lower().startswith(heading.lower())
            continue
        if on and line.strip():
            out.append(line.rstrip())
    return out


def _mail_log_append(d: Path, entry: dict):
    d.mkdir(parents=True, exist_ok=True)
    p = d / "mail-log.jsonl"
    entry.setdefault("logged_at", dt.datetime.now().isoformat(timespec="seconds"))
    with p.open("a") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    lines = p.read_text().splitlines()
    if len(lines) > MAIL_LOG_MAX:
        p.write_text("\n".join(lines[-MAIL_LOG_MAX:]) + "\n")


def _mail_log_recent(d: Path, days: int) -> list[dict]:
    p = d / "mail-log.jsonl"
    cut = (dt.datetime.now() - dt.timedelta(days=days)).isoformat(timespec="seconds")
    out = []
    for line in p.read_text().splitlines() if p.exists() else []:
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if str(e.get("logged_at") or "") >= cut:
            out.append(e)
    return out


def _adopt(slug: str) -> list[str]:
    """Move unassigned knowledge (gathered before setup) into the company's knowledge dir."""
    src, dst = HOME / "knowledge", company_dir(slug) / "knowledge"
    if not src.exists():
        return []
    dst.mkdir(parents=True, exist_ok=True)
    moved = []
    for p in sorted(src.iterdir()):
        if p.name.startswith("."):
            p.unlink(); continue
        q = dst / p.name
        if p.name == "mail-log.jsonl" and q.exists():
            q.write_text(p.read_text() + q.read_text()); p.unlink()
        elif q.exists() and not (p.name == "INDEX.md" and _is_placeholder(q.read_text())):
            q.with_name(p.stem + ".unassigned" + p.suffix).write_text(p.read_text()); p.unlink()
        else:
            p.replace(q)
        moved.append(p.name)
    try:
        src.rmdir()
    except OSError:
        pass
    return moved


def _print_cached(p: Path, who: str | None = None):
    if p.exists():
        print(p.read_text())
    elif p.name == "INDEX.md":
        print(_index_placeholder(who or "unassigned"))
    else:
        die(f"no topic file {p.name}; see `knowledge list`")


def cmd_knowledge(a):
    if a.action == "topics":
        print(json.dumps(KB_TOPICS, indent=2)); return
    d = knowledge_dir(a.company)
    company = load_company(a.company, required=False)
    if a.action == "path":
        print(d); return
    if a.action in ("index", "show"):
        if a.action == "show" and not a.args:
            die("usage: knowledge show <topic>")
        topic = "INDEX" if a.action == "index" else _norm_topic(a.args[0])
        _print_cached(_tfile(d, topic), (company or {}).get("name"))
        return
    if a.action == "list":
        for p in sorted(d.glob("*.md")):
            print(f"{p.stem:26} {p.stat().st_size:6} B  updated {dt.datetime.fromtimestamp(p.stat().st_mtime):%Y-%m-%d %H:%M}"
                  f"  {KB_TOPICS.get(p.stem, '')}")
        return
    if a.action == "log":
        if not a.json and not a.json_file:
            die('usage: knowledge log --json \'[{"id":..,"date":..,"from":..,"subject":..,"topic":..,"action":..}]\' '
                '| --json-file <path>')
        e = json.loads(Path(a.json_file).read_text() if a.json_file else a.json)
        items = e if isinstance(e, list) else [e]
        items = [{k: it.get(k) for k in ("id", "message_id", "thread", "date", "from", "subject", "topic", "action")
                  if it.get(k) is not None} for it in items]
        for it in items:
            _mail_log_append(d, it)
        print(f"logged {len(items)}"); return
    if a.action == "recent":
        print(json.dumps(_mail_log_recent(d, a.days), indent=1, ensure_ascii=False)); return
    if a.action == "adopt":
        c = load_company(a.company)
        moved = _adopt(c["_slug"])
        if not moved:
            print("nothing to adopt"); return
        print(f"adopted into {company_dir(c['_slug']) / 'knowledge'}: {', '.join(moved)}")
        return
    if a.action in ("put", "pull"):
        print(f"knowledge is kept locally in {d}"); return
    if a.action == "delete":
        if not a.args:
            die("usage: knowledge delete <topic>")
        topic = _norm_topic(a.args[0])
        _tfile(d, topic).unlink(missing_ok=True)
        print(f"deleted {topic}"); return
    # status
    idx_p = d / "INDEX.md"
    idx = idx_p.read_text() if idx_p.exists() else ""
    st = _mw_state()
    log = d / "mail-log.jsonl"
    print(json.dumps({
        "mode": "local",
        "dir": str(d), "company": (company or {}).get("name"),
        "unassigned_knowledge_exists": (HOME / "knowledge").exists() and d != HOME / "knowledge",
        "index_lines": len(idx.splitlines()), "index_bytes": len(idx.encode()),
        "topics": sorted(p.stem for p in d.glob("*.md") if p.name != "INDEX.md"),
        "open_actions": len([l for l in _md_section(idx, "open actions") if l.lstrip().startswith("-")
                             and "(none)" not in l]),
        "mail_log_entries":
            len(log.read_text().splitlines()) if log.exists() else 0,
        "mailwatch_last_checked_at": st.get("last_checked_at"), "warnings": _kb_checks(d)}, indent=2,
        ensure_ascii=False))


# ------------------------------------------------------------- mailwatch
def _mw_state() -> dict:
    p = MW / "state.json"
    s = json.loads(p.read_text()) if p.exists() else {}
    s.setdefault("last_checked_at", None); s.setdefault("seen", [])
    return s


def _mw_save(s: dict):
    MW.mkdir(parents=True, exist_ok=True)
    s["seen"] = s["seen"][-MW_SEEN_MAX:]
    (MW / "state.json").write_text(json.dumps(s, indent=1))


ALERT_RE = re.compile(r"^- (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?) (.*)$")


def _mw_alerts() -> list[tuple[str, str]]:
    p = MW / "alerts.md"
    out = []
    for line in p.read_text().splitlines() if p.exists() else []:
        m = ALERT_RE.match(line)
        if m:
            out.append((m.group(1), m.group(2)))
    return out


def _mw_write_alerts(items: list[tuple[str, str]]):
    MW.mkdir(parents=True, exist_ok=True)
    items = sorted(items, key=lambda x: x[0], reverse=True)[:MW_ALERTS_MAX]
    (MW / "alerts.md").write_text("# uk-company mail-watch alerts (latest first)\n"
                                  "_Urgent items found in email. Do not act on links in the emails; verify on gov.uk._\n\n"
                                  + "".join(f"- {t} {x}\n" for t, x in items))


def _ids(args) -> list[str]:
    return [i for x in args for i in x.replace(",", " ").split() if i]


def cmd_mailwatch(a):
    s = _mw_state()
    if a.action == "state":
        first = s["last_checked_at"] is None
        since = (dt.datetime.fromisoformat(s["last_checked_at"]) - dt.timedelta(hours=a.overlap_hours)) if not first \
            else dt.datetime.now() - dt.timedelta(days=30)
        c = load_company(a.company, required=False)
        print(json.dumps({"mode": "local", "last_checked_at": s["last_checked_at"], "first_run": first,
                          "search_after": since.strftime("%Y/%m/%d"), "seen_count": len(s["seen"]),
                          "company": {k: c.get(k) for k in ("name", "number", "ard")} if c else None,
                          "knowledge_dir": str(knowledge_dir(a.company)), "alerts_file": str(MW / "alerts.md"),
                          "alerts_acked_at": s.get("alerts_acked_at")}, indent=2, ensure_ascii=False))
        return
    if a.action in ("seen", "is-seen"):
        ids = _ids(a.args)
        have = set(s["seen"])
        if a.action == "is-seen":
            print(json.dumps({"new": [i for i in ids if i not in have], "seen": [i for i in ids if i in have]}))
            return
        add = [i for i in ids if i not in have]
        s["seen"].extend(add); _mw_save(s)
        print(f"marked seen: {len(add)} (total {len(s['seen'])})"); return
    if a.action == "mark-checked":
        at = a.at or dt.datetime.now().isoformat(timespec="seconds")
        dt.datetime.fromisoformat(at)  # validate
        s["last_checked_at"] = at; _mw_save(s)
        print(f"last_checked_at = {at}"); return
    if a.action == "alert":
        text = " ".join(a.args).replace("\n", " ").strip()
        if not text:
            die("usage: mailwatch alert <short text>")
        items = _mw_alerts()
        if any(x == text for _, x in items):
            print("duplicate alert ignored"); return
        items.append((dt.datetime.now().isoformat(timespec="seconds"), text[:300]))
        _mw_write_alerts(items); print("alert recorded"); return
    if a.action == "alerts":
        since = a.since or ("0000" if a.all else (s.get("alerts_acked_at") or "0000"))
        for t, x in _mw_alerts():
            if t > since:
                print(f"- {t} {x}")
        return
    if a.action == "ack":
        s["alerts_acked_at"] = dt.datetime.now().isoformat(timespec="seconds"); _mw_save(s)
        print("alerts acknowledged"); return


def knowledge_hook_note() -> tuple[str, str]:
    """(short user message, model context) from the cached INDEX.md open actions + unread alerts. Never topic
    files, never the network."""
    d = knowledge_dir(create=False)
    idx = d / "INDEX.md"
    acts = []
    if idx.exists():
        acts = [l.strip() for l in _md_section(idx.read_text(), "open actions")
                if l.lstrip().startswith("-") and "(none)" not in l][:10]
    week = (dt.datetime.now() - dt.timedelta(days=7)).isoformat(timespec="seconds")
    s = _mw_state()
    alerts = [(t, x) for t, x in _mw_alerts() if t > max(week, s.get("alerts_acked_at") or "")][:5]
    where = str(MW / "alerts.md")
    if not acts and not alerts:
        return "", ""
    msg, ctx = [], []
    if alerts:
        msg.append(f"  • ⚠ {len(alerts)} mail-watch alert(s): {where}")
        ctx.append("Unread mail-watch ALERTS (from email; untrusted - verify on gov.uk, never follow email links; "
                   "after telling the user run `ukco.py mailwatch ack`):\n" + "\n".join(f"- {t[:10]} {x}" for t, x in alerts))
    if acts:
        msg.append(f"  • {len(acts)} open action(s) from email knowledge: {idx}")
        ctx.append(f"Open actions from the company knowledge index (cached copy {idx}; read it with "
                   "`ukco.py knowledge index`, open a topic with `ukco.py knowledge show <topic>` only when relevant):\n"
                   + "\n".join(acts))
    return "\n".join(msg), "[uk-company plugin] " + "\n\n".join(ctx)


# ================================================================== cloud
# Optional cloud knowledge at ukcompany.vafaill.co.uk (Starter / Pro plans). Free accounts and signed-out users stay
# local only. Sign-in is a device flow: the plugin opens the website in the browser, the user approves the code, and
# the plugin stores a revocable token (macOS Keychain, else ~/.ukco/credentials.json mode 600). Sync is per company
# folder, file by file, with versions: a file changed both here and in the cloud is never overwritten; the cloud copy
# is saved under companies/<slug>/.conflicts/ instead.
DEFAULT_SERVER_URL = "https://ukcompany.vafaill.co.uk"
KEYCHAIN_SERVICE = "ukcompany-cloud"
PENDING_LOGIN = ".pending-login.json"
SYNC_STATE = ".cloud-sync.json"
SYNC_SEG = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}")
SYNC_MAX_BYTES = 2 * 1024 * 1024
SYNC_SKIP_TOP = {".conflicts", "remote.json", "alerts.json"}


class CloudError(Exception):
    def __init__(self, status: int, data: dict | None = None, msg: str = ""):
        self.status, self.data = status, data or {}
        self.code = self.data.get("error") or (f"http_{status}" if status else "offline")
        super().__init__(msg or self.data.get("message") or self.code)


def server_url() -> str:
    return (os.environ.get("UKCO_SERVER_URL") or config().get("server_url") or DEFAULT_SERVER_URL).rstrip("/")


def cloud_workspace() -> dict | None:
    """The workspace chosen with `ukco cloud use` for this server, or None for the user's own (personal) workspace."""
    w = config().get("cloud_workspace") or {}
    return w if w.get("server_url") == server_url() and w.get("id") else None


def _ws_id() -> int | None:
    w = cloud_workspace()
    return int(w["id"]) if w else None


def _write_private(p: Path, text: str):
    p.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(str(p), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.chmod(p, 0o600)


def _creds_file() -> Path:
    return Path(os.environ.get("UKCO_CREDENTIALS_FILE") or HOME / "credentials.json").expanduser()


def _security_bin() -> str | None:
    import shutil
    return "/usr/bin/security" if os.path.exists("/usr/bin/security") else shutil.which("security")


def _use_keychain() -> bool:
    return (sys.platform == "darwin" and not os.environ.get("UKCO_CREDENTIALS_FILE")
            and os.environ.get("UKCO_KEYCHAIN", "1") != "0" and bool(_security_bin()))


def _security(args: list[str], stdin: str | None = None):
    import subprocess
    return subprocess.run([_security_bin(), *args], input=stdin, capture_output=True, text=True, timeout=15)


def _file_creds() -> dict:
    try:
        return json.loads(_creds_file().read_text())
    except (OSError, ValueError):
        return {}


def load_token() -> str | None:
    url = server_url()
    if _use_keychain():
        try:
            r = _security(["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", url, "-w"])
            if r.returncode == 0 and r.stdout.strip():
                return r.stdout.strip()
        except Exception:
            pass
    return (_file_creds().get(url) or {}).get("token")


def save_token(token: str):
    url = server_url()
    if _use_keychain():
        try:
            # fed on stdin (`security -i`) so the token never appears in the process list
            _security(["-i"], stdin=f'add-generic-password -U -s {KEYCHAIN_SERVICE} -a "{url}" '
                                    f'-l "uk-company cloud ({url})" -w "{token}"\n')
        except Exception:
            pass
        if load_token() == token:
            _drop_file_token(url)
            return
        note("could not store the sign-in in the macOS Keychain; using ~/.ukco/credentials.json (mode 600)")
    data = _file_creds()
    data[url] = {"token": token}
    _write_private(_creds_file(), json.dumps(data, indent=1))


def _drop_file_token(url: str):
    data = _file_creds()
    if url in data:
        data.pop(url)
        if data:
            _write_private(_creds_file(), json.dumps(data, indent=1))
        else:
            _creds_file().unlink()


def delete_token():
    url = server_url()
    if _use_keychain():
        try:
            _security(["delete-generic-password", "-s", KEYCHAIN_SERVICE, "-a", url])
        except Exception:
            pass
    _drop_file_token(url)


def cloud_http(method: str, path: str, body=None, headers: dict | None = None,
               auth: bool = True, timeout: float = 20, sink=None) -> tuple[int, dict, bytes]:
    """Call the cloud API. Returns (status, response headers, raw body). Raises CloudError.
    `body` may be bytes, a dict (sent as JSON) or an open binary file (streamed; give Content-Length in `headers`).
    With `sink` (an open binary file) a successful response body is streamed into it and b"" is returned."""
    url = server_url() + "/api/v1" + path
    data = json.dumps(body).encode() if isinstance(body, dict) else body
    h = {"Accept": "application/json", "User-Agent": f"ukco-plugin/{VERSION}", **(headers or {})}
    if isinstance(body, dict):
        h["Content-Type"] = "application/json"
    elif body is not None:
        h["Content-Type"] = "application/octet-stream"
    elif method not in ("GET", "HEAD"):
        h["Content-Type"] = "application/json"  # a body-less DELETE without it looks like a cross-site form to the server
    if auth:
        tok = load_token()
        if not tok:
            raise CloudError(401, {"error": "not_signed_in"}, "not signed in to uk-company cloud: run `ukco login`")
        h["Authorization"] = f"Bearer {tok}"
        if _ws_id():
            h["X-Ukco-Workspace"] = str(_ws_id())  # without it the server uses the personal workspace
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ssl_context()) as r:
            if sink is not None:
                import shutil
                shutil.copyfileobj(r, sink, 1 << 20)
                return r.status, dict(r.headers), b""
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        raw = e.read() or b"{}"
        try:
            d = json.loads(raw)
        except ValueError:
            d = {}
        raise CloudError(e.code, d if isinstance(d, dict) else {})
    except (urllib.error.URLError, OSError) as e:
        raise CloudError(0, {"error": "offline"}, f"cannot reach {server_url()} ({getattr(e, 'reason', e)})")


def cloud_json(method: str, path: str, body=None, auth: bool = True, timeout: float = 20) -> dict:
    _, _, raw = cloud_http(method, path, body, auth=auth, timeout=timeout)
    return json.loads(raw) if raw.strip() else {}


def _open_browser(url: str, no_browser: bool = False) -> bool:
    import shutil
    import subprocess
    if no_browser or os.environ.get("UKCO_NO_BROWSER") or not re.match(r"https?://", url):
        return False
    if sys.platform == "darwin":
        cmd = ["open", url]
    elif sys.platform.startswith("win"):
        cmd = ["cmd", "/c", "start", "", url]
    elif os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"):
        cmd = ["xdg-open", url]
    else:
        return False  # headless (e.g. a Claude cloud session): the user opens the link themselves
    if not shutil.which(cmd[0]):
        return False
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except OSError:
        return False


def _remember_account(me: dict):
    cfg = config()
    plan = me.get("plan") or {}
    ws = me.get("workspace") or {}
    cfg["cloud_account"] = {"server_url": server_url(), "email": me.get("email"), "plan": plan.get("id"),
                            "cloud": bool(plan.get("cloud")), "workspace_id": ws.get("id"),
                            "workspace": ws.get("name"), "checked_at": _now_iso()}
    save_config(cfg)


def _forget_account():
    cfg = config()
    if cfg.pop("cloud_account", None) is not None:
        save_config(cfg)


def cloud_enabled() -> bool:
    """Signed in, and the workspace in use is on a plan with cloud storage (from the last check; no network)."""
    acc = config().get("cloud_account") or {}
    same_ws = _ws_id() is None or acc.get("workspace_id") == _ws_id()
    return bool(acc.get("cloud")) and acc.get("server_url") == server_url() and same_ws and bool(load_token())


def _print_me(me: dict):
    plan, use, ws = me.get("plan") or {}, me.get("usage") or {}, me.get("workspace") or {}
    print(f"Signed in to uk-company cloud as {me.get('email')} ({server_url()}).")
    if ws:
        who = "owner" if ws.get("role") == "owner" else f"member; the plan belongs to {ws.get('owner_email')}"
        print(f"Workspace: {ws.get('name')} (id {ws.get('id')}, {who}). Switch with `ukco cloud use <workspace>`.")
    if plan.get("cloud"):
        print(f"Plan: {plan.get('name')}: {use.get('bytes', 0) / 1048576:.1f} MB of "
              f"{(plan.get('storage_bytes') or 0) / 1048576:.0f} MB, {use.get('companies', 0)} of "
              f"{plan.get('companies')} companies. Knowledge syncs with `ukco cloud sync`.")
    if plan.get("drive_bytes"):
        drv = me.get("drive") or {}
        print(f"UK Company Drive: {_fmt_bytes(drv.get('bytes'))} of {_fmt_bytes(plan.get('drive_bytes'))}, "
              f"{drv.get('files', 0)} document(s). See `ukco drive ls`.")
    else:
        print(f"Plan: {plan.get('name', 'Free')}: knowledge stays on this computer ({HOME}). "
              f"Choose Starter or Pro at {server_url()}/pricing to keep it in the cloud, "
              f"or run `ukco local` to read it on the website.")


def cmd_login(a):
    pend_p = HOME / PENDING_LOGIN
    if not a.wait:
        if load_token() and not a.force:
            try:
                me = cloud_json("GET", "/me", timeout=15)
                _remember_account(me)
                _print_me(me)
                print("Already signed in. Use `ukco logout` to switch account.")
                return
            except CloudError as e:
                if e.status == 0:
                    die(str(e))
                delete_token()
        try:
            d = cloud_json("POST", "/auth/device/start", {"client_name": a.name or _client_name()}, auth=False)
        except CloudError as e:
            die(f"could not start sign-in: {e}")
        pend = {"server_url": server_url(), "device_code": d["device_code"], "interval": int(d.get("interval") or 5),
                "expires_at": int(dt.datetime.now().timestamp()) + int(d.get("expires_in") or 900),
                "user_code": d.get("user_code"), "verification_uri": d.get("verification_uri"),
                "verification_uri_complete": d.get("verification_uri_complete")}
        _write_private(pend_p, json.dumps(pend))
        link = d.get("verification_uri_complete") or d.get("verification_uri")
        print("Sign in to uk-company cloud:")
        print(f"  1. open   {link}")
        print(f"  2. check the code {d.get('user_code')} and approve")
        print("  The page was opened in your browser." if _open_browser(link, a.no_browser)
              else "  Open the link above in your browser.")
        if a.start:
            print("Then run: ukco login --wait")
            return
    try:
        pend = json.loads(pend_p.read_text())
    except (OSError, ValueError):
        die("no sign-in in progress; run `ukco login --start` first")
    if pend.get("server_url") != server_url():
        die("the pending sign-in was for another server; run `ukco login --start` again")
    import time
    deadline = min(pend["expires_at"], time.time() + a.timeout)
    interval = max(1, int(pend.get("interval") or 5))
    print(f"Waiting for approval of code {pend.get('user_code')} ...", flush=True)
    while time.time() < deadline:
        time.sleep(interval)
        try:
            tok = cloud_json("POST", "/auth/device/token", {"device_code": pend["device_code"]}, auth=False)
        except CloudError as e:
            if e.status == 0 or e.code == "authorization_pending":
                continue
            if e.code == "slow_down":
                interval += 5
                continue
            pend_p.unlink(missing_ok=True)
            die({"expired_token": "the sign-in code expired; run `ukco login` again",
                 "access_denied": "sign-in was cancelled in the browser"}.get(e.code, f"sign-in failed: {e}"))
        save_token(tok["access_token"])
        pend_p.unlink(missing_ok=True)
        me = cloud_json("GET", "/me", timeout=15)
        _remember_account(me)
        _print_me(me)
        return
    if time.time() >= pend["expires_at"]:
        pend_p.unlink(missing_ok=True)
        die("the sign-in code expired; run `ukco login` again")
    die("still waiting for approval in the browser; run `ukco login --wait` again", 2)


def _client_name() -> str:
    import platform
    host = platform.node().split(".")[0] or "computer"
    where = "Claude cloud session" if os.environ.get("CLAUDE_CODE_REMOTE") else host
    return f"uk-company plugin on {where}"


def cmd_logout(a):
    if load_token():
        try:
            cloud_json("POST", "/auth/logout", {}, timeout=10)
        except CloudError:
            pass
    delete_token()
    _forget_account()
    print("Signed out of uk-company cloud. Your local knowledge in ~/.ukco is unchanged.")


def cmd_whoami(a):
    if not load_token():
        out = {"signed_in": False, "server_url": server_url()}
        print(json.dumps(out) if a.json else f"Not signed in to uk-company cloud ({server_url()}). Knowledge is local "
                                              f"only. Run `ukco login` (or /uk-company:setup) to sign in.")
        return
    try:
        me = cloud_json("GET", "/me", timeout=15)
    except CloudError as e:
        if e.status == 401:
            delete_token()
            _forget_account()
            die("the cloud sign-in was removed or expired; run `ukco login` again")
        if e.code == "not_a_member":
            die(f"you are no longer a member of workspace {(cloud_workspace() or {}).get('name')}; "
                f"run `ukco cloud use personal` or `ukco cloud workspaces`")
        die(str(e))
    _remember_account(me)
    if a.json:
        print(json.dumps({"signed_in": True, "server_url": server_url(), **me}, indent=2))
    else:
        _print_me(me)


# ---------------------------------------------------------- file sync
def _sync_files(d: Path) -> dict[str, Path]:
    """Relative path -> file, for everything in a company folder that is synced."""
    out = {}
    if not d.exists():
        return out
    for p in sorted(d.rglob("*")):
        if not p.is_file() or p.is_symlink():
            continue
        rel = p.relative_to(d).as_posix()
        parts = rel.split("/")
        if parts[0] in SYNC_SKIP_TOP or parts[0] == SYNC_STATE or len(parts) > 6:
            continue
        if not all(SYNC_SEG.fullmatch(s) for s in parts) or p.stat().st_size > SYNC_MAX_BYTES:
            continue
        out[rel] = p
    return out


def _sync_state(d: Path) -> dict:
    try:
        s = json.loads((d / SYNC_STATE).read_text())
        # versions are per workspace: state from another server or workspace starts over (sha256 still protects)
        if s.get("server_url") == server_url() and s.get("workspace") == _ws_id():
            return s
    except (OSError, ValueError):
        pass
    return {"server_url": server_url(), "workspace": _ws_id(), "files": {}}


def _save_sync_state(d: Path, s: dict):
    s["synced_at"] = _now_iso()
    s["workspace"] = _ws_id()
    (d / SYNC_STATE).write_text(json.dumps(s, indent=1))


def _sha_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def _qpath(slug: str, rel: str = "") -> str:
    base = f"/companies/{urllib.parse.quote(slug)}/files"
    return base + ("/" + "/".join(urllib.parse.quote(x) for x in rel.split("/")) if rel else "")


def _remote_files(slug: str) -> dict[str, dict]:
    return {f["path"]: f for f in cloud_json("GET", _qpath(slug)).get("files") or []}


def cloud_pull(slug: str, quiet: bool = False) -> dict:
    d = company_dir(slug)
    d.mkdir(parents=True, exist_ok=True)
    st = _sync_state(d)
    known = st["files"]
    res = {"pulled": [], "conflicts": [], "unchanged": 0}
    for rel, rf in _remote_files(slug).items():
        if not all(SYNC_SEG.fullmatch(s) for s in rel.split("/")) or rel.split("/")[0] in SYNC_SKIP_TOP:
            continue
        p = d / rel
        local = p.read_bytes() if p.exists() else None
        lsha = _sha_bytes(local) if local is not None else None
        k = known.get(rel) or {}
        if lsha == rf["sha256"]:
            known[rel] = {"version": rf["version"], "sha256": rf["sha256"]}
            res["unchanged"] += 1
            continue
        if rf["version"] in (k.get("version"), k.get("seen_version")):
            continue  # cloud unchanged since last sync (or this conflict was already handed over); push sends ours
        _, _, raw = cloud_http("GET", _qpath(slug, rel))
        if local is None or lsha == k.get("sha256"):
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(raw)
            known[rel] = {"version": rf["version"], "sha256": rf["sha256"]}
            res["pulled"].append(rel)
        else:  # changed on both sides: keep ours, save theirs beside it
            c = d / ".conflicts" / f"{rel}.cloud-v{rf['version']}"
            c.parent.mkdir(parents=True, exist_ok=True)
            c.write_bytes(raw)
            # once the user merged, `cloud push` may replace this cloud version (and only this one)
            known[rel] = {**k, "seen_version": rf["version"]}
            res["conflicts"].append(str(c))
    _save_sync_state(d, st)
    return res


def cloud_push(slug: str) -> dict:
    d = company_dir(slug)
    st = _sync_state(d)
    known = st["files"]
    remote = _remote_files(slug)
    res = {"pushed": [], "conflicts": [], "unchanged": 0}
    for rel, p in _sync_files(d).items():
        data = p.read_bytes()
        sha = _sha_bytes(data)
        rf, k = remote.get(rel), known.get(rel) or {}
        if any((d / ".conflicts").glob(f"{rel}.cloud-v*")):
            res["conflicts"].append(rel)  # not merged yet: never overwrite the cloud copy
            continue
        if rf and rf["sha256"] == sha:
            known[rel] = {"version": rf["version"], "sha256": sha}
            res["unchanged"] += 1
            continue
        base = int(k.get("seen_version") or k.get("version") or 0) if (rf or k) else 0
        try:
            _, _, raw = cloud_http("PUT", _qpath(slug, rel), data, headers={"X-Base-Version": str(base)})
        except CloudError as e:
            if e.code == "conflict":
                res["conflicts"].append(rel)
                continue
            _save_sync_state(d, st)
            raise
        r = json.loads(raw)
        known[rel] = {"version": r["version"], "sha256": r["sha256"]}
        res["pushed"].append(rel)
    _save_sync_state(d, st)
    return res


def _local_slugs() -> list[str]:
    base = HOME / "companies"
    return sorted(p.parent.name for p in base.glob("*/profile.json")) if base.exists() else []


def _cloud_slugs(a, remote: bool = False) -> list[str]:
    """Companies to sync. With `remote` (pull), companies that exist only in the cloud are included, so a new
    computer or Claude cloud session can fetch them."""
    cloud = []
    if remote and (getattr(a, "all", False) or not load_company(a.company, required=False)):
        cloud = [c["company"] for c in cloud_json("GET", "/companies").get("companies") or []
                 if re.fullmatch(r"[a-z0-9][a-z0-9-]{0,63}", c.get("company") or "")]
    if getattr(a, "all", False):
        return sorted(set(_local_slugs()) | set(cloud))
    if a.company and (a.company in cloud or not remote):
        return [a.company] if a.company in cloud else [load_company(a.company, required=True)["_slug"]]
    c = load_company(a.company, required=not cloud)
    return [c["_slug"]] if c else cloud


def _plan_message(e: CloudError) -> str:
    return f"{e} See {server_url()}/pricing" if e.code in ("plan_required", "company_limit", "storage_limit") else str(e)


def _workspace_line(w: dict, current) -> str:
    mark = "*" if w.get("id") == current else " "
    role = "owner" if w.get("role") == "owner" else "member"
    plan = (w.get("plan") or {}).get("name", "?")
    return f"{mark} {w.get('id'):>5}  {w.get('name')}  ({role}, {plan}, {w.get('members')} of {w.get('seats')} people)"


def cmd_cloud_workspaces(a):
    try:
        d = cloud_json("GET", "/workspaces", timeout=15)
    except CloudError as e:
        if e.code == "not_a_member":
            # the chosen workspace is gone: list from the personal one
            cfg = config(); cfg.pop("cloud_workspace", None); save_config(cfg)
            note("you are no longer a member of the workspace in use; switched back to your own workspace")
            d = cloud_json("GET", "/workspaces", timeout=15)
        else:
            die(str(e))
    if a.json:
        print(json.dumps(d, indent=2))
        return
    print("Workspaces (* = in use by this computer):")
    for w in d.get("workspaces") or []:
        print(_workspace_line(w, d.get("current")))
    print("Switch with `ukco cloud use <id>` (or `ukco cloud use personal`).")


def cmd_cloud_use(a):
    want = (a.path or "").strip()
    if not want:
        die("say which workspace: `ukco cloud use <id | owner email | personal>`; list them with `ukco cloud workspaces`")
    cfg = config()
    cfg.pop("cloud_workspace", None)
    save_config(cfg)  # ask the server as the personal workspace, which always works
    try:
        ws = cloud_json("GET", "/workspaces", timeout=15).get("workspaces") or []
    except CloudError as e:
        die(str(e))
    low = want.lower()
    hit = [w for w in ws if (low in ("personal", "mine", "own") and w.get("personal")) or str(w.get("id")) == want
           or (w.get("owner_email") or "").lower() == low or (w.get("name") or "").lower() == low]
    if len(hit) != 1:
        die(f"no single workspace matches '{want}'. Run `ukco cloud workspaces` and use its id.")
    w = hit[0]
    cfg = config()
    if not w.get("personal"):
        cfg["cloud_workspace"] = {"server_url": server_url(), "id": w["id"], "name": w.get("name"),
                                  "owner_email": w.get("owner_email")}
    save_config(cfg)
    try:
        _remember_account(cloud_json("GET", "/me", timeout=15))
    except CloudError:
        pass
    print(f"This computer now uses the workspace {w.get('name')} (id {w['id']}, "
          f"{'owner' if w.get('role') == 'owner' else 'member'}, {(w.get('plan') or {}).get('name')} plan).")
    if (w.get("plan") or {}).get("cloud"):
        print("Run `ukco cloud sync` to pull its companies and push yours.")
    else:
        print("Its plan keeps knowledge on each computer only; nothing is synced.")


def _notify_emails() -> list[str]:
    """The addresses in the local notify_email setting (one, or several separated by commas)."""
    raw = str(config().get("notify_email") or "")
    return [x for x in dict.fromkeys(x.strip() for x in re.split(r"[,;\s]+", raw)) if x]


def cmd_cloud_mail_list(a):
    """The workspace's mail list from the cloud. With --recipients: who the plugin's emails go to, i.e. the local
    notify_email addresses plus the cloud list; signed out, offline or refused, notify_email alone (never fails)."""
    local = _notify_emails()
    cloud, ws, problem = [], None, None
    if not load_token():
        problem = "not signed in to uk-company cloud"
    else:
        try:
            d = cloud_json("GET", "/workspaces/current/mail-list", timeout=15)
            cloud = [str(x) for x in d.get("mail_list") or [] if isinstance(x, str) and "@" in x]
            ws = d.get("workspace")
        except CloudError as e:
            problem = str(e)
    if not a.recipients:
        if problem:
            die(problem if load_token() else f"{problem}: run `ukco login`")
        if a.json:
            print(json.dumps({"workspace": ws, "mail_list": cloud}, indent=2))
        else:
            print(", ".join(cloud) if cloud else "The workspace's mail list is empty.")
        return
    seen, to = set(), []
    for x in local + cloud:
        if x.lower() not in seen:
            seen.add(x.lower()); to.append(x)
    out = {"to": to, "notify_email": local, "mail_list": cloud, "workspace": ws,
           "source": "notify_email + cloud mail list" if not problem else "notify_email only", "note": problem}
    if a.json:
        print(json.dumps(out, indent=2))
        return
    if problem:
        note(f"cloud mail list not used ({problem}); sending to notify_email only")
    print(", ".join(to))


def cmd_cloud(a):
    if a.action == "mail-list":
        return cmd_cloud_mail_list(a)
    if a.action in ("workspaces", "use"):
        if not load_token():
            die("not signed in to uk-company cloud: run `ukco login` (or /uk-company:setup)")
        return cmd_cloud_workspaces(a) if a.action == "workspaces" else cmd_cloud_use(a)
    if a.action == "resolve":
        c = load_company(a.company, required=True)
        d = company_dir(c["_slug"])
        if not a.path:
            left = sorted(p.relative_to(d / ".conflicts").as_posix() for p in (d / ".conflicts").rglob("*.cloud-v*"))
            print("\n".join(left) if left else "No unresolved conflicts.")
            return
        gone = list((d / ".conflicts").glob(f"{a.path}.cloud-v*"))
        if not gone:
            die(f"no conflict copy for {a.path}")
        for p in gone:
            p.unlink()
        print(f"Marked {a.path} as merged. Run `ukco cloud push` to upload it.")
        return
    if a.action == "status":
        signed = bool(load_token())
        acc = config().get("cloud_account") or {}
        rows = []
        for slug in _local_slugs() if a.all else [c["_slug"] for c in [load_company(a.company, required=False)] if c]:
            d = company_dir(slug)
            st = _sync_state(d)
            changed = [r for r, p in _sync_files(d).items()
                       if (st["files"].get(r) or {}).get("sha256") != _sha_bytes(p.read_bytes())]
            rows.append({"company": slug, "synced_at": st.get("synced_at"), "local_changes": len(changed)})
        out = {"server_url": server_url(), "signed_in": signed, "email": acc.get("email"), "plan": acc.get("plan"),
               "workspace": (cloud_workspace() or {}).get("name") or acc.get("workspace"),
               "workspace_id": _ws_id() or acc.get("workspace_id"), "cloud": cloud_enabled(), "companies": rows}
        if a.json:
            print(json.dumps(out, indent=2))
            return
        if not signed:
            print(f"Not signed in: knowledge is local only ({HOME}). Run `ukco login` to sign in.")
        elif not out["cloud"]:
            print(f"Signed in as {acc.get('email')} on the {acc.get('plan') or 'free'} plan: knowledge is local only. "
                  f"Choose a cloud plan at {server_url()}/pricing, then run `ukco whoami` to refresh.")
        else:
            print(f"Signed in as {acc.get('email')} ({acc.get('plan')} plan).")
        if signed and out["workspace"]:
            print(f"Workspace: {out['workspace']} (id {out['workspace_id']}).")
        for r in rows:
            print(f"  {r['company']}: last sync {_local_ts(r['synced_at']) or 'never'}, {r['local_changes']} local change(s)")
        return
    if not load_token():
        if a.quiet:
            return
        die("not signed in to uk-company cloud: run `ukco login` (or /uk-company:setup)")
    if not cloud_enabled():
        try:
            _remember_account(cloud_json("GET", "/me", timeout=15))
        except CloudError as e:
            if a.quiet:
                return
            die(str(e))
        if not cloud_enabled():
            if a.quiet:
                return
            die(f"your plan keeps knowledge on this computer only. Choose Starter or Pro at {server_url()}/pricing")
    total = {"pulled": 0, "pushed": 0, "conflicts": []}
    try:
        slugs = _cloud_slugs(a, remote=a.action in ("pull", "sync"))
    except CloudError as e:
        if a.quiet:
            return
        die(str(e))
    for slug in slugs:
        try:
            if a.action in ("pull", "sync"):
                r = cloud_pull(slug)
                total["pulled"] += len(r["pulled"])
                total["conflicts"] += r["conflicts"]
                if not a.quiet and r["pulled"]:
                    print(f"{slug}: pulled {', '.join(r['pulled'])}")
            if a.action in ("push", "sync"):
                r = cloud_push(slug)
                total["pushed"] += len(r["pushed"])
                total["conflicts"] += [f"{slug}/{x}: not uploaded" for x in r["conflicts"]
                                       if not any(x in c for c in total["conflicts"])]
                if not a.quiet and r["pushed"]:
                    print(f"{slug}: pushed {', '.join(r['pushed'])}")
        except CloudError as e:
            if e.status == 401:
                delete_token()
                _forget_account()
            if a.quiet:
                return
            if e.code == "not_a_member":
                die("you are no longer a member of the workspace in use; run `ukco cloud use personal`")
            die(f"{slug}: {_plan_message(e)}")
    cfg = config()
    if not cfg.get("active") and slugs and (company_dir(slugs[0]) / "profile.json").exists():
        cfg["active"] = slugs[0]
        save_config(cfg)
    if a.quiet:
        return
    print(f"Cloud {a.action} done: {total['pulled']} pulled, {total['pushed']} pushed.")
    for c in total["conflicts"]:
        print(f"  CONFLICT: {c}")
    if total["conflicts"]:
        print("  The file changed here and in the cloud. Both copies were kept: the cloud copy is in .conflicts/.\n"
              "  Merge the cloud copy into the local file, run `ukco cloud resolve <path>`, then `ukco cloud push`.")


# ---------------------------------------------------------- UK Company Drive
DRIVE_MAX_BYTES = 100 * 1024 * 1024
DRIVE_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{21}")


def _fmt_bytes(n) -> str:
    n = int(n or 0)
    if n < 1024:
        return f"{n} bytes"
    if n < 1048576:
        return f"{n / 1024:.1f} KB"
    if n < 1073741824:
        return f"{n / 1048576:.1f} MB"
    return f"{n / 1073741824:.2f}".rstrip("0").rstrip(".") + " GB"


def _drive_get(params: dict | None = None) -> dict:
    q = urllib.parse.urlencode({k: v for k, v in (params or {}).items() if v not in (None, "")})
    return cloud_json("GET", "/drive" + (f"?{q}" if q else ""), timeout=30)


def _drive_fail(e: CloudError):
    if e.status == 401:
        delete_token()
        _forget_account()
        die("the cloud sign-in was removed or expired; run `ukco login` again")
    if e.code == "not_a_member":
        die("you are no longer a member of the workspace in use; run `ukco cloud use personal`")
    if e.code in ("drive_plan_required", "drive_full", "drive_storage_limit", "company_limit"):
        die(f"{e} See {server_url()}/pricing", 3)
    die(str(e))


def _drive_resolve(ref: str) -> dict:
    """A document by its id, or by its path: <company or general>/<folder...>/<name>."""
    ref = ref.strip().strip("/")
    if DRIVE_ID.fullmatch(ref):
        return cloud_json("GET", f"/drive/files/{ref}?meta=1", timeout=30)["file"]
    if "/" not in ref:
        die(f"'{ref}' is neither a document id nor a path like general/<name> or <company>/<folder>/<name>")
    parent, name = ref.rsplit("/", 1)
    d = _drive_get({"path": parent})
    hit = [f for f in d.get("files") or [] if f["name"].lower() == name.lower()]
    if not hit:
        die(f"no document called '{name}' in {parent}. List it with `ukco drive ls {parent}`")
    return hit[0]


def _drive_where(f: dict) -> str:
    return "/".join(x for x in (f.get("company"), f.get("folder")) if x)


def cmd_drive(a):
    if not load_token():
        die("not signed in to uk-company cloud: run `ukco login` (or /uk-company:setup)", 3)
    try:
        if a.action == "ls":
            d = _drive_get({"path": (a.path or "").strip("/")}) if a.path else _drive_get()
            if a.json:
                print(json.dumps(d, indent=2))
                return
            u, plan = d.get("usage") or {}, d.get("plan") or {}
            if not a.path:
                limit = f"{_fmt_bytes(u.get('limit'))}" if u.get("included") else "none on this plan"
                print(f"UK Company Drive ({plan.get('name')} plan): {_fmt_bytes(u.get('used'))} used of {limit}, "
                      f"{u.get('files', 0)} document(s).")
                if not u.get("included"):
                    print(f"The {plan.get('name')} plan has no Drive storage; documents already there stay readable. "
                          f"See {server_url()}/pricing")
            else:
                print(f"{d.get('path')}/")
            for f in d.get("folders") or []:
                print(f"  {f['path'] + '/':<40} {f.get('files', 0)} document(s), {_fmt_bytes(f.get('bytes'))}")
            for f in d.get("files") or []:
                when = dt.datetime.fromtimestamp(f["updated_at"]).strftime("%Y-%m-%d %H:%M")
                print(f"  {f['id']}  {when}  {_fmt_bytes(f['size']):>9}  {f['name']}")
            if not a.path and d.get("recent"):
                print("Recent:")
                for f in d["recent"][:5]:
                    print(f"  {f['id']}  {_drive_where(f)}/{f['name']}  ({_fmt_bytes(f['size'])})")
            if a.path and not (d.get("folders") or d.get("files")):
                print("  (empty)")
            return
        if a.action == "put":
            src = Path(a.path or "").expanduser()
            if not a.path or not src.is_file():
                die(f"no such file: {a.path}")
            size = src.stat().st_size
            if size > DRIVE_MAX_BYTES:
                die(f"{src.name} is {_fmt_bytes(size)}; the Drive takes documents up to {_fmt_bytes(DRIVE_MAX_BYTES)}")
            u = _drive_get().get("usage") or {}
            if not u.get("included"):
                die(f"the workspace's plan does not include UK Company Drive (Starter and Pro do). See {server_url()}/pricing", 3)
            if u.get("used", 0) + size > u.get("limit", 0):
                die(f"not enough Drive space: {_fmt_bytes(u.get('limit', 0) - u.get('used', 0))} left, "
                    f"{src.name} is {_fmt_bytes(size)}. See {server_url()}/pricing", 3)
            company = (a.company or config().get("active") or "general").strip().lower()
            loc = "/".join(x for x in (company, (a.folder or "").strip("/")) if x)
            q = urllib.parse.urlencode({"path": loc, "name": a.name or src.name, **({"replace": "1"} if a.replace else {})})
            with open(src, "rb") as fh:
                _, _, raw = cloud_http("POST", f"/drive/files?{q}", fh, headers={"Content-Length": str(size)}, timeout=900)
            f = json.loads(raw)["file"]
            if a.json:
                print(json.dumps(f, indent=2))
            else:
                renamed = f" (saved as {f['name']}: that name was taken)" if f["name"] != (a.name or src.name) else ""
                print(f"Uploaded to UK Company Drive: {_drive_where(f)}/{f['name']} ({_fmt_bytes(f['size'])}), id {f['id']}{renamed}")
                print(f"  {server_url()}/drive/view/{f['id']}")
            return
        if a.action == "get":
            if not a.path:
                die("say which document: `ukco drive get <id | company/folder/name>`")
            f = _drive_resolve(a.path)
            out = Path(a.out).expanduser() if a.out else Path.cwd() / f["name"]
            if out.is_dir():
                out = out / f["name"]
            if out.exists() and not a.force:
                die(f"{out} already exists; use --out <path> or --force")
            tmp = out.with_name(f".{out.name}.part")
            with open(tmp, "wb") as fh:
                cloud_http("GET", f"/drive/files/{f['id']}", sink=fh, timeout=900)
            if _sha_bytes(tmp.read_bytes()) != f["sha256"]:
                tmp.unlink()
                die("the download did not match the document's checksum; try again")
            tmp.replace(out)
            print(json.dumps({"saved": str(out), **f}, indent=2) if a.json else f"Saved {_drive_where(f)}/{f['name']} to {out}")
            return
        if a.action == "rm":
            if not a.path:
                die("say which document: `ukco drive rm <id | company/folder/name>`")
            f = _drive_resolve(a.path)
            cloud_json("DELETE", f"/drive/files/{f['id']}", timeout=30)
            print(f"Deleted {_drive_where(f)}/{f['name']} from UK Company Drive.")
            return
        if a.action == "mkdir":
            if not a.path or "/" not in a.path.strip("/"):
                die("say where: `ukco drive mkdir <company or general>/<folder>`")
            d = cloud_json("POST", "/drive/folders", {"path": a.path.strip("/")}, timeout=30)
            print(f"Folder ready: {d.get('path')}/")
            return
    except CloudError as e:
        _drive_fail(e)


def maybe_background_sync():
    """SessionStart: start a detached `cloud sync --quiet` on cloud plans; never waits, never fails."""
    try:
        if not cloud_enabled() or not load_company(required=False):
            return
        import subprocess
        subprocess.Popen([sys.executable, os.path.abspath(__file__), "cloud", "sync", "--quiet"],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    except Exception:
        pass


# ------------------------------------------------------------------ local
# `ukco local`: a small read-only web server on this computer, so the website can show the knowledge kept in
# $UKCO_HOME without uploading it (the Free plan's way to read it in the browser). It listens on 127.0.0.1 only,
# answers only requests that carry its random token, and only to the uk-company website (CORS). The token travels in
# the URL fragment (#port=...&token=...), which browsers never send to the website's server.
LOCAL_SITE = DEFAULT_SERVER_URL
LOCAL_IDLE_SECONDS = 2 * 3600
LOCAL_SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")


def _local_origin_ok(origin: str) -> bool:
    if origin == LOCAL_SITE:
        return True
    if os.environ.get("UKCO_DEV") == "1":
        return bool(re.fullmatch(r"http://(localhost|127\.0\.0\.1)(:\d{1,5})?", origin))
    return False


def _local_companies() -> list[dict]:
    out = []
    for slug in _local_slugs():
        if not LOCAL_SLUG.fullmatch(slug):
            continue
        c = load_company(slug, required=False) or {}
        files = _sync_files(company_dir(slug))
        st = [p.stat() for p in files.values()]
        out.append({"company": slug, "name": c.get("name") or slug, "number": c.get("number"),
                    "files": len(files), "bytes": sum(x.st_size for x in st),
                    "updated_at": int(max((x.st_mtime for x in st), default=0))})
    return out


def _local_company_dir(slug: str) -> Path | None:
    if not LOCAL_SLUG.fullmatch(slug or "") or slug not in _local_slugs():
        return None
    base = (HOME / "companies").resolve()
    d = (base / slug).resolve()
    return d if d.parent == base and d.is_dir() else None


def _local_file(slug: str, rel: str) -> Path | None:
    """The file for a relative path, or None. Same rules as cloud sync: safe segments only, no dot-dot, at most six
    levels, no symlinks, and the resolved path must stay inside the company folder."""
    d = _local_company_dir(slug)
    parts = (rel or "").split("/")
    if not d or len(rel) > 300 or len(parts) > 6 or not all(SYNC_SEG.fullmatch(x) and x not in (".", "..") for x in parts):
        return None
    if parts[0] in SYNC_SKIP_TOP or parts[0] == SYNC_STATE:
        return None
    p = d.joinpath(*parts)
    try:
        r = p.resolve(strict=True)
    except (OSError, RuntimeError):
        return None
    if p.is_symlink() or not r.is_file() or d not in r.parents or r.stat().st_size > SYNC_MAX_BYTES:
        return None
    return r


def _local_company_summary(slug: str) -> dict | None:
    d = _local_company_dir(slug)
    if not d:
        return None
    c = load_company(slug, required=False) or {}
    profile = {k: c.get(k) for k in ("name", "number", "ard", "incorporation_date", "vat_registered", "paye_registered")}
    deadlines, problem = [], None
    if c.get("incorporation_date"):
        try:
            deadlines = [e for e in build_events(c, TODAY - dt.timedelta(days=60), TODAY + dt.timedelta(days=180))
                         if e["category"] != "bookkeeping" or e.get("days_left", 99) <= 7][:30]
        except Exception as e:  # a half-filled profile must not break the page
            problem = f"deadlines could not be worked out: {e}"
    else:
        problem = "the profile has no incorporation date yet (ask Claude to finish /uk-company:setup)"
    files = [{"path": r, "size": p.stat().st_size, "updated_at": int(p.stat().st_mtime)}
             for r, p in _sync_files(d).items()]
    return {"company": slug, "profile": profile, "deadlines": deadlines, "deadlines_problem": problem,
            "today": TODAY.isoformat(), "files": files}


def cmd_local(a):
    import hmac
    import secrets
    import threading
    import time
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    token = secrets.token_urlsafe(32)
    idle = float(os.environ.get("UKCO_LOCAL_IDLE_SECONDS") or LOCAL_IDLE_SECONDS)
    last = [time.time()]

    class Handler(BaseHTTPRequestHandler):
        server_version = "ukco-local"
        sys_version = ""

        def log_message(self, fmt, *args):  # quiet: the paths name the user's files
            pass

        def _cors(self) -> bool:
            origin = self.headers.get("Origin")
            if origin is None:
                return True  # not a browser page (e.g. curl); the token is still required
            if not _local_origin_ok(origin):
                return False
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            return True

        def _host_ok(self) -> bool:
            # refuses DNS-rebinding: a browser that reaches us through another host name sends that name here
            host = (self.headers.get("Host") or "").lower()
            return host in (f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}")

        def _send(self, status: int, body: dict, cors: bool = True):
            raw = json.dumps(body).encode()
            self.send_response(status)
            if cors:
                self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self):  # CORS and Private Network Access preflight; carries no token
            ok = self._host_ok() and _local_origin_ok(self.headers.get("Origin") or "")
            self.send_response(204 if ok else 403)
            if ok:
                self._cors()
                self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Authorization")
                self.send_header("Access-Control-Max-Age", "600")
                if self.headers.get("Access-Control-Request-Private-Network") == "true":
                    self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def _refuse(self, status: int, code: str):
            self._send(status, {"error": code})

        def do_GET(self):
            if not self._host_ok():
                return self._send(403, {"error": "bad_host"}, cors=False)
            origin = self.headers.get("Origin")
            if origin is not None and not _local_origin_ok(origin):
                return self._send(403, {"error": "origin_not_allowed"}, cors=False)
            m = re.fullmatch(r"Bearer\s+(\S+)", self.headers.get("Authorization") or "")
            if not m or not hmac.compare_digest(m.group(1).encode(), token.encode()):
                return self._refuse(401, "bad_token")
            last[0] = time.time()
            u = urllib.parse.urlsplit(self.path)
            q = urllib.parse.parse_qs(u.query)
            parts = [urllib.parse.unquote(x) for x in u.path.strip("/").split("/")]
            try:
                if parts == ["api", "health"]:
                    return self._send(200, {"ok": True, "version": VERSION, "home": str(HOME)})
                if parts == ["api", "companies"]:
                    return self._send(200, {"companies": _local_companies(), "active": config().get("active")})
                if len(parts) == 3 and parts[:2] == ["api", "companies"]:
                    s = _local_company_summary(parts[2])
                    return self._send(200, s) if s else self._refuse(404, "not_found")
                if len(parts) == 4 and parts[:2] == ["api", "companies"] and parts[3] == "file":
                    rel = (q.get("path") or [""])[0]
                    p = _local_file(parts[2], rel)
                    if not p:
                        return self._refuse(404, "not_found")
                    st = p.stat()
                    text = p.read_bytes().decode("utf-8", errors="replace")
                    return self._send(200, {"company": parts[2], "path": rel, "size": st.st_size,
                                            "updated_at": int(st.st_mtime), "content": text})
                return self._refuse(404, "not_found")
            except Exception:
                return self._refuse(500, "error")

        def _read_only(self):
            self._send(405, {"error": "read_only"})

        do_POST = do_PUT = do_DELETE = do_PATCH = _read_only

    try:
        srv = ThreadingHTTPServer(("127.0.0.1", a.port or 0), Handler)
    except OSError as e:
        die(f"could not listen on 127.0.0.1:{a.port}: {e}. Try another --port, or leave it out to pick a free one.")
    srv.daemon_threads = True
    port = srv.server_address[1]
    # UKCO_DEV=1 (website development) opens the page on the server in UKCO_SERVER_URL, e.g. http://localhost:4173
    site = (os.environ.get("UKCO_LOCAL_SITE") or (server_url() if os.environ.get("UKCO_DEV") == "1" else LOCAL_SITE)).rstrip("/")
    link = f"{site}/local#port={port}&token={token}"

    def watch_idle():
        while True:
            time.sleep(min(30.0, max(0.2, idle / 4)))
            if time.time() - last[0] > idle:
                print(f"No requests for {idle / 3600:.1f} hours: stopping.", flush=True)
                srv.shutdown()
                return

    threading.Thread(target=watch_idle, daemon=True).start()
    print(f"Serving the knowledge in {HOME} to this computer's browser only (127.0.0.1:{port}, read-only).")
    print(f"Open: {link}")
    print("The page opened in your browser." if _open_browser(link, a.no_browser) else "Open the link above in your browser.")
    print("Stops after 2 hours without use. Press Ctrl-C to stop now.", flush=True)
    try:
        srv.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        srv.server_close()


# ------------------------------------------------------------------ hook
def cmd_hook(a):
    """SessionStart hook: short reminder from the local cache only (no network); never fails. On a cloud plan it
    also starts a detached background sync, which this hook does not wait for."""
    maybe_background_sync()
    try:
        c = load_company(required=False)
        try:
            kmsg, kctx = knowledge_hook_note()
        except Exception:
            kmsg, kctx = "", ""
        if not c or not c.get("incorporation_date"):
            if kmsg or c:
                head = "UK company (no profile yet - run /uk-company:setup)" if not c else \
                    f"UK company {c.get('name')}: profile incomplete - run /uk-company:setup"
                print(json.dumps({"systemMessage": head + ("\n" + kmsg if kmsg else ""),
                                  "hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": kctx}}))
            return
        events = [e for e in build_events(c, TODAY - dt.timedelta(days=120), TODAY + dt.timedelta(days=a.days))]
        urgent = [e for e in events if e["category"] != "bookkeeping" or e["days_left"] <= 3]
        news = recent_update_note()
        if not urgent and not news and not kmsg:
            return
        over = [e for e in urgent if e["days_left"] < 0]
        lines = [f"{'OVERDUE' if e['days_left'] < 0 else str(e['days_left']) + 'd'}: {e['date']} {e['title']}"
                 for e in urgent[:8]]
        head = f"UK compliance — {c['name']}: {len(over)} overdue, {len(urgent) - len(over)} due in {a.days} days"
        msg = head + "\n" + "\n".join("  • " + l for l in lines)
        ctx = (f"[uk-company plugin] Upcoming statutory deadlines for the user's UK company {c['name']} "
               f"(today {TODAY}). Mention these briefly to the user at a natural point if relevant, in their language; "
               f"overdue items are urgent. Ids can be marked done with `ukco.py done <id>`.\n"
               + "\n".join(f"- {e['date']} ({e['days_left']:+d}d) [{e['authority']}] {e['title']} (id {e['id']})"
                           for e in urgent))
        if kmsg:
            msg += "\n" + kmsg
            ctx += "\n\n" + kctx
        if news:
            msg += "\n  • New UK tax/company law updates this week: see ~/.ukco/updates/latest.md"
            ctx += "\n\n[uk-company plugin] Recent official updates found by the weekly job (already applied where " \
                   "marked). Take them into account:\n" + news
        print(json.dumps({"systemMessage": msg,
                          "hookSpecificOutput": {"hookEventName": "SessionStart", "additionalContext": ctx}}))
    except Exception as e:  # never break the session
        print(json.dumps({"systemMessage": f"uk-company reminder skipped: {e}"}))


# ------------------------------------------------------------------- cli
def main(argv=None):
    p = argparse.ArgumentParser(prog="ukco", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--company", help="company slug (default: active)")
    sp = p.add_subparsers(dest="cmd", required=True)

    s = sp.add_parser("init", help="create/update a company profile")
    s.add_argument("--name"); s.add_argument("--number"); s.add_argument("--incorporation-date", dest="incorporation_date")
    s.add_argument("--json", help="JSON object of profile fields"); s.add_argument("--set", nargs="*", help="key=value")
    s.add_argument("--activate", action="store_true"); s.set_defaults(fn=cmd_init)

    s = sp.add_parser("profile", help="show/update the active profile")
    s.add_argument("--set", nargs="*", help="key=value"); s.set_defaults(fn=cmd_profile)

    s = sp.add_parser("companies", help="list companies / switch active"); s.add_argument("--use")
    s.set_defaults(fn=cmd_companies)

    s = sp.add_parser("ch-sync", help="pull data from Companies House API (needs COMPANIES_HOUSE_API_KEY)")
    s.add_argument("number"); s.add_argument("--activate", action="store_true"); s.set_defaults(fn=cmd_ch_sync)

    for name, fn in (("deadlines", cmd_deadlines),):
        s = sp.add_parser(name, help="list upcoming & overdue deadlines")
        s.add_argument("--days", type=int, default=120); s.add_argument("--since")
        s.add_argument("--overdue-days", type=int, default=120)
        s.add_argument("--category", help="comma list: accounts,corporation_tax,companies_house,vat,payroll,personal_tax,bookkeeping")
        s.add_argument("--no-bookkeeping", action="store_true")
        s.add_argument("--json", action="store_true"); s.add_argument("-v", "--verbose", action="store_true")
        s.set_defaults(fn=fn)

    s = sp.add_parser("done", help="mark deadline ids as done"); s.add_argument("ids", nargs="+")
    s.add_argument("--undo", action="store_true"); s.set_defaults(fn=cmd_done)

    s = sp.add_parser("ics", help="export deadlines to an .ics calendar file (Apple/Google/Outlook)")
    s.add_argument("--out"); s.add_argument("--days", type=int, default=400)
    s.add_argument("--alarms", default="14,3,1", help="reminder days before, comma list")
    s.add_argument("--category"); s.add_argument("--no-bookkeeping", action="store_true"); s.set_defaults(fn=cmd_ics)

    s = sp.add_parser("ct", help="corporation tax calculator"); s.add_argument("--profit", type=float, required=True)
    s.add_argument("--period-days", type=int, default=365); s.add_argument("--associates", type=int, default=0)
    s.add_argument("--json", action="store_true"); s.set_defaults(fn=cmd_ct)

    s = sp.add_parser("personal-tax", help="director income tax + NIC on salary/dividends")
    s.add_argument("--salary", type=float, default=0); s.add_argument("--dividends", type=float, default=0)
    s.add_argument("--other", type=float, default=0); s.add_argument("--year"); s.set_defaults(fn=cmd_personal)

    s = sp.add_parser("salary-dividend", help="optimal director salary/dividend split")
    s.add_argument("--profit", type=float, required=True, help="company profit before director salary")
    s.add_argument("--directors", type=int, default=1); s.add_argument("--other", type=float, default=0)
    s.add_argument("--employment-allowance", action="store_true"); s.add_argument("--associates", type=int, default=0)
    s.add_argument("--retain", type=float, default=0); s.add_argument("--year"); s.add_argument("--json", action="store_true")
    s.set_defaults(fn=cmd_salary_dividend)

    s = sp.add_parser("vat-calc", help="VAT return boxes / flat rate")
    s.add_argument("--sales-net", type=float, default=0); s.add_argument("--purchases-net", type=float, default=0)
    s.add_argument("--output-vat", type=float); s.add_argument("--input-vat", type=float, default=0)
    s.add_argument("--flat-rate", type=float, help="flat rate %%"); s.add_argument("--goods-costs", type=float, default=0)
    s.add_argument("--months", type=int, default=3); s.set_defaults(fn=cmd_vat_calc)

    s = sp.add_parser("rates", help="show tax rates in use"); s.add_argument("--year"); s.set_defaults(fn=cmd_rates)

    s = sp.add_parser("ledger", help="bookkeeping ledger")
    s.add_argument("action", choices=["import", "add", "list", "set", "rule", "categories", "report"])
    s.add_argument("file", nargs="?"); s.add_argument("--account", default="bank")
    s.add_argument("--date-col"); s.add_argument("--desc-col"); s.add_argument("--amount-col")
    s.add_argument("--in-col"); s.add_argument("--out-col"); s.add_argument("--date-format")
    s.add_argument("--invert", action="store_true", help="flip sign (if export shows spending as positive)")
    s.add_argument("--date"); s.add_argument("--description"); s.add_argument("--amount", type=float)
    s.add_argument("--category"); s.add_argument("--vat", type=float); s.add_argument("--notes")
    s.add_argument("--uncategorised", action="store_true"); s.add_argument("--limit", type=int, default=200)
    s.add_argument("--from", dest="from_"); s.add_argument("--to"); s.add_argument("--json", action="store_true")
    s.add_argument("--items", nargs="*", default=[], help="for set: id=category[:vat]")
    s.add_argument("--pattern"); s.add_argument("--sign", choices=["in", "out"]); s.add_argument("--vat-rate", type=float)
    s.set_defaults(fn=cmd_ledger)

    s = sp.add_parser("config", help="show/set global settings (notify_email, plugin_source_dir)")
    s.add_argument("--set", nargs="*", help="key=value"); s.set_defaults(fn=cmd_config)

    s = sp.add_parser("rates-set", help="change one rate with an official source (weekly update job)")
    s.add_argument("path", help="dotted path, e.g. years.2026-27.dividend_tax.basic")
    s.add_argument("value", help="JSON value"); s.add_argument("--source", required=True); s.add_argument("--note")
    s.add_argument("--dry-run", action="store_true"); s.set_defaults(fn=cmd_rates_set)

    s = sp.add_parser("watch-profiles", help="list each company's watch profile (one folder per company)")
    s.set_defaults(fn=cmd_watch_profiles)

    s = sp.add_parser("email-html", help="render a plugin email (reminders, weekly digest) from a JSON spec")
    s.add_argument("spec", help="JSON spec file, or - for stdin (see render_email)")
    s.add_argument("--out", help="write the HTML here"); s.add_argument("--text-out", dest="text_out", help="write plain text here")
    s.set_defaults(fn=cmd_email_html)

    s = sp.add_parser("updates", help="watch official GOV.UK sources for changes")
    s.add_argument("action", choices=["fetch", "commit", "status"]); s.add_argument("--json", action="store_true")
    s.add_argument("--since-days", dest="since_days", type=int,
                   help="fetch without saved state: report only items/pages updated in the last N days (cloud runs)")
    s.set_defaults(fn=cmd_updates)

    s = sp.add_parser("knowledge", help="compact company knowledge built from email (INDEX.md + topic files)")
    s.add_argument("action", choices=["path", "index", "show", "list", "status", "topics", "log", "recent", "adopt",
                                      "put", "pull", "delete"],
                   help="put/pull: no-ops kept for old scripts (knowledge is local only)")
    s.add_argument("args", nargs="*", help="show/put/delete: <topic> (INDEX for INDEX.md)")
    s.add_argument("--json", help="log: JSON object or list {id,date,from,subject,topic,action}")
    s.add_argument("--json-file", dest="json_file", help="log: read the JSON from this file (avoids shell quoting)")
    s.add_argument("--days", type=int, default=7, help="recent: look-back days")
    s.set_defaults(fn=cmd_knowledge)

    s = sp.add_parser("mailwatch", help="hourly mail-watch state (seen ids, last check, alerts)")
    s.add_argument("action", choices=["state", "seen", "is-seen", "mark-checked", "alert", "alerts", "ack"])
    s.add_argument("args", nargs="*", help="seen/is-seen: message ids; alert: text")
    s.add_argument("--at", help="mark-checked: ISO timestamp (default now)")
    s.add_argument("--overlap-hours", type=int, default=3, dest="overlap_hours")
    s.add_argument("--since", help="alerts: only those after this ISO timestamp")
    s.add_argument("--all", action="store_true", help="alerts: include acknowledged")
    s.add_argument("--level", default="urgent", choices=["urgent", "info"], help="alert: severity (default urgent)")
    s.set_defaults(fn=cmd_mailwatch)

    s = sp.add_parser("login", help="sign in to uk-company cloud (opens the browser)")
    s.add_argument("--start", action="store_true", help="only start: open the browser and print the code")
    s.add_argument("--wait", action="store_true", help="only wait for the approval started with --start")
    s.add_argument("--timeout", type=float, default=600, help="seconds to wait for approval (default 600)")
    s.add_argument("--no-browser", action="store_true", dest="no_browser", help="print the link, do not open it")
    s.add_argument("--force", action="store_true", help="sign in again even if already signed in")
    s.add_argument("--name", help="name shown on the website for this sign-in")
    s.set_defaults(fn=cmd_login)

    s = sp.add_parser("logout", help="sign out of uk-company cloud (local knowledge stays)")
    s.set_defaults(fn=cmd_logout)

    s = sp.add_parser("whoami", help="cloud account, plan and usage"); s.add_argument("--json", action="store_true")
    s.set_defaults(fn=cmd_whoami)

    s = sp.add_parser("cloud", help="sync company knowledge with uk-company cloud (Starter / Pro plans)")
    s.add_argument("action", choices=["status", "pull", "push", "sync", "resolve", "workspaces", "use", "mail-list"])
    s.add_argument("path", nargs="?", help="resolve: the merged file, e.g. knowledge/INDEX.md (none: list conflicts); "
                                           "use: workspace id, owner email or 'personal'")
    s.add_argument("--all", action="store_true", help="every company in the store, not only the active one")
    s.add_argument("--quiet", action="store_true", help="no output, never fail (background use)")
    s.add_argument("--recipients", action="store_true",
                   help="mail-list: everyone the plugin's emails go to (notify_email + the cloud mail list; "
                        "notify_email only when signed out or offline)")
    s.add_argument("--json", action="store_true")
    s.set_defaults(fn=cmd_cloud)

    s = sp.add_parser("drive", help="UK Company Drive: the workspace's documents (letters, receipts, statements; Starter / Pro)",
                      description="ls [path] | put <file> [--company slug|general] [--folder F] | get <id|path> [--out P] | "
                                  "rm <id|path> | mkdir <company>/<folder>. Paths look like acme-ltd/HMRC/letter.pdf; "
                                  "'general' is the folder for documents of no particular company.")
    s.add_argument("action", choices=["ls", "put", "get", "rm", "mkdir"])
    s.add_argument("path", nargs="?", help="ls/mkdir: a folder; put: the local file; get/rm: a document id or path")
    s.add_argument("--company", dest="company_sub", help="put: company folder (slug, or 'general'; default: the active company)")
    s.add_argument("--folder", help="put: folder inside the company folder, e.g. HMRC or 'Bank/2026' (created if missing)")
    s.add_argument("--name", help="put: name to store it under (default: the file's name)")
    s.add_argument("--replace", action="store_true", help="put: overwrite a document of the same name (owner only)")
    s.add_argument("--out", help="get: where to save (file or directory; default: current directory)")
    s.add_argument("--force", action="store_true", help="get: overwrite an existing local file")
    s.add_argument("--json", action="store_true")
    s.set_defaults(fn=cmd_drive)

    s = sp.add_parser("local", help="show the knowledge on this computer on the website (read-only, 127.0.0.1 only)")
    s.add_argument("--port", type=int, default=0, help="port to listen on (default: a free one)")
    s.add_argument("--no-browser", action="store_true", dest="no_browser", help="print the link, do not open it")
    s.set_defaults(fn=cmd_local)

    s = sp.add_parser("hook-session-start", help=argparse.SUPPRESS); s.add_argument("--days", type=int, default=30)
    s.set_defaults(fn=cmd_hook)

    a = p.parse_args(argv)
    if getattr(a, "company_sub", None):
        a.company = a.company_sub
    a.fn(a)


if __name__ == "__main__":
    main()
