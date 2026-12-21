(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const state = { games: [], live: new Map(), search: '', category: 'all', sort: 'featured', syncedAt: null, selectedId: null, lastFocus: null, syncing: false };
  const pretty = new Intl.NumberFormat('en-US');
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const genreName = { story: 'STORY-DRIVEN HORROR', escape: 'ESCAPE & CHASE', psychological: 'PSYCHOLOGICAL HORROR', survival: 'SURVIVAL HORROR', anthology: 'HORROR ANTHOLOGY', extraction: 'EXTRACTION HORROR', supernatural: 'SUPERNATURAL HORROR' };
  const groupName = { horror: 'HORROR', shooter: 'SHOOTERS', movement: 'MOVEMENT', action: 'ACTION & CO-OP', party: 'PARTY & SOCIAL', adventure: 'ADVENTURE', simulation: 'SIMULATION' };
  const categoryFor = game => game.group || 'horror';
  const labelFor = game => game.demo ? 'DEMO' : (game.solo ? 'SOLO' : 'MULTIPLAYER');
  const categoryTextFor = game => categoryFor(game) === 'horror' ? (genreName[game.theme] || 'HORROR') : (groupName[categoryFor(game)] || 'GAMES');

  const compactText = n => Number.isFinite(n) ? compact.format(n) : '—';
  const robloxUrl = game => game.placeId ? `https://www.roblox.com/games/${game.placeId}/` : `https://www.roblox.com/discover/?keyword=${encodeURIComponent(game.title.replace(/\[[^\]]+\]/g, '').trim())}`;
  const localArt = game => game.art ? new URL(`./${game.art}`, document.baseURI).href : null;

  function gameImage(game) {
    const item = state.live.get(game.id);
    return item?.image || game.posterUrl || localArt(game);
  }
  function setImage(img, game) {
    img.alt = `${game.title} promotional image`;
    img.loading = 'lazy';
    img.decoding = 'async';
    const candidates = [state.live.get(game.id)?.image, game.posterUrl, localArt(game)]
      .filter((url, index, urls) => url && urls.indexOf(url) === index);
    let index = 0;
    img.onerror = () => {
      index++;
      if (index < candidates.length) img.src = candidates[index];
      else { img.onerror = null; img.hidden = true; }
    };
    if (candidates.length) { img.hidden = false; img.src = candidates[0]; }
    else { img.hidden = true; img.removeAttribute('src'); }
  }

  function selectedGames() {
    const q = state.search.trim().toLowerCase();
    const games = state.games.filter(game => {
      const matchesCategory = state.category === 'all' || categoryFor(game) === state.category || (categoryFor(game) === 'horror' && game.theme === state.category);
      const matchesSearch = !q || [game.title, game.creator, game.theme, categoryFor(game), ...(game.tags || []), ...game.summary].filter(Boolean).join(' ').toLowerCase().includes(q);
      return (!onlySaved || saved.has(game.id)) && matchesCategory && matchesSearch;
    });
    games.sort((a, b) => {
      if (state.sort === 'az') return a.title.localeCompare(b.title);
      if (state.sort === 'players') return (state.live.get(b.id)?.players ?? -1) - (state.live.get(a.id)?.players ?? -1);
      if (state.sort === 'rating') return (state.live.get(b.id)?.rating ?? -1) - (state.live.get(a.id)?.rating ?? -1);
      return (Number(b.featured) - Number(a.featured)) || (state.games.indexOf(a) - state.games.indexOf(b));
    });
    return games;
  }

  function formatSyncTime(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.valueOf())) return null;
    return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function applyLivePayload(payload) {
    if (!payload || !Array.isArray(payload.games)) return false;
    const valid = payload.games.some(g => g && g.verified);
    if (!valid) return false;
    for (const record of payload.games) if (record?.id) {
      const catalogGame = state.games.find(game => game.id === record.id);
      // A game that was switched to a different Roblox experience must never show
      // the previous experience's description, thumbnail, or statistics.
      if (catalogGame?.universeId && String(record.universeId) !== String(catalogGame.universeId)) continue;
      const previous = state.live.get(record.id);
      state.live.set(record.id, record.verified ? record : (previous || record));
    }
    state.syncedAt = payload.syncedAt || state.syncedAt;
    $('update-label').textContent = 'Roblox stats updated ' + formatSyncTime(state.syncedAt);
    render();
    if (state.selectedId) populateDetails(state.games.find(g => g.id === state.selectedId));
    return true;
  }

  async function sync() {
    if (state.syncing || document.hidden) return;
    state.syncing = true;
    try {
      // GitHub Pages serves static JSON. This is not a serverless API endpoint.
      const url = new URL('./games.json', document.baseURI);
      url.searchParams.set('t', String(Date.now()));
      const response = await fetch(url.href, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!applyLivePayload(data)) throw Error('No usable Roblox snapshot yet');
    } catch (error) {
      if (state.selectedId) populateDetails(state.games.find(g => g.id === state.selectedId));
    } finally {
      state.syncing = false;
    }
  }

  let saved=new Set(), onlySaved=false, slide=0, picks=[];
  try {saved=new Set(JSON.parse(localStorage.ramiSaved||'[]'))} catch {}
  const icon=id=>`<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const genre=g=>categoryTextFor(g).toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
  function link(a,g){
    a.href=robloxUrl(g);
    a.innerHTML=icon('play')+(g.placeId?'Play on Roblox':'Find on Roblox');
  }
  function spotlight(){
    const g=picks[slide];
    $('hero').hidden=!!state.search||onlySaved||state.category!=='all'||state.sort!=='featured'||!g;
    if($('hero').hidden)return;
    setImage($('art'),g);
    $('name').textContent=g.title;
    $('tags').textContent=genre(g)+'   •   '+(g.solo?'Solo':'Multiplayer');
    link($('launch'),g);
    $('dots').innerHTML=picks.map((_,i)=>i===slide?'<i class="active"></i>':'<i></i>').join('');
  }
  function render(){
    spotlight();
    $('random').disabled=!selectedGames().length;
    $('crumb').textContent=onlySaved?'Saved':'Library';
    for(const btn of filters){
      const key=btn.dataset.filter;
      btn.setAttribute('aria-pressed',!onlySaved && key===state.category);
      btn.querySelector('em').textContent=state.games.filter(g=>key==='all'||categoryFor(g)===key).length;
    }
    savedCount();
    const games=selectedGames();
    $('heading').textContent=onlySaved?'Saved':state.search?'Results':state.category==='all'?'All games':$('category').selectedOptions[0].text;
    $('result-label').textContent=games.length;
    $('saved').setAttribute('aria-pressed',onlySaved);
    $('empty-state').hidden=!!games.length;
    $('empty-state').querySelector('p').textContent=onlySaved&&!saved.size?'Bookmark a game to save it here.':'No games found';
    $('game-grid').replaceChildren(...games.map(g=>{
      const live=state.live.get(g.id);
      const card=document.createElement('article');
      card.className='card';
      card.innerHTML=`<button class="open"><span class="cover"><img loading="lazy" alt=""></span><strong></strong>
      <span class="meta">${icon('like')}${live?.rating!=null?live.rating+'%':'—'} ${icon('users')}${compactText(live?.players)}</span></button>
      <button class="save" aria-pressed="${saved.has(g.id)}">${icon('bookmark')}</button>`;
      setImage(card.querySelector('img'),g);
      card.querySelector('strong').textContent=g.title;
      card.querySelector('.open').onclick=()=>openDetails(g);
      const save=card.querySelector('.save');
      save.setAttribute('aria-label','Save '+g.title);
      save.onclick=()=>{
        if(saved.has(g.id))saved.delete(g.id);else saved.add(g.id);
        try {localStorage.ramiSaved=JSON.stringify([...saved])} catch {}
        save.setAttribute('aria-pressed',saved.has(g.id));
        savedCount(); if(onlySaved)render();
      };
      return card;
    }));
  }
  function populateDetails(g){
    const live=state.live.get(g.id);
    setImage($('detail-image'),g);
    $('genre').textContent=genre(g)+' · '+labelFor(g);
    $('detail-title').textContent=g.title;
    $('by').textContent='By '+(live?.creator||g.creator);
    $('summary').textContent=g.summary.slice(0,2).join(' ');
    $('official').textContent=live?.description||'';
    $('official').parentNode.hidden=!live?.description?.trim();
    $('stats').hidden=!live?.verified;
    $('stats').innerHTML=[['Playing',compactText(live?.players)],['Rating',live?.rating!=null?live.rating+'%':'—'],['Server size',live?.maxPlayers??'—'],['Visits',compactText(live?.visits)]].map(([k,v])=>`<span><b>${v}</b>${k}</span>`).join('');
    link($('play-link'),g);
  }
  const panel=$('panel');
  function openDetails(g){
    state.selectedId=g.id;
    populateDetails(g);
    $('official').parentNode.open=false;
    panel.showModal();
    panel.scrollTop=0;
    history.replaceState(null,'','#'+g.id);
  }
  panel.onclick=e=>{if(e.target===panel)panel.close()};
  $('detail-close').onclick=()=>panel.close();
  panel.onclose=()=>{
    state.selectedId=null;
    history.replaceState(null,'',location.pathname+location.search);
  };
  $('prev').onclick=()=>{slide=(slide+picks.length-1)%picks.length;spotlight()};
  $('next').onclick=()=>{slide=(slide+1)%picks.length;spotlight()};
  $('more').onclick=()=>openDetails(picks[slide]);
  $('search').oninput=e=>{state.search=e.target.value;render()};
  $('category').onchange=e=>{state.category=e.target.value;render()};
  $('sort').onchange=e=>{state.sort=e.target.value;render()};
  function reset(){
    state.search=$('search').value='';
    state.category=$('category').value='all';
    state.sort=$('sort').value='featured';
    render();window.scrollTo(0,0);
  }
  const filters=document.querySelectorAll('[data-filter]');
  const savedCount=()=>{$('saved').querySelector('em').textContent=saved.size};
  const mobile=matchMedia('(max-width: 800px)');
  function sidebar(show){
    document.body.classList.toggle('collapsed',!mobile.matches&&!show);
    document.body.classList.toggle('drawer',mobile.matches&&show);
    $('sidebar').inert=!show;
    $('menu').setAttribute('aria-expanded',show);
  }
  const closeDrawer=()=>{if(mobile.matches)sidebar(false)};
  mobile.onchange=()=>sidebar(!mobile.matches);
  mobile.onchange();
  $('menu').onclick=()=>sidebar($('sidebar').inert);
  $('shade').onclick=closeDrawer;
  for(const btn of filters)btn.onclick=()=>{
    onlySaved=false;
    state.search=$('search').value='';
    state.category=$('category').value=btn.dataset.filter;
    closeDrawer();render();window.scrollTo(0,0);
  };
  $('saved').onclick=()=>{onlySaved=!onlySaved;closeDrawer();reset()};
  $('random').onclick=()=>{
    const games=selectedGames();
    if(games.length)openDetails(games[Math.floor(Math.random()*games.length)]);
  };
  function layout(list){
    $('game-grid').classList.toggle('rows',list);
    $('grid').setAttribute('aria-pressed',!list);
    $('list-view').setAttribute('aria-pressed',list);
    try {localStorage.ramiView=list?'list':'grid'}catch{}
  }
  $('grid').onclick=()=>layout(false);
  $('list-view').onclick=()=>layout(true);
  try{layout(localStorage.ramiView==='list')}catch{}
  $('clear-filters').onclick=()=>{onlySaved=false;reset()};
  document.onkeydown=e=>{
    if(e.key==='Escape')closeDrawer();
    if(e.key==='/'&&!panel.open&&document.activeElement!==$('search')){
      e.preventDefault();$('search').focus();
    }
  };
  document.onvisibilitychange=()=>{if(!document.hidden)sync()};
  async function init(){
    state.games=await (await fetch('./catalog.json')).json();
    picks=['mouse','doors','threshold','apeirophobia','backrooms-company'].map(id=>state.games.find(g=>g.id===id)).filter(Boolean);
    render();
    const direct=state.games.find(g=>g.id===location.hash.slice(1));
    if(direct)openDetails(direct);
    sync();setInterval(sync,120000);
  }
  init().catch(()=>{$('heading').textContent='Couldn’t load games. Refresh to retry.'});
})();


