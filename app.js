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
    img.loading = img.id ? 'eager' : 'lazy';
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
    if (state.syncedAt && state.syncedAt === payload.syncedAt) return true;
    for (const record of payload.games) if (record?.id) {
      const catalogGame = state.games.find(game => game.id === record.id);
      // A game that was switched to a different Roblox experience must never show
      // the previous experience's description, thumbnail, or statistics.
      if (catalogGame?.universeId && String(record.universeId) !== String(catalogGame.universeId)) continue;
      const previous = state.live.get(record.id);
      state.live.set(record.id, record.verified ? record : (previous || record));
    }
    state.syncedAt = payload.syncedAt || state.syncedAt;
    $('update-label').textContent = 'Stats updated ' + formatSyncTime(state.syncedAt);
    $('update-label').classList.add('synced');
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
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function animate(node,frames,duration){
    if(reduced.matches || !node.animate)return;
    node.getAnimations().filter(a=>a.id==='reveal').forEach(a=>a.cancel());
    node.animate(frames,{id:'reveal',duration,easing:'cubic-bezier(.2,.75,.2,1)'});
  }
  const reveal=node=>animate(node,[{opacity:.35,transform:'translateY(8px)'},{opacity:1,transform:'none'}],260);
  let noticeTimeout;
  function notify(text){
    const notice=$('notice');
    notice.textContent=text;
    notice.classList.add('visible');
    clearTimeout(noticeTimeout);
    noticeTimeout=setTimeout(()=>notice.classList.remove('visible'),1900);
  }

  // Only update the element under the pointer, never the entire card grid.
  document.addEventListener('pointermove',e=>{
    if(reduced.matches||e.pointerType!=='mouse')return;
    const surface=e.target.closest('.card,#hero');
    if(!surface)return;
    const rect=surface.getBoundingClientRect();
    surface.style.setProperty('--mx',100*(e.clientX-rect.left)/rect.width+'%');
    surface.style.setProperty('--my',100*(e.clientY-rect.top)/rect.height+'%');
  },{passive:true});

  let swipe;
  $('hero').addEventListener('touchstart',e=>{
    swipe=e.touches.length===1?e.touches[0]:null;
  },{passive:true});
  $('hero').addEventListener('touchend',e=>{
    if(!swipe)return;
    const end=e.changedTouches[0],dx=end.clientX-swipe.clientX;
    if(Math.abs(dx)>55 && Math.abs(dx)>2*Math.abs(end.clientY-swipe.clientY)){
      $(dx<0?'next':'prev').click();
    }
    swipe=null;
  },{passive:true});

  function spotlight(){
    const g=picks[slide];
    $('hero').hidden=!!state.search||onlySaved||state.category!=='all'||state.sort!=='featured'||!g;
    if($('hero').hidden)return;
    const art=$('art');
    if(art.dataset.game!==g.id){
      const previous=art.dataset.game;
      art.dataset.game=g.id;
      art.onload=null;
      if(previous && !reduced.matches){
        animate(document.querySelector('.feature'),[{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}],320);
        art.onload=()=>{
          art.onload=null;
          animate(art,[{opacity:0.2,transform:'scale(1.04)'},{opacity:1,transform:'none'}],480);
        };
      }
    }
    setImage(art,g);
    $('name').textContent=g.title;
    $('tags').textContent=genre(g)+'   •   '+(g.solo?'Solo':'Multiplayer');
    link($('launch'),g);
    if(!$('dots').children.length){
      picks.forEach((game,index)=>{
        const dot=document.createElement('button');
        dot.setAttribute('aria-label','Show '+game.title);
        dot.onclick=()=>{slide=index;spotlight()};
        $('dots').append(dot);
      });
    }
    Array.from($('dots').children).forEach((dot,i)=>dot.setAttribute('aria-pressed',i===slide));
  }
  function render(){
    spotlight();

    $('crumb').textContent=onlySaved?'Saved':state.category==='all'?'Library':$('category').selectedOptions[0].text;
    for(const btn of filters){
      const key=btn.dataset.filter;
      btn.setAttribute('aria-pressed',!onlySaved && key===state.category);
      btn.querySelector('em').textContent=state.games.filter(g=>key==='all'||categoryFor(g)===key).length;
    }
    savedCount();
    const games=selectedGames();
    $('random').disabled=!games.length;
    const view=[state.category,state.search,state.sort,onlySaved].join('|');
    const grid=$('game-grid');
    if(grid.dataset.view!==view && !state.search)reveal(grid);
    grid.dataset.view=view;
    $('heading').textContent=onlySaved?'Saved':state.search?'Results':state.category==='all'?'All games':$('category').selectedOptions[0].text;
    $('result-label').textContent=games.length;
    $('saved').setAttribute('aria-pressed',onlySaved);
    $('empty-state').hidden=!!games.length;
    $('empty-state').querySelector('p').textContent=onlySaved&&!saved.size?'Bookmark a game to save it here.':'No games found';
    $('game-grid').replaceChildren(...games.map(g=>{
      const live=state.live.get(g.id);
      const card=document.createElement('article');
      card.className='card';
      card.dataset.game=g.id;
      card.innerHTML=`<button class="open"><span class="cover"><img loading="lazy" alt=""><span class="peek"></span></span><strong></strong>
      <span class="meta">${icon('like')}${live?.rating!=null?live.rating+'%':'—'} ${icon('users')}${compactText(live?.players)}</span></button>
      <button class="save" aria-pressed="${saved.has(g.id)}">${icon('bookmark')}</button>`;
      setImage(card.querySelector('img'),g);
      card.querySelector('strong').textContent=g.title;
      card.querySelector('.peek').textContent=genre(g);
      card.querySelector('.open').setAttribute('aria-label','Details for '+g.title);
      card.querySelector('img').alt='';
      card.querySelector('.open').onclick=()=>openDetails(g);
      const save=card.querySelector('.save');
      save.setAttribute('aria-label','Save '+g.title);
      save.onclick=()=>{
        if(saved.has(g.id))saved.delete(g.id);else saved.add(g.id);
        try {localStorage.ramiSaved=JSON.stringify([...saved])} catch {}
        save.setAttribute('aria-pressed',saved.has(g.id));
        notify((saved.has(g.id)?'Saved ':'Removed ')+g.title);
        animate(save.querySelector('svg'),[{transform:'scale(.75)'},{transform:'scale(1.32)'},{transform:'none'}],330);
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
    reveal(panel);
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
  $('search').oninput=e=>{state.search=e.target.value;render();window.scrollTo(0,0)};
  $('category').onchange=e=>{state.category=e.target.value;render();window.scrollTo(0,0)};
  $('sort').onchange=e=>{state.sort=e.target.value;render();window.scrollTo(0,0)};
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
    if($('game-grid').classList.contains('rows')!==list)reveal($('game-grid'));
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

// Drifting contour field adapted from the relay. Cap the grid size on large displays.
(() => {
    const canvas=document.getElementById('contours');
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    const calm=matchMedia('(prefers-reduced-motion: reduce)');
    let frame,last=0,time=0,nx,ny,dx,dy,field,scale;
    let px=0,py=0,tx=0,ty=0,strength=0,target=0;
    const {sin,cos,floor,min,max}=Math;
    function resize(){
        const w=innerWidth,h=innerHeight;
        const ratio=min(devicePixelRatio||1,1.6,Math.sqrt(3000000/(w*h)));
        canvas.width=Math.ceil(w*ratio);
        canvas.height=Math.ceil(h*ratio);
        const step=max(6, Math.sqrt(w*h/15500));
        nx=Math.ceil(w/step)+1;
        ny=Math.ceil(h/step)+1;
        field=new Float32Array(nx*ny);
        scale=max(480,Math.sqrt(w*h));
        dx=dy=step/scale;
        ctx.setTransform(step*ratio,0,0,step*ratio,0,0);
        ctx.lineWidth=min(1.8,max(1.1,scale/830))/step;
        const ink=ctx.createLinearGradient(0,0,nx,ny);
        ink.addColorStop(0,'#c0c9c940');
        ink.addColorStop(.42,'#97aba935');
        ink.addColorStop(.7,'#b0b0c028');
        ink.addColorStop(1,'#95bbb63b');
        ctx.strokeStyle=ink;
        ctx.lineJoin=ctx.lineCap='round';
    }
    function draw() {
        const t = time*.185;
        ctx.clearRect(0,0,nx,ny);
        for(let j=0;j<ny;j++){
            const y=(j-ny*.5)*dy;
            for(let i=0;i<nx;i++){
                const x=(i-nx*.5)*dx;
                const rx=x-px,ry=y-py;
                const pull=strength*.034/(1+60*(rx*rx+ry*ry));
                const u=x+pull+.083*sin(y*8+x*3+t)+.034*cos(13*y-6*x-t*.6);
                const v=y+pull*.7+.082*cos(x*7-y*2-t*.8)+.024*sin(14*x+7*y+t);
                field[j*nx+i]=2.7*sin(7*u+3*v+t*.8)+2.4*cos(9*v-4*u-t)
                    +1.4*sin(13*u+10*v-t*.6)+.72*cos(19*u-16*v+t*.9);
            }
        }
        // Trace isolines of one continuous field. Resolve saddle cells by their center.
        ctx.beginPath();
        for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
            const k=y*nx+x,a=field[k],b=field[k+1],c=field[k+nx+1],d=field[k+nx];
            const hi=max(a,b,c,d);
            for(let z=floor(min(a,b,c,d))+1;z<=hi;z++){
                const mask=(a>=z?1:0)|(b>=z?2:0)|(c>=z?4:0)|(d>=z?8:0);
                const top=x+(z-a)/(b-a),right=y+(z-b)/(c-b);
                const bottom=x+(z-d)/(c-d),left=y+(z-a)/(d-a);
                switch(mask){
                    case 1:case 14:ctx.moveTo(x,left);ctx.lineTo(top,y);break;
                    case 2:case 13:ctx.moveTo(top,y);ctx.lineTo(x+1,right);break;
                    case 3:case 12:ctx.moveTo(x,left);ctx.lineTo(x+1,right);break;
                    case 4:case 11:ctx.moveTo(x+1,right);ctx.lineTo(bottom,y+1);break;
                    case 6:case 9:ctx.moveTo(top,y);ctx.lineTo(bottom,y+1);break;
                    case 7:case 8:ctx.moveTo(x,left);ctx.lineTo(bottom,y+1);break;
                    case 5:case 10:
                        if((a+b+c+d>=4*z)===(a>=z)){
                            ctx.moveTo(top,y);ctx.lineTo(x+1,right);
                            ctx.moveTo(x,left);ctx.lineTo(bottom,y+1);
                        }else{
                            ctx.moveTo(x,left);ctx.lineTo(top,y);
                            ctx.moveTo(x+1,right);ctx.lineTo(bottom,y+1);
                        }
                }
            }
        }
        ctx.stroke();
    }
    function tick(now){
        if(now-last>=1000/30-1){
            time+=min(now-last,80)/1000;
            last=now;
            px+=(tx-px)*.15;
            py+=(ty-py)*.15;
            strength+=(target-strength)*.11;
            draw();
        }
        frame=requestAnimationFrame(tick);
    }
    function restart(){
        cancelAnimationFrame(frame);
        if(document.hidden || document.getElementById('panel').open)return;
        resize();
        draw();
        last=performance.now();
        if(!calm.matches)frame=requestAnimationFrame(tick);
    }

    document.addEventListener('pointermove',e=>{
        if(calm.matches||e.pointerType!=='mouse')return;
        tx=(e.clientX-innerWidth/2)/scale;
        ty=(e.clientY-innerHeight/2)/scale;
        target=1;
    },{passive:true});
    document.documentElement.addEventListener('pointerleave',()=>target=0);
    document.addEventListener('visibilitychange',restart);
    window.addEventListener('resize',restart);
    new MutationObserver(restart).observe(document.getElementById('panel'),{attributes:true,attributeFilter:['open']});
    calm.addEventListener('change',restart);
    restart();
})();
