let milestones=[];
let eras=[];
const valuations=[{
 who:'Redeye',date:'2026-11-06',value:1.7,type:'Basscenario · uppdragsanalys',
 body:'Efter Q3-rapporten behöll Redeye sitt värde i basscenariot på 1,70 kr per aktie och lämnade prognoserna i stort sett oförändrade.',
 url:'https://www.borsvarlden.com/finwire/CRF00FC9FE'
}];
const tracks=[['semi','Smoltek Semi'],['hydrogen','Smoltek Hydrogen'],['company','Bolaget / finansiering']];
const periodButtons=document.querySelectorAll('[data-period]');
const selected=new Set(tracks.map(x=>x[0]));let period="relevant";let currentAnchor=null;let showDelays=true;
function openInfo(m, anchor){
 const modal=document.getElementById('modal');
 if(modal.classList.contains('open') && currentAnchor===anchor){closeInfo();return;}
 currentAnchor=anchor;
 const status=m.status==='future'?' · PLANERAD / EJ RAPPORTERAT UTFALL':m.status==='done'?' · RAPPORTERAD HÄNDELSE':'';
 document.getElementById('modal-date').textContent=(m.date||'')+status;
 document.getElementById('modal-title').textContent=m.title||'Information';
 const body=document.getElementById('modal-body');body.replaceChildren();
 for(const [label,value] of [['Vad hände?',m.body],['Varför är det viktigt?',m.meaning],['Tidsbedömning',m.time_rationale],['Att tänka på',m.caveat],['Försening / tidigare tidsplan',showDelays&&m.delayed?m.delayText:null]]){
  if(!value)continue;
  const item=document.createElement('div');item.className='modal-explain';
  const heading=document.createElement('h3');heading.textContent=label;
  const p=document.createElement('p');p.textContent=value;
  item.append(heading,p);body.append(item);
 }
 const links=document.getElementById('modal-links');links.replaceChildren();
 if(m.url){const a=document.createElement('a');a.href=m.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Öppna originalkälla ↗';links.append(a);}
 if(showDelays&&m.delayed&&m.earlierUrl&&m.earlierUrl!==m.url){const a=document.createElement('a');a.href=m.earlierUrl;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Tidigare tidsuppgift ↗';links.append(a);}
 modal.classList.add('open');positionInfo();
}
function closeInfo(){document.getElementById('modal').classList.remove('open');currentAnchor=null}
function positionInfo(){
 if(!currentAnchor)return;
 const dialog=document.querySelector('#modal .dialog');const r=currentAnchor.getBoundingClientRect();
 const w=Math.min(510,innerWidth-24);dialog.style.width=w+'px';dialog.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';
 const h=dialog.getBoundingClientRect().height;const below=r.bottom+10;
 dialog.style.top=(below+h<innerHeight-10?below:Math.max(12,r.top-h-10))+'px';
}
document.getElementById('close').addEventListener('click',closeInfo);
document.addEventListener('pointerdown',e=>{if(currentAnchor&&!e.target.closest('.dialog')&&!e.target.closest('.milestone')&&!e.target.closest('.valuation-point')&&!e.target.closest('.chart-tile'))closeInfo()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeInfo()});
window.addEventListener('resize',positionInfo);window.addEventListener('scroll',positionInfo,true);
const quarterDateParts = new Intl.DateTimeFormat('sv-SE', {
 timeZone: 'Europe/Stockholm',
 year: 'numeric',
 month: 'numeric'
}).formatToParts(new Date());
const quarterYear = quarterDateParts.find(part => part.type === 'year').value;
const quarterMonth = Number(quarterDateParts.find(part => part.type === 'month').value);
const currentTimelineQuarter = 'Q' + Math.ceil(quarterMonth / 3) + ' ' + quarterYear;
const quarterLabel = document.getElementById('current-quarter');
quarterLabel.textContent = 'Innevarande kvartal: ' + currentTimelineQuarter;
quarterLabel.hidden = false;

function renderTimeline(){
 const board=document.getElementById('timeline');
 const axis=document.getElementById('timeline-axis');
 const quarterIndex = Number(quarterYear) * 4 + Math.ceil(quarterMonth / 3) - 1;
 const periodEras = eras.flatMap((label, index) => {
  const match = /^Q([1-4]) (\d{4})$/.exec(label);
  if (period !== 'relevant') return [index];
  return match && Math.abs(Number(match[2]) * 4 + Number(match[1]) - 1 - quarterIndex) <= 4 ? [index] : [];
 });
 if (!periodEras.length) periodEras.push(...eras.keys());
 board.querySelectorAll('.trackrow').forEach(x=>x.remove());
 axis.replaceChildren();
 board.style.setProperty('--timeline-count',periodEras.length);
 for (const era of periodEras) {
  const tick = document.createElement('span');
  const label = eras[era] || '?';
  const isCurrent = label === currentTimelineQuarter;
  tick.textContent = isCurrent ? label + ' · Nu' : label;
  if (isCurrent) tick.setAttribute('aria-current', 'date');
  axis.append(tick);
 }
 let shown=0;
 for(const [track,label] of tracks){
  if(!selected.has(track))continue;
  const trackMilestones=milestones.filter(m=>m.track===track&&periodEras.includes(m.era)&&(period!=='done'||m.status==='done')&&(period!=='future'||m.status==='future'));
  if(!trackMilestones.length)continue;
  const row=document.createElement('div');row.className='trackrow';
  const caption=document.createElement('div');caption.className='track-label '+track;caption.textContent=label;row.append(caption);
  for(const era of periodEras){
   const cell=document.createElement('div');cell.className='cell';
   for(const m of trackMilestones.filter(m=>m.era===era)){
    const b=document.createElement('button');b.type='button';b.className='milestone '+track+(m.status==='future'?' future':'')+(m.time_basis==='estimated'?' estimated-time':'')+(showDelays&&m.delayed?' has-delay':'');
    b.setAttribute('aria-label', (m.status === 'future' ? 'Kommande' : 'Levererad') + ': ' + m.title);
    const s=document.createElement('strong');s.textContent=m.title;
    const small=document.createElement('small');small.textContent=m.subtitle||'';
    b.append(s);
    if(small.textContent.trim())b.append(small);
    if(showDelays&&m.delayed){
      const tag=document.createElement('small');tag.className='delay-caption';
      const quarters=Number(m.delayQuarters)||0;
      tag.textContent=quarters>0&&m.originalQuarter&&m.currentQuarter?
        '⏱ '+m.originalQuarter+' → '+m.currentQuarter+' (+'+quarters+' kv.)':
        '⏱ '+(m.delayLabel||'Tidplan ändrad');
      b.append(tag);
    }
    b.title=m.date+' · '+m.title;
    b.addEventListener('click',()=>openInfo(m,b));cell.append(b);shown++;
   }
   row.append(cell);
  }
  board.append(row);
 }
 document.getElementById('milestone-count').textContent=shown+' visade av '+milestones.length+' dokumenterade händelser';
 document.getElementById('milestone-total').textContent=milestones.length?'· '+milestones.length+' händelser':'';
 document.querySelectorAll('.track').forEach(b=>b.classList.toggle('active',selected.has(b.dataset.track)));
 document.querySelector('[data-track="all"]').classList.toggle('active',selected.size===tracks.length);
 document.getElementById('show-delays').classList.toggle('active',showDelays);
}
periodButtons.forEach(b=>b.addEventListener('click',()=>{period=b.dataset.period;periodButtons.forEach(x=>x.classList.toggle('active',b===x));renderTimeline()}));
document.querySelectorAll('.track').forEach(b=>b.addEventListener('click',()=>{const t=b.dataset.track;if(selected.has(t)){if(selected.size>1)selected.delete(t)}else selected.add(t);renderTimeline()}));
document.querySelector('[data-track="all"]').addEventListener('click',()=>{selected.clear();tracks.forEach(x=>selected.add(x[0]));renderTimeline()});
document.getElementById('show-delays').addEventListener('click',function(){showDelays=!showDelays;this.setAttribute('aria-pressed',String(showDelays));this.textContent='Förseningar: '+(showDelays?'på':'av');renderTimeline()});
renderTimeline();
(async function loadResearch(){
 const status=document.getElementById('research-status');
 try{
  const r=await fetch('./data/milestones.json',{cache:'no-store'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const d=await r.json();
  if(!Array.isArray(d.milestones)||!d.milestones.length||!Array.isArray(d.eras)||!d.eras.length)throw new Error('Ofullständig datafil');
  milestones=d.milestones;eras=d.eras;
  renderTimeline();
  status.textContent='Källkontrollerad historik · uppdaterad '+d.updated_at;
 }catch(e){
  status.textContent='Det gick inte att hämta milstolparna. Uppdatera sidan. ('+e.message+')';
 }
})();
drawValuations(valuations,openInfo);
