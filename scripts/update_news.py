"""Collect issuer releases and headlines, preserving reviewed Swedish summaries."""
import datetime as dt
import email.utils
import json
import re
import urllib.parse
import urllib.request
from html.parser import HTMLParser
import xml.etree.ElementTree as ET

from news_groups import group_news, headline, language, link_key
from update_market import DATA, LOCAL_TZ, write_json

SLUG = "smoltek-nanotech-holding"
USER_AGENT = "Mozilla/5.0 (compatible; Source-attributed investor digest)"
CATEGORIES = (
    ("Finansiering", r"emission|konvert|teckningsoption|funding|finansiering|vinnova"),
    ("Handel och notering", r"stuttgart|listing|listbyte|ngm"),
    ("Avtal och teknik", r"hyworx|heraeus|partner|patent|kondensator|capacitor"),
    ("Rapporter", r"delårsrapport|interim report|boksluts"),
)

def iso_date(value):
    try:
        return dt.date.fromisoformat(str(value)[:10])
    except ValueError:
        return None

def event(title, date, url, source, verified=False, origin="rubrik"):
    title = re.sub(r"^Smoltek Nanotech Holding AB:\s*", "", title.strip())
    if not title or not url.startswith("https://") or not iso_date(date):
        return None
    kind = next((name for name, pattern in CATEGORIES if re.search(pattern, title, re.I)), "Övrigt")
    return dict(date=date, title=title, category=kind, source=source, url=url,
                verified=verified, origin=origin, summary="")


class MFNListingParser(HTMLParser):
    """Extract dated issuer press links from MFN's public company archive."""
    def __init__(self, slug):
        super().__init__(convert_charrefs=True)
        self.slug = slug
        self.text_before = ""
        self.anchor = None
        self.entries = []

    def handle_starttag(self, tag, attrs):
        if tag != "a" or self.anchor is not None:
            return
        href = dict(attrs).get("href", "")
        full = urllib.parse.urljoin("https://mfn.se", href)
        path = urllib.parse.urlsplit(full).path
        if re.search(r"/a/" + re.escape(self.slug) + r"/[^/]+", path):
            self.anchor = (full, self.text_before[-250:], [])

    def handle_data(self, value):
        if self.anchor is not None:
            self.anchor[2].append(value)
        else:
            self.text_before = (self.text_before + " " + value)[-3000:]

    def handle_endtag(self, tag):
        if tag != "a" or self.anchor is None:
            return
        url, context, fragments = self.anchor
        title = re.sub(r"\s+", " ", " ".join(fragments)).strip()
        matches = re.findall(r"20\d{2}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}", context)
        if title and matches:
            self.entries.append((" ".join(matches[-1].split()), title, url.removesuffix(".iframe")))
        self.text_before = (self.text_before + " " + title)[-3000:]
        self.anchor = None


def issuer_press_events(start, end, slug):
    """Direct publisher archive, independent of Google News indexing."""
    url = "https://mfn.se/all/a/" + slug + ".iframe"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT,
                                                   "Accept": "text/html"})
    try:
        with urllib.request.urlopen(request, timeout=22) as res:
            html_page = res.read(1_800_000).decode("utf-8", errors="replace")
        parsed = MFNListingParser(slug)
        parsed.feed(html_page)
        selected = {}
        for timestamp, title, original in parsed.entries:
            date = iso_date(timestamp)
            if not date or not start <= date <= end:
                continue
            item = event(title, timestamp[:10], original, "MFN · bolagets pressmeddelande",
                         verified=False, origin="bolagsflöde")
            if item:
                item["published_at"] = timestamp
                selected.setdefault(timestamp, {})[original] = item
        results = []
        for batch in selected.values():
            releases = list(batch.values())
            languages = ["en" if re.search(r"'s |’s ", x["title"]) else language(x["title"])
                         for x in releases]
            if len(releases) == 2 and "sv" in languages and languages.count("sv") == 1:
                primary = releases[languages.index("sv")]
                translated = releases[1 - languages.index("sv")]
                primary["match_titles"] = [headline(translated["title"])]
                results.append(primary)
            else:
                results.extend(releases)
        return results, []
    except (OSError, ValueError, UnicodeError) as exc:
        return [], ["MFN-bolagsflödet kunde inte läsas: " + str(exc)[:120]]



def rss_events(queries, first, last):
    found, errors = [], []
    for query in queries:
        url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({
            "q": query, "hl": "sv", "gl": "SE", "ceid": "SE:sv"})
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=22) as reply:
                root = ET.fromstring(reply.read(2_000_000))
            for node in root.findall("./channel/item"):
                title = (node.findtext("title") or "").strip()
                link = (node.findtext("link") or "").strip()
                pub = (node.findtext("pubDate") or "").strip()
                try:
                    date = email.utils.parsedate_to_datetime(pub).astimezone(LOCAL_TZ).date()
                except (TypeError, ValueError, IndexError):
                    continue
                if not first <= date <= last:
                    continue
                source = (node.findtext("source") or "Google News").strip()
                e = event(title, date.isoformat(), link, source)
                if e:
                    found.append(e)
        except (TimeoutError, OSError, ET.ParseError, ValueError) as exc:
            errors.append("RSS-sökning kunde inte läsas: " + str(exc)[:110])
    return found, errors


def refresh():
    now = dt.datetime.now(LOCAL_TZ)
    end = now.date()
    start = end - dt.timedelta(days=90)
    feed_path = DATA / "news.json"
    previous = json.loads(feed_path.read_text(encoding="utf-8"))
    direct, errors = issuer_press_events(start, end, SLUG)
    found, rss_errors = rss_events(['"Smoltek" when:21d'], start, end)
    found = [item for item in found if "smoltek" in item["title"].casefold()]
    if not direct and not found:
        raise RuntimeError("Ingen nyhetskälla kunde hämtas. Tidigare nyheter bevaras.")
    review = json.loads((DATA / "news_review.json").read_text(encoding="utf-8"))
    reviewed = {link_key(url) for url in review["reviewed_urls"]}
    pending = {}
    for item in previous["pending_reviews"] + direct:
        key = link_key(item["url"])
        if item["date"] > review["reviewed_through"] and key not in reviewed:
            pending[key] = {field: item[field] for field in ("date", "title", "url")}
    items = group_news(previous["items"] + direct + found)
    publish(now, items, list(pending.values()), errors + rss_errors)

def publish(now, items, pending, errors):
    items = sorted(items, key=lambda item: (item["date"], item.get("published_at", "")), reverse=True)
    by_week = {}
    for item in items:
        date = iso_date(item["date"])
        key = date.strftime("%G-W%V")
        by_week.setdefault(key, []).append(item)
    weeks = [{"id": key, "events": events} for key, events in by_week.items()]
    active_week = now.strftime("%G-W%V")
    if not weeks or weeks[0]["id"] != active_week:
        weeks.insert(0, {"id": active_week, "events": []})
    weeks[0]["source_errors"] = errors
    weeks[0]["finance_snapshot"] = {
        "emission_status": "Förhöjd finansieringsrisk",
        "explanation": "Konvertibeln förfaller 31 januari. TO 9 kan utnyttjas 1–15 februari 2027.",
        "risk_as_of": "2026-12-08T09:00:00+01:00",
    }
    meta = {"updated_at": now.isoformat(timespec="seconds"), "pending_reviews": pending}
    write_json(DATA / "news.json", dict(meta, items=items))
    write_json(DATA / "weekly_news.json", dict(meta, weeks=weeks))

if __name__ == "__main__":
    refresh()
