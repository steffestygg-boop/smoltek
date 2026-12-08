const number = (value, digits = 0) => new Intl.NumberFormat('sv-SE', {
  maximumFractionDigits: digits,
}).format(value);
const sek = value => new Intl.NumberFormat('sv-SE', {
  minimumFractionDigits: 2, maximumFractionDigits: 4,
}).format(value) + ' kr';
const put = (id, value) => { document.getElementById(id).textContent = value; };

async function dataFile(name) {
  const response = await fetch('./data/' + name + '.json', {cache: 'no-store'});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function showFinancing(data) {
  const {shares, warrants, convertible} = data;
  const convertShares = Math.floor(convertible.principal_sek / convertible.price);
  const dilution = newShares => number(100 * newShares / (shares + newShares), 1) + ' %';
  const million = value => number(value / 1e6, 1);
  put('convert-shares', million(convertShares) + ' miljoner');
  put('convert-dilution', dilution(convertShares));
  put('to9-range', million(warrants.count * warrants.floor) + '–' +
    million(warrants.count * warrants.ceiling) + ' Mkr brutto');
  put('to9-full-dilution', dilution(warrants.count));
  put('combined-dilution', dilution(warrants.count + convertShares) + ' utspädning i kombinerat scenario.');

  const vwap = document.getElementById('to9-vwap');
  const uptake = document.getElementById('to9-uptake');
  function recalculate() {
    const ids = ['to9-price', 'to9-gross', 'to9-shares', 'to9-dilution'];
    if (!vwap.value || !uptake.value || !vwap.validity.valid || !uptake.validity.valid) {
      ids.forEach(id => put(id, '—'));
      return;
    }
    const price = Math.round(100 * Math.max(warrants.floor,
      Math.min(warrants.ceiling, vwap.valueAsNumber * warrants.factor))) / 100;
    const newShares = Math.floor(warrants.count * uptake.valueAsNumber / 100);
    [sek(price), million(newShares * price) + ' Mkr', number(newShares), dilution(newShares)]
      .forEach((value, index) => put(ids[index], value));
  }
  vwap.addEventListener('input', recalculate);
  uptake.addEventListener('input', recalculate);
  recalculate();
}

const financing = dataFile('financing');
financing.then(showFinancing).catch(() => {
  put('combined-dilution', 'Beräkningsunderlaget kunde inte hämtas.');
});
dataFile('stock_quote').then(async quote => {
  const date = new Date(quote.quote_time || quote.price_date + 'T12:00:00+01:00');
  const options = {timeZone: 'Europe/Stockholm', day: 'numeric', month: 'short'};
  if (quote.quote_time) Object.assign(options, {hour: '2-digit', minute: '2-digit'});
  put('smoltek-price', sek(quote.price));
  put('smoltek-quote-status', (quote.quote_time ? 'Fördröjd kurs · ' : 'Stängningskurs · ') +
    date.toLocaleString('sv-SE', options) + ' · ' + quote.source);
  window.currentMarketQuote = {...quote, quote_time: quote.quote_time || quote.price_date};
  window.dispatchEvent(new Event('marketquote'));
  const {shares, warrants} = await financing;
  put('market-cap', number(quote.price * shares / 1e6, 1) + ' Mkr');
  const comparison = quote.price < warrants.floor ? 'under' : quote.price > warrants.floor ? 'över' : 'på';
  put('to9-comparison', 'Senast hämtade aktiekurs ' + sek(quote.price) + ' ligger ' + comparison +
    ' optionsgolvet på ' + sek(warrants.floor) + '. Teckningskursen fastställs efter mätperioden.');
}).catch(() => {
  if (!window.currentMarketQuote) put('smoltek-quote-status', 'Kursen kunde inte hämtas.');
  put('to9-comparison', 'Kursjämförelsen kunde inte hämtas.');
});

dataFile('market').then(data => {
  if (data.owners) {
    put('avanza-owners', number(data.owners.avanza));
    put('nordnet-owners', number(data.owners.nordnet));
    put('owners-date', 'Källdatum ' + data.owners.date);
  }
  if (data.short) {
    put('short-position', data.short.percent === null ? 'Ingen träff' : number(data.short.percent, 2) + ' %');
    put('short-date', data.short.percent === null ? 'Kontrollerat ' + data.short.checked : 'Position ' + data.short.date);
  }
}).catch(() => {});
