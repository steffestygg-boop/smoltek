"""Refresh source-stamped NGM quotations, platform owners and FI positions."""
import argparse
import datetime as dt
from html import unescape
import json
from pathlib import Path
import re
import subprocess
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

DATA = Path(__file__).resolve().parents[1] / "data"
LOCAL_TZ = ZoneInfo("Europe/Stockholm")
HISTORY = "https://stockanalysis.com/quote/ngm/SMOL/history/"
SCANNER = "https://scanner.tradingview.com/sweden/scan"
BORSKOLLEN = "https://www.borskollen.se/aktie/smoltek"
FI = "https://www.fi.se/sv/vara-register/fis-marknadsregister/blankning/register/"

def get(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"User-Agent": "Mozilla/5.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    with urlopen(Request(url, data=data, headers=headers), timeout=15) as result:
        return result.read(2_000_000).decode("utf-8")

def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def history_prices(page):
    closes = re.findall(r'\{a:[\d.]+,c:([\d.]+),h:[\d.]+,l:[\d.]+,o:[\d.]+,t:"(\d{4}-\d{2}-\d{2})"', page)
    return {day: float(price) for price, day in closes if float(price) > 0}

def load_history():
    try:
        page = get(HISTORY)
    except OSError:
        page = subprocess.run(
            ["curl", "--fail", "--silent", "--show-error", "--location", "--max-time", "15", HISTORY],
            check=True, capture_output=True, text=True, timeout=16,
        ).stdout
    closes = history_prices(page)
    if not closes:
        raise ValueError("Inga stängningskurser i källsvaret")
    return closes

def refresh_quote():
    path = DATA / "stock_quote.json"
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    today = dt.datetime.now(LOCAL_TZ).date().isoformat()
    closes = {}
    try:
        closes = {day: price for day, price in load_history().items() if day <= today}
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print("Kurshistorik:", error)
    quote = {}
    if closes:
        day = max(closes)
        quote = {"price": closes[day], "price_date": day, "source": "Stock Analysis"}
    try:
        response = json.loads(get(SCANNER, {"symbols": {"tickers": ["NGM:SMOL"]},
                              "columns": ["close|1", "time|1"]}))
        entry = response["data"][0]
        price, epoch = entry["d"]
        stamp = dt.datetime.fromtimestamp(epoch, LOCAL_TZ)
        day = stamp.date().isoformat()
        if (entry["s"] == "NGM:SMOL" and price > 0 and day <= today
                and (not quote or day > quote["price_date"])):
            quote = {"price": price, "price_date": day, "quote_time": stamp.isoformat(),
                     "source": "TradingView / NGM"}
    except (OSError, ValueError, TypeError, KeyError, IndexError) as error:
        print("Intradagskurs:", error)
    if not quote or quote["price_date"] < previous.get("price_date", ""):
        print("Inga nyare kurser. Tidigare kurs bevaras.")
        return
    if (quote["price_date"] == previous.get("price_date") and quote.get("quote_time")
            and quote["quote_time"] < previous.get("quote_time", "")):
        return
    prior_days = sorted((day for day in closes if day < quote["price_date"]), reverse=True)
    if len(prior_days) >= 5:
        baseline = prior_days[4]
        quote.update(baseline_date=baseline, baseline=closes[baseline])
    elif previous.get("price_date") == quote["price_date"] and previous.get("baseline"):
        quote.update(baseline_date=previous["baseline_date"], baseline=previous["baseline"])
    quote["source_url"] = HISTORY
    write_json(path, quote)

def refresh_owners():
    path = DATA / "market.json"
    market = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    try:
        match = re.search(r'"owners":(\{[^}]+\})', get(BORSKOLLEN))
        if not match:
            raise ValueError("Inga ägaruppgifter i svaret")
        data = json.loads(match[1])
        date = data["updatedDateUtc"][:10]
        if date >= market.get("owners", {}).get("date", ""):
            market["owners"] = {"avanza": data["ownersAvanza"], "nordnet": data["ownersNordnet"], "date": date}
    except (OSError, ValueError, KeyError, TypeError) as error:
        print("Ägaruppgifter:", error)
    try:
        table = re.search(r'<table id="aktuella">.*?</table>', get(FI), re.S)
        if not table or table[0].count("<tr>") < 10:
            raise ValueError("FI:s aktuella tabell kunde inte läsas")
        row = next((row for row in re.findall(r"<tr>.*?</tr>", table[0], re.S)
                    if "smoltek" in row.casefold()), None)
        checked = dt.datetime.now(LOCAL_TZ).date().isoformat()
        if row:
            cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
            percent = float(unescape(cells[3]).strip().replace(",", "."))
            market["short"] = {"percent": percent, "date": cells[2].strip(), "checked": checked}
        else:
            market["short"] = {"percent": None, "checked": checked}
    except (OSError, ValueError, IndexError) as error:
        print("FI:s blankningsregister:", error)
    write_json(path, market)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Hämta även ägaruppgifter och blankning")
    refresh_quote()
    if parser.parse_args().full:
        refresh_owners()
