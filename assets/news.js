function newsSourceLinks(parent, item) {
  const sources = item.sources || [{url: item.url, source: item.source}, {url: item.additional_source_url}];
  for (const source of sources) {
    if (!source.url?.startsWith('https://')) continue;
    const link = document.createElement('a');
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const publisher = source.source || link.hostname.replace(/^www\./, '');
    link.textContent = publisher.split(' · ')[0] + ' ↗';
    if (source.title) link.title = source.title;
    if (parent.childElementCount) parent.append(document.createTextNode(' · '));
    parent.append(link);
  }
}

(async function loadNewsCards() {
  const host = document.querySelector('#news-list, #news');
  const status = document.getElementById('news-status');
  try {
    const response = await fetch('./data/news.json', {cache: 'no-store'});
    if (!response.ok) throw Error(response.status);
    const data = await response.json();
    if (!data.items?.length) throw Error('Tomt nyhetsflöde');
    const fragment = document.createDocumentFragment();
    for (const item of data.items.slice(0, 9)) {
      const card = document.createElement('article');
      card.className = host.id === 'news-list' ? 'tile' : 'news-card';
      const meta = document.createElement('small');
      meta.textContent = item.date + (item.verified ? ' · Källgranskad' : '');
      const title = document.createElement('h3');
      title.textContent = item.title;
      const disclosure = document.createElement('details');
      const toggle = document.createElement('summary');
      toggle.append(title);
      disclosure.append(toggle);
      card.append(meta, disclosure);
      if (item.summary) {
        const summary = document.createElement('p');
        summary.textContent = item.summary;
        disclosure.append(summary);
      }
      const links = document.createElement('div');
      newsSourceLinks(links, item);
      disclosure.append(links);
      fragment.append(card);
    }
    host.replaceChildren(fragment);
    status.textContent = 'Senast uppdaterat '+new Date(data.updated_at).toLocaleString('sv-SE', {timeZone:'Europe/Stockholm'});
    if (data.pending_reviews?.length) {
      status.append(' · '+data.pending_reviews.length+' bolagsbesked väntar på genomgång av sidan.');
    }
    document.dispatchEvent(new CustomEvent('news-loaded', {detail: data.items}));
  } catch {
    status.textContent = 'Kunde inte hämta det senaste nyhetsflödet.';
  }
})();
