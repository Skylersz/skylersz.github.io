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

// Trace the contour map once. Keep the same connected curves as the water moves.
(() => {
  const canvas=document.getElementById('contours');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  const panel=document.getElementById('panel');
  const {sin,cos,min,max,exp}=Math;
  let frame,last,time=0,width,height,scale,ink,paths=[];
  let x=0,y=0,tx=0,ty=0,trailX=0,trailY=0,pressure=0,target=0;

  function contours(w,h){
    // Include extra space so open ends stay outside the viewport during a sweep.
    const step=.005, cols=Math.ceil((w+.46)/step), rows=Math.ceil((h+.46)/step);
    const stride=cols+1, samples=new Float32Array(stride*(rows+1));
    for(let j=0;j<=rows;j++){
      const v=(j-rows*.5)*step;
      for(let i=0;i<=cols;i++){
        const u=(i-cols*.5)*step;
        const a=u+.034*cos(13*v-6*u), b=v+.024*sin(14*u+7*v);
        samples[j*stride+i]=2.7*sin(7*a+3*b)+2.4*cos(9*b-4*a)
          +1.4*sin(13*a+10*b)+.72*cos(19*a-16*b);
      }
    }

    // Neighboring cells share an edge and a contour level, hence one exact point.
    const points=new Map();
    function point(edge,level,u,v){
      const id=edge*32+level;
      let p=points.get(id);
      if(!p){
        p={u:(u-cols*.5)*step,v:(v-rows*.5)*step,links:[],seen:false};
        points.set(id,p);
      }
      return p;
    }
    function join(a,b){a.links.push(b);b.links.push(a)}
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const k=j*stride+i,a=samples[k],b=samples[k+1],c=samples[k+stride+1],d=samples[k+stride];
      const high=max(a,b,c,d);
      for(let z=Math.floor(min(a,b,c,d))+1;z<=high;z++){
        const cross=[];
        if((a>=z)!==(b>=z))cross.push(point(k*2,z,i+(z-a)/(b-a),j));
        if((b>=z)!==(c>=z))cross.push(point((k+1)*2+1,z,i+1,j+(z-b)/(c-b)));
        if((d>=z)!==(c>=z))cross.push(point((k+stride)*2,z,i+(z-d)/(c-d),j+1));
        if((a>=z)!==(d>=z))cross.push(point(k*2+1,z,i,j+(z-a)/(d-a)));
        if(cross.length===4){
          if((a-z)*(c-z)<(b-z)*(d-z))cross.unshift(cross.pop());
          join(cross[2],cross[3]);
        }
        join(cross[0],cross[1]);
      }
    }
    const curves=[];
    function trace(p){
      const coords=[];
      while(p&&!p.seen){
        p.seen=true;
        coords.push(p.u,p.v);
        p=p.links[0].seen?p.links[1]:p.links[0];
      }
      if(coords.length<6)return;
      curves.push({closed:!!p,base:new Float32Array(coords),xy:new Float32Array(coords.length)});
    }
    for(const p of points.values())if(!p.seen&&p.links.length===1)trace(p);
    for(const p of points.values())if(!p.seen)trace(p);
    return curves;
  }

  function resize(){
    width=innerWidth;height=innerHeight;
    scale=max(490,Math.sqrt(width*height));
    const ratio=min(max(1.5,devicePixelRatio||1),2,max(1,Math.sqrt(4200000/(width*height))));
    canvas.width=Math.ceil(width*ratio);
    canvas.height=Math.ceil(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.lineWidth=min(1.7,max(1.15,scale/830));
    ctx.lineJoin=ctx.lineCap='round';
    ink=ctx.createLinearGradient(0,0,width,height);
    ink.addColorStop(0,'#c0c9c940');
    ink.addColorStop(.42,'#97aba935');
    ink.addColorStop(.7,'#b0b0c028');
    ink.addColorStop(1,'#95bbb63b');
    paths=contours(width/scale,height/scale);
  }

  function draw(){
    const t=time*.24;
    const radius=min(220,max(115,scale*.16)), inv=1/(radius*radius);
    const dragX=x-trailX,dragY=y-trailY;
    const drag=.65/(1+Math.hypot(dragX,dragY)/(radius*.45));
    ctx.clearRect(0,0,width,height);
    ctx.beginPath();
    for(const {base,xy,closed} of paths){
      // Successive shears let adjacent lines flow together without folding.
      for(let k=0;k<base.length;k+=2){
        const u=base[k]+.074*sin(base[k+1]*8+t)+.024*cos(base[k+1]*4-t*1.65);
        const v=base[k+1]+.079*cos(u*7-t*.9)+.021*sin(u*4+t*1.4);
        let sx=width*.5+scale*u,sy=height*.5+scale*v;
        const rx=sx-x,ry=sy-y,r2=(rx*rx+ry*ry)*inv;
        if(pressure>.001&&r2<9){
          const weight=pressure*exp(-r2);
          sx+=weight*(rx*.50+dragX*drag);
          sy+=weight*(ry*.50+dragY*drag);
        }
        xy[k]=sx;xy[k+1]=sy;
      }
      // Consecutive quadratic curves meet at a common midpoint with equal tangents.
      const n=xy.length;
      ctx.moveTo((xy[0]+xy[2])/2,(xy[1]+xy[3])/2);
      for(let k=2;k<n-2;k+=2){
        ctx.quadraticCurveTo(xy[k],xy[k+1],(xy[k]+xy[k+2])/2,(xy[k+1]+xy[k+3])/2);
      }
      if(closed){
        ctx.quadraticCurveTo(xy[n-2],xy[n-1],(xy[n-2]+xy[0])/2,(xy[n-1]+xy[1])/2);
        ctx.quadraticCurveTo(xy[0],xy[1],(xy[0]+xy[2])/2,(xy[1]+xy[3])/2);
        ctx.closePath();
      }
    }
    ctx.strokeStyle=ink;
    ctx.stroke();
    if(pressure>.01){
      const glow=ctx.createRadialGradient(x,y,0,x,y,radius*1.6);
      glow.addColorStop(0,'rgba(122,226,200,'+pressure*.42+')');
      glow.addColorStop(1,'rgba(122,226,200,0)');
      ctx.strokeStyle=glow;
      ctx.stroke();
    }
  }

  function tick(now){
    const moving=Math.abs(tx-x)+Math.abs(ty-y)+Math.abs(x-trailX)+Math.abs(y-trailY)>1;
    const fast=(moving&&pressure>.01)||Math.abs(target-pressure)>.01;
    if(now-last>=1000/(fast?60:30)-1){
      const dt=min(now-last,65)/1000;
      last=now;
      time+=dt;
      const follow=1-exp(-dt*27),lag=1-exp(-dt*8);
      x+=(tx-x)*follow;y+=(ty-y)*follow;
      trailX+=(x-trailX)*lag;trailY+=(y-trailY)*lag;
      pressure+=(target-pressure)*(1-exp(-dt*(target?12:6)));
      draw();
    }
    frame=requestAnimationFrame(tick);
  }
  function restart(){
    cancelAnimationFrame(frame);
    if(document.hidden||panel.open)return;
    if(width!==innerWidth||height!==innerHeight)resize();
    if(calm.matches)pressure=target=0;
    draw();
    last=performance.now();
    if(!calm.matches)frame=requestAnimationFrame(tick);
  }
  function release(){target=0}
  document.addEventListener('pointermove',e=>{
    if(calm.matches||panel.open||e.pointerType==='touch')return;
    tx=e.clientX;ty=e.clientY;
    if(pressure<.01){x=trailX=tx;y=trailY=ty}
    target=1;
  },{passive:true});
  document.documentElement.addEventListener('pointerleave',release);
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',restart);
  window.addEventListener('resize',restart);
  new MutationObserver(()=>{release();restart()}).observe(panel,{attributes:true,attributeFilter:['open']});
  calm.addEventListener('change',restart);
  restart();
})();
