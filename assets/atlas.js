/* Plymouth Dockyards — local cartography and evidence browser. No runtime API keys or tile requests. */
(() => {
  'use strict';
  const A = window.PLY_ATLAS;
  const $ = id => document.getElementById(id);
  const props = f => f.properties;
  const byID = new Map(A.records.map(r => [r.id, r]));
  const byPlace = new Map(A.features.map(f => [f.id, f]));
  const areas = [...new Set(A.features.map(f => props(f).area))];
  const countries = [...new Set(A.records.flatMap(r => Object.keys(r.interests)))].sort();
  const palette = {'Ports & wharves':'port','Marinas & boatyards':'marina','Historic estate':'heritage','Workshops & offices':'works','District':'district'};
  const codes = {'United Kingdom':'GB','United States':'US',Canada:'CA',Singapore:'SG',Kuwait:'KW',Australia:'AU',Belgium:'BE',France:'FR',Netherlands:'NL',Jersey:'JE',Guernsey:'GG','Pooled funds':'—'};
  const countryColour = {'United Kingdom':'#3d7c88','United States':'#c96d48',Canada:'#ac4d69',Singapore:'#8877b1',Kuwait:'#a28235',Australia:'#438f77',Belgium:'#be8c56',France:'#607ead',Netherlands:'#d47f45',Jersey:'#678450',Guernsey:'#a66b30','Pooled funds':'#80838b'};
  const isCountryColour=()=>$('colour-by').value==='country';
  const titles = {
    atlas:['Waterfront ownership','Explore the properties, companies and countries behind Plymouth’s waterfront.'],
    countries:['Country connections','Follow each country or fund from the ownership record to the waterfront.'],
    register:['Ownership register','Read the evidence for each property, company and investor, then locate it on the map.'],
    sources:['Sources & map data','Trace a location, check the evidence or use the overlays in your own map.']
  };
  const canonical='https://marslauncher.github.io/Plymouth_Dockyards/';
  const esc = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name) => '<svg aria-hidden="true"><use href="#ico-'+name+'"/></svg>';
  const normal=s=>String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'');
  const locText=new Map(A.features.map(f=>[f.id,normal([props(f).name,props(f).area,props(f).kind,props(f).precision].join(' '))]));
  const recText=new Map(A.records.map(r=>[r.id,normal([r.name,r.holder,r.title,r.description,r.evidence,r.group,...Object.keys(r.interests).map(c=>c+' '+(codes[c]||''))].join(' '))]));
  function option(value,label){const o=document.createElement('option');o.value=value;o.textContent=label;return o}
  countries.forEach(c=>$('country').append(option(c,c)));
  A.types.forEach(c=>$('interest').append(option(c,c)));
  areas.forEach(c=>$('area').append(option(c,c)));
  const sourceLinks=sources=>'<div class="sources-links">'+sources.map(s=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(s.url)+'">'+esc(s.label)+' ↗</a>').join('')+'</div>';
  const plural=(n,s)=>n+' '+s+(n===1?'':'s');
  const readState=()=>{
    const u=new URLSearchParams(location.search), get=k=>u.get(k)||'';
    const state={view:Object.hasOwn(titles,get('view'))?get('view'):'atlas',q:get('q').slice(0,200),country:countries.includes(get('country'))?get('country'):'',
      interest:A.types.includes(get('interest'))?get('interest'):'',region:areas.includes(get('area'))?get('area'):'',
      place:byPlace.has(get('place'))?get('place'):'',record:byID.has(get('record'))?get('record'):''};
    if(state.record && state.place && !props(byPlace.get(state.place)).records.includes(state.record))state.record='';
    return state;
  };
  let state=readState(),matches=new Map(), mapReady=false, clusterList=null, expanded=false, paintTimer=0;
  const baseMedia=window.matchMedia('(prefers-color-scheme: dark)');
  let mode=document.documentElement.dataset.mode||'system';
  function syncTheme(){
    const dark=mode==='dark'||(mode==='system'&&baseMedia.matches);
    document.documentElement.dataset.mode=mode;
    document.documentElement.dataset.effective=dark?'dark':'light';
    document.querySelector('meta[name=theme-color]').content=dark?'#101e24':'#f6f4ed';
    $('theme-open').querySelector('use').setAttribute('href',dark?'#ico-moon':'#ico-sun');
    document.querySelectorAll('[data-mode]').forEach(b=>{if(b.matches('button'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode))});
    if(mapReady){styleBase();drawMarks()}
  }
  syncTheme();baseMedia.addEventListener?.('change',syncTheme);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile=()=>window.matchMedia('(max-width:710px)').matches;
  function setPopup(control,menu,open){$(menu).hidden=!open;$(control).setAttribute('aria-expanded',String(open))}
  $('theme-open').addEventListener('click',()=>setPopup('theme-open','theme-menu',$('theme-menu').hidden));
  document.querySelectorAll('button[data-mode]').forEach(b=>b.addEventListener('click',()=>{
    mode=b.dataset.mode;try{localStorage.setItem('plymouth-theme',mode)}catch(e){}syncTheme();setPopup('theme-open','theme-menu',false);$('theme-open').focus();
  }));
  const urlFor=(st=state)=>{
    const url=new URLSearchParams();
    if(st.view!=='atlas')url.set('view',st.view);
    for(const [k,v] of Object.entries({q:st.q,country:st.country,interest:st.interest,area:st.region,place:st.place,record:st.record}))if(v)url.set(k,v);
    return url.toString();
  };
  function writeUrl(push=false){const q=urlFor(),dest=location.pathname+(q?'?'+q:'');if(dest!==location.pathname+location.search){try{history[push?'pushState':'replaceState']({},'',dest)}catch(e){}}}
  function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(paintTimer);paintTimer=setTimeout(()=>$('toast').hidden=true,2700)}
  function matchesRecord(r,f,tokens){
    const rel=state.country ? (r.interests[state.country]||[]) : Object.values(r.interests).flat();
    if(!rel.length || (state.interest && !rel.includes(state.interest)))return false;
    const text=locText.get(f.id)+' '+recText.get(r.id);return tokens.every(t=>text.includes(t));
  }
  function filter(){
    matches=new Map();
    const tokens=normal(state.q.trim()).split(/\s+/).filter(Boolean);
    for(const f of A.features){
      if(state.region && props(f).area!==state.region)continue;
      const rows=props(f).records.filter(id=>matchesRecord(byID.get(id),f,tokens));
      if(rows.length)matches.set(f.id,rows);
    }
    if(state.place&&!matches.has(state.place))state.place=state.record='';
  }
  const uniqueRows=()=>new Set([...matches.values()].flat());
  const xy=f=>[f.geometry.coordinates[1],f.geometry.coordinates[0]];
  const css=name=>getComputedStyle(document.documentElement).getPropertyValue('--'+name).trim();
  const map=L.map('map',{minZoom:12,maxZoom:19,zoomSnap:.25,zoomDelta:1,zoomControl:false,attributionControl:true,
      zoomAnimation:!reduced,fadeAnimation:!reduced,markerZoomAnimation:!reduced,preferCanvas:true,
      maxBounds:[[50.322,-4.237],[50.402,-4.045]],maxBoundsViscosity:1,scrollWheelZoom:!mobile()});
  map.setView([50.367,-4.14],14);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('Contains <a target="_blank" rel="noopener noreferrer" href="https://www.ordnancesurvey.co.uk/products/os-vectormap-district">OS data</a> © Crown copyright and database right 2026');
  L.control.scale({position:'bottomleft',metric:true,imperial:false,maxWidth:95}).addTo(map);
  const layers={},lines=new Set(['minor','main','street']);
  const layerColors={water:'sea',intertidal:'shore',lake:'sea',wood:'wood',main:'main-road',minor:'minor-road',street:'road',building:'building'};
  const vector=L.canvas({padding:.22,tolerance:0});
  const shorelineOrder=['water','intertidal','lake','wood','street','minor','main','building'];
  function opts(k){
    const c=css(layerColors[k]),z=map.getZoom();
    if(lines.has(k))return {renderer:vector,interactive:false,color:c,opacity:k==='main'?.94:.82,weight: k==='main'?(z>=16?3:1.65):k==='minor'?(z>=16?2:1.05):(z>=16?1.5:.8)};
    return {renderer:vector,interactive:false,fillColor:c,fillOpacity:1,stroke:k==='water'||k==='building',color:k==='water'?css('water-label'):css('main-road'),opacity:.32,weight:.65};
  }
  for(const k of shorelineOrder){
    const geometry={type:lines.has(k)?'MultiLineString':'MultiPolygon',coordinates:window.PLY_BASE.layers[k]};
    layers[k]=L.geoJSON(geometry,{style:()=>opts(k),interactive:false,smoothFactor:.7}).addTo(map);
  }
  function styleBase(){shorelineOrder.forEach(k=>layers[k].setStyle(opts(k)))}
  const names=L.layerGroup().addTo(map),markers=L.layerGroup().addTo(map);
  map.createPane('placeNames');map.getPane('placeNames').style.zIndex=430;map.getPane('placeNames').style.pointerEvents='none';
  const waters=new Set(['Plymouth Sound','Cattewater','Hamoaze','River Plym','River Tamar']);
  function drawNames(){
    names.clearLayers();if(!$('toggle-labels').checked)return;
    const z=map.getZoom(), seen=[], size=map.getSize();
    for(const [name,at] of Object.entries(A.labels)){
      const priority=waters.has(name)||['Plymouth','Stonehouse','Stoke'].includes(name);
      if(z<13.5&&!priority)continue;
      const pt=map.latLngToContainerPoint(at), width=name.length*(waters.has(name)?8:7)+12;
      if(pt.x-width/2<6||pt.x+width/2>size.x-6||pt.y<21||pt.y>size.y-19)continue;
      if(seen.some(s=>Math.abs(s.pt.x-pt.x)<(s.width+width)/2&&Math.abs(s.pt.y-pt.y)<18))continue;
      seen.push({pt,width});
      const html='<span class="map-name'+(waters.has(name)?' water':'')+'">'+esc(name)+'</span>';
      L.marker(at,{pane:'placeNames',interactive:false,keyboard:false,icon:L.divIcon({className:'label-icon',html,iconSize:[0,0],iconAnchor:[0,0]})}).addTo(names);
    }
    if(z<16||!$('toggle-markers').checked)return;
    const local=[...matches.keys()].map(id=>byPlace.get(id)).map(f=>({f,pt:map.latLngToContainerPoint(xy(f))}))
      .filter(({pt})=>pt.x>=0&&pt.x<=size.x&&pt.y>=0&&pt.y<=size.y)
      .sort((a,b)=>Number(b.f.id===state.place)-Number(a.f.id===state.place));
    const placed=seen.map(({pt,width})=>[pt.x-width/2,pt.y-10,pt.x+width/2,pt.y+10]);
    const intersects=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
    for(const {f,pt} of local){
      if(f.id!==state.place&&local.some(g=>g.f.id!==f.id&&g.pt.distanceTo(pt)<(flagsMode()?46:34)))continue;
      const text=props(f).name, width=Math.min(233,text.length*6.6+10);
      const gap=flagsMode()?31:14;
      const offsets=flagsMode()?[[-width/2,-37],[gap,-9],[-width-gap,-9]]:[[gap,-9],[-width-gap,-9],[-width/2,15],[-width/2,-32]];
      for(const [dx,dy] of offsets){
        const r=[pt.x+dx,pt.y+dy,pt.x+dx+width,pt.y+dy+18];
        if(r[0]<5||r[1]<48||r[2]>size.x-6||r[3]>size.y-36||placed.some(x=>intersects(x,r)))continue;
        if(local.some(g=>g.f.id!==f.id&&intersects(r,[g.pt.x-10,g.pt.y-12,g.pt.x+10,g.pt.y+10])))continue;
        placed.push(r);
        const textHtml='<span class="site-name" style="left:'+dx+'px;top:'+dy+'px">'+esc(text)+'</span>';
        L.marker(xy(f),{pane:'placeNames',interactive:false,keyboard:false,icon:L.divIcon({className:'label-icon',html:textHtml,iconSize:[0,0],iconAnchor:[0,0]})}).addTo(names);
        break;
      }
    }
  }
  function fitFeatures(fs,maxZoom=16.75,animate=false){
    if(!fs.length)return;
    if(fs.length===1){const f=fs[0];map.setView(xy(f),Math.min(maxZoom,targetZoom(f)),{animate:animate&&!reduced});return}
    const bounds=L.latLngBounds(fs.map(xy)),size=map.getSize();
    const padX=Math.round(Math.max(24,Math.min(size.x*.065,72)));
    map.fitBounds(bounds,{paddingTopLeft:[padX,54],paddingBottomRight:[padX+12,43],maxZoom,animate:animate&&!reduced});
  }
  const targetZoom=f=>({Building:17.7,Site:16.5,Approximate:15.7,District:14.75}[props(f).precision]);
  function setMapSelection(f){
    const panel=$('map-panel');
    let chip=$('map-picked');
    if(!chip){chip=document.createElement('button');chip.id='map-picked';chip.className='map-picked';panel.append(chip);chip.onclick=()=>{
      if(expanded)setExpanded(false);
      if(mobile())$('directory').scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});
      else $('directory').querySelector('summary,button')?.focus();
    }}
    chip.hidden=!f;if(f){chip.innerHTML=icon('pin')+'<span>'+esc(props(f).name)+'</span><b>Details ↓</b>';chip.setAttribute('aria-label','View details for '+props(f).name)}
  }
  const flagsMode=()=>$('colour-by').value==='ownership';
  function flag(country){
    const code=codes[country];
    if(!code || code==='—'){
      const pooled=country==='Pooled funds';
      return '<span aria-hidden="true" class="flag-face neutral '+(pooled?'pooled':'')+'">'+(pooled?'≋':'?')+'</span>';
    }
    return '<img class="flag-face" width="24" height="24" alt="" draggable="false" src="assets/vendor/circle-flags/'+code.toLowerCase()+'.svg">';
  }
  const pct=bps=>Number((bps/100).toFixed(2))+'%';
  const shareDate=value=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
  const shareRoles={'Property rights':'Property holder','Investment':'Investor','Group structure':'Group parent'};
  const rolePriority=['Property holder','Business owner','Investor','Group parent'];
  function ownershipFor(features){
    const ids=new Set(features.flatMap(f=>matches.get(f.id)||[])), links=new Map(), profileIDs=new Set();
    const required=shareRoles[state.interest];
    for(const id of ids){
      const r=byID.get(id);
      for(const [country,kinds] of Object.entries(r.ownership_links)){
        const applicable=required?kinds.filter(k=>k===required):kinds;
        if(!applicable.length)continue;
        if(!links.has(country))links.set(country,new Set());
        applicable.forEach(k=>links.get(country).add(k));
      }
      for(const key of r.share_profiles||[])profileIDs.add(key);
    }
    const profiles=[...profileIDs].map(key=>A.shareProfiles[key]);
    const rolesRank=c=>Math.min(...[...links.get(c)].map(k=>rolePriority.indexOf(k)));
    const shareRank=c=>Math.max(0,...profiles.flatMap(p=>p.portions.filter(part=>part.country===c).map(part=>part.bps)));
    const ordered=[...links.keys()].sort((a,b)=>rolesRank(a)-rolesRank(b)||shareRank(b)-shareRank(a)||a.localeCompare(b));
    const sourceRows=[...ids].map(id=>byID.get(id));
    let unknown='Owner country unverified';
    if(sourceRows.length && sourceRows.every(r=>r.id==='abps-06'))unknown='Proposed investment only';
    else if(sourceRows.length && sourceRows.every(r=>r.id==='dev-02'))unknown='Voting disclosures only';
    else if(sourceRows.length && sourceRows.every(r=>Object.values(r.interests).flat().every(v=>v==='Operation or occupation'||v==='Group structure')))unknown='Operator or occupier recorded';
    return {links,ordered,profiles,unknown};
  }
  function shareBreakdown(profile){
    const bar=profile.portions.map(part=>'<i style="flex:'+part.bps+';background:'+(countryColour[part.country]||'var(--faint)')+'"></i>').join('');
    const lines=profile.portions.map(part=>{
      const holders=part.holders.map(h=>esc(h.name)+(part.holders.length>1?' '+pct(h.bps):'')).join(' · ');
      return '<li class="holding-row">'+flag(part.country)+'<div><b>'+esc(part.label)+'</b><small>'+ (holders || 'Balance of published table')+'</small></div><strong>'+pct(part.bps)+'</strong></li>';
    }).join('');
    return '<section class="holding-card"><h4>'+esc(profile.entity)+'</h4><p class="holding-basis">'+esc(profile.basis)+' · '+shareDate(profile.date)+'</p><div class="holding-bar" aria-hidden="true">'+bar+'</div><ul>'+lines+'</ul><p class="holding-note">'+esc(profile.note)+'</p>'+sourceLinks(profile.sources)+'</section>';
  }
  function ownerPanel(owner){
    const parties=owner.ordered.map(c=>'<li>'+flag(c)+'<b>'+esc(c)+'</b><span>'+esc([...owner.links.get(c)].join(' · '))+'</span></li>').join('');
    const info=parties?'<ul class="owner-list">'+parties+'</ul>':'<p class="holding-note">'+esc(owner.unknown)+'.</p>';
    return '<section class="owner-summary"><h3>Ownership by country</h3>'+info+
      (owner.profiles.length?owner.profiles.map(shareBreakdown).join(''):'<p class="holding-note">'+(parties?'The register gives no percentage for these ownership interests.':'See the matching records below for the documented role.')+'</p>')+'</section>';
  }
  function flagStack(names,extraKey,limit){
    const ordered=names.filter(c=>c!=='Pooled funds');
    if(names.includes('Pooled funds'))ordered.push('Pooled funds');
    if(extraKey&&ordered.includes(extraKey)){
      ordered.splice(ordered.indexOf(extraKey),1);ordered.unshift(extraKey);
    }
    const visible=ordered.slice(0,limit);
    const extra=ordered.length-visible.length;
    return '<span class="flag-stack">'+(visible.length?visible.map(flag).join(''):flag(ordered[0]||null))+
      (extra>0&&visible.length?'<span class="flag-overflow">+'+extra+'</span>':'')+'</span>';
  }
  function shareCardOnMap(profile){
    const rows=profile.portions.map(part=>'<span class="map-share-line">'+flag(part.country)+'<b>'+esc(codes[part.country]==='—'?'Fund':codes[part.country]||'Other')+'</b><strong>'+pct(part.bps)+'</strong></span>').join('');
    return '<span class="map-share-card" aria-hidden="true"><span class="map-share-title">'+esc(profile.markerLabel)+'</span><span class="map-share-grid">'+rows+'</span></span>';
  }
  function flagMarker(group,owner,at){
    const count=group.features.length, single=count===1, f=group.features[0];
    const profile=single && owner.profiles.length===1 && (!state.interest||state.interest==='Investment')?owner.profiles[0]:null;
    const amount=profile && (state.country?profile.portions.find(p=>p.country===state.country):profile.portions[0]);
    const stack=flagStack(owner.ordered,state.country,single?Infinity:3);
    const point=map.latLngToContainerPoint(at),size=map.getSize();
    const side=(point.x<100?' align-left':point.x>size.x-100?' align-right':'')+(point.y>size.y-121?' above':'');
    const kind=single?(props(f).precision==='District'?'district':'place'):'group';
    const badge=amount?'<span class="flag-share-tag">'+esc(codes[amount.country]==='—'?'Fund':codes[amount.country])+' '+pct(amount.bps)+'<small>'+esc(profile.markerLabel)+'</small></span>':'';
    const detail=profile && group.selected?shareCardOnMap(profile):badge;
    return '<span class="flag-marker '+kind+side+(owner.ordered.length?'':' unknown')+'">'+stack+
      (single?'':'<span class="flag-count">'+count+'</span>')+detail+'</span>';
  }
  function flagTooltip(name,owner,single){
    const lines=owner.ordered.map(c=>'<span class="tip-line">'+flag(c)+'<b>'+esc(c)+'</b><span>'+esc([...owner.links.get(c)].join(' · '))+'</span></span>').join('');
    const quantified=single?owner.profiles.map(p=>'<span class="tip-facts"><b>'+esc(p.entity)+'</b> · '+esc(p.basis)+' · '+shareDate(p.date)+'<br>'+p.portions.map(b=>esc(b.label)+' '+pct(b.bps)).join(' · ')+'</span>').join(''):'';
    return '<span class="flag-tip"><strong>'+esc(name)+'</strong>'+(lines||'<span>'+esc(owner.unknown)+'</span>')+quantified+'</span>';
  }
  function flagAccessibleName(name,owner,single){
    const parties=owner.ordered.map(c=>c+' ('+[...owner.links.get(c)].join(', ')+')').join(', ');
    const shares=single?owner.profiles.map(p=>p.entity+', '+p.basis+', '+shareDate(p.date)+': '+p.portions.map(b=>b.label+' '+pct(b.bps)).join(', ')).join('. '):'';
    return [name,parties||owner.unknown,shares].filter(Boolean).join('. ');
  }
  function localCountries(fs){
    if(!fs.length)return [];
    if(state.country)return [state.country];
    const present=new Set(fs.flatMap(f=>(matches.get(f.id)||[]).flatMap(id=>Object.entries(byID.get(id).interests).filter(([,roles])=>!state.interest||roles.includes(state.interest)).map(([c])=>c))));
    return countries.filter(c=>present.has(c));
  }
  function countryGradient(cs){
    if(cs.length<2)return countryColour[cs[0]]||css('district');
    return 'conic-gradient('+cs.map((c,i)=>countryColour[c]+' '+(100*i/cs.length)+'% '+(100*(i+1)/cs.length)+'%').join(',')+')';
  }
  function drawLegend(){
    const defaultKey='<span class="sample point"></span>Place <span class="sample area"></span>District <span class="sample cluster">3</span>Group';
    if(flagsMode()){
      $('map-key').innerHTML=flag('United Kingdom')+' Ownership <span class="sample area"></span>District <span class="sample cluster">3</span>Locations';
      $('legend-heading').textContent='Reading the flags';
      $('legend-full').innerHTML='<p class="legend-note">Flags identify property or business holders, parents and investors in the matching records. Hover or tap for names and roles.</p><div class="legend-explain">'+flag('United Kingdom')+'<span>Recorded ownership country</span>'+flag(null)+'<span>Ownership unverified for this match</span><span class="sample area"></span><span>District reference</span><span class="sample cluster">3</span><span>Number of grouped locations</span></div><p class="legend-note">A percentage refers to the named company and share class. Select the marker for the dated breakdown.</p>';
      return;
    }
    $('map-key').innerHTML=defaultKey;
    const byCountry=isCountryColour();
    $('legend-heading').textContent=byCountry?'Countries in this view':'Location symbols';
    if(byCountry){
      const cs=localCountries([...matches.keys()].map(id=>byPlace.get(id)));
      $('legend-full').innerHTML='<p class="legend-note">Each coloured sector represents one country or fund link. Sectors have equal size.</p><div class="country-legend">'+cs.map(c=>'<button data-country="'+esc(c)+'"><span class="dot" style="--tone:'+countryColour[c]+'"></span>'+esc(c)+'</button>').join('')+'</div>';
    }else{
      $('legend-full').innerHTML=Object.entries(palette).map(([label,cls])=>'<div class="legend-row"><span class="dot '+(cls==='district'?'district':'')+'" style="--tone:var(--'+cls+')"></span>'+esc(label)+'</div>').join('');
    }
  }
  function drawMarks(){
    markers.clearLayers();setMapSelection(byPlace.get(state.place));
    if(!$('toggle-markers').checked)return;
    const ordered=[...matches.keys()].map(k=>byPlace.get(k)).sort((a,b)=>a.id.localeCompare(b.id));
    const groups=[];
    const separation=flagsMode()?(mobile()?48:46):(mobile()?34:33);
    for(const f of ordered){
      const p=map.project(xy(f)),selected=state.place===f.id;
      let best=null;
      if(!selected)for(const g of groups){if(!g.selected&&p.distanceTo(g.anchor)<separation){best=g;break}}
      if(best)best.features.push(f);else groups.push({features:[f],anchor:p,selected});
    }
    for(const g of groups){
      const fs=g.features,one=fs.length===1,f=fs[0],v=props(f),district=v.precision==='District';
      const at=one?xy(f):L.latLngBounds(fs.map(xy)).getCenter();
      const className='place-icon'+(g.selected?' chosen':'')+(v.precision==='Approximate'?' approx':'');
      let html=one?'<span class="'+(district?'district-shape':'place-shape')+'" style="--tone:var(--'+palette[v.kind]+')"></span>':'<span class="cluster-shape">'+fs.length+'</span>';
      const owner=flagsMode()?ownershipFor(fs):null;
      if(owner){
        html=flagMarker(g,owner,at);
      }else if(isCountryColour()){
        const cs=localCountries(fs), bg=countryGradient(cs);
        html='<span class="country-symbol '+(one?(district?'is-district':'is-place'):'is-group')+'" style="--gradient:'+bg+'"><b>'+(one?'':fs.length)+'</b></span>';
      }
      const label=one?v.name:plural(fs.length,'location')+' · zoom or open group';
      const accessible=owner?flagAccessibleName(label,owner,one):label;
      const dimension=owner?44:34;
      const mark=L.marker(at,{keyboard:true,alt:accessible,riseOnHover:true,zIndexOffset:g.selected?900:one?50:100,icon:L.divIcon({className,html,iconSize:[dimension,dimension],iconAnchor:[dimension/2,dimension/2]})}).addTo(markers);
      mark.getElement().setAttribute('aria-label',accessible);
      if(one)mark.getElement().dataset.placeId=f.id;
      const tooltip=owner?flagTooltip(one?v.name:plural(fs.length,'location'),owner,one):esc(one?v.name:plural(fs.length,'location'));
      mark.bindTooltip(tooltip,{direction:owner?'auto':'top',offset:owner?[6,0]:[0,-12],opacity:1,className:owner?'ownership-tooltip':''});
      mark.on('click',()=>{
        if(one){selectPlace(f.id,'',false);return}
        if(map.getZoom()>=18.4){clusterList=fs.map(z=>z.id);state.place=state.record='';writeUrl();renderSidebar();if(mobile())$('directory').scrollIntoView({block:'start'});return}
        const old=map.getZoom();fitFeatures(fs,Math.min(19,old+2.25),false);
        if(map.getZoom()<=old)map.setView(at,Math.min(19,old+1.5),{animate:false});
      });
    }
  }
  map.on('zoomend',()=>{styleBase();drawNames();drawMarks();$('zoom-in').disabled=map.getZoom()>=map.getMaxZoom();$('zoom-out').disabled=map.getZoom()<=map.getMinZoom()});
  map.on('moveend',drawNames);
  $('zoom-in').onclick=()=>map.zoomIn();$('zoom-out').onclick=()=>map.zoomOut();
  $('fit').onclick=()=>{fitFeatures([...matches.keys()].map(k=>byPlace.get(k)),17,false);toast(plural(matches.size,'matching location'))};
  $('toggle-labels').onchange=drawNames;
  $('toggle-roads').onchange=()=>{for(const k of ['street','minor','main']){$('toggle-roads').checked?layers[k].addTo(map):map.removeLayer(layers[k])}if(map.hasLayer(layers.building))layers.building.bringToFront()};
  $('toggle-markers').onchange=()=>{drawNames();drawMarks()};
  $('layers-open').onclick=()=>setPopup('layers-open','layer-menu',$('layer-menu').hidden);
  $('colour-by').onchange=()=>{drawLegend();drawNames();drawMarks()};
  function setExpanded(on){
    expanded=on;$('map-panel').classList.toggle('expanded',on);$('expand').setAttribute('aria-pressed',String(on));
    $('expand').setAttribute('aria-label',on?'Restore map size':'Expand map');$('expand').title=on?'Restore map size':'Expand map';
    document.body.style.overflow=on?'hidden':'';requestAnimationFrame(()=>map.invalidateSize({pan:false}));
  }
  $('expand').onclick=()=>setExpanded(!expanded);
  document.addEventListener('click',e=>{
    if(!e.target.closest('.theme-wrap'))setPopup('theme-open','theme-menu',false);
    if(!e.target.closest('#layers-open,#layer-menu'))setPopup('layers-open','layer-menu',false);
  });
  new ResizeObserver(()=>{if(state.view==='atlas'){map.invalidateSize({pan:false});drawNames();drawMarks()}}).observe($('map-panel'));
  mapReady=true;
  function listRow(f){
    const p=props(f),s=matches.get(f.id)||[],tone=palette[p.kind];
    return '<button class="place-row" data-pick="'+esc(p.id)+'"><span class="dot '+(tone==='district'?'district':'')+'" style="--tone:var(--'+tone+')"></span><span class="place-text"><b>'+esc(p.name)+'</b><small>'+esc(p.precision)+' · '+plural(s.length,'record')+'</small></span><span class="row-arrow" aria-hidden="true">›</span></button>';
  }
  function recordCard(r,open){
    const cn=state.country?[state.country]:Object.keys(r.interests);
    return '<details class="record"'+(open?' open':'')+'><summary>'+esc(r.name)+'</summary><div class="record-meta"><span class="data-pill'+(r.id==='abps-06'?' pending':'')+'">'+esc(r.title)+'</span></div><p class="holder"><strong>'+esc(r.holder)+'</strong></p><p class="evidence">'+esc(r.description)+'</p><p class="evidence">'+esc(r.evidence)+'</p><div class="record-meta">'+cn.map(c=>'<button class="tag-btn" data-country="'+esc(c)+'" title="Explore all '+esc(c)+' connections">'+esc(c)+'</button>').join('')+'</div>'+sourceLinks(r.sources)+'</details>';
  }
  function selectPlace(id,record='',move=true){
    const f=byPlace.get(id);if(!f)return;
    if(!matches.has(id)){state.q=state.country=state.interest=state.region='';filter()}
    state.place=id;state.record=record;state.view='atlas';clusterList=null;writeUrl(true);render(false);
    if(move){map.setView(xy(f),targetZoom(f),{animate:false});if(mobile())$('map-panel').scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'})}
    else if(!mobile()&&!expanded)$('directory-content').querySelector('h2')?.focus({preventScroll:true});
  }
  function detailView(f){
    const p=props(f),rows=matches.get(f.id)||[];
    const owner=ownershipFor([f]);
    const other=[...new Set(rows.flatMap(id=>byID.get(id).places).filter(id=>id!==f.id))];
    return '<div class="detail-head"><div class="detail-tools"><button data-action="back">'+icon('back')+'All matching places</button><button data-action="copy">'+icon('link')+'Copy link</button></div><div class="overline">'+esc(p.area)+'</div><h2 tabindex="-1">'+esc(p.name)+'</h2><div class="detail-summary"><span class="dot" style="--tone:var(--'+palette[p.kind]+')"></span>'+esc(p.kind)+' · '+esc(p.precision)+'</div></div>'+
      '<div class="scroller detail-body">'+ownerPanel(owner)+'<strong>Location evidence</strong><p class="method">'+esc(p.method)+'</p>'+sourceLinks(p.sources)+
      '<h3 class="subhead">'+plural(rows.length,'matching ownership record')+'</h3>'+rows.map((rid,i)=>recordCard(byID.get(rid),state.record?rid===state.record:i===0)).join('')+
      (other.length?'<h3 class="subhead">Other places in these records</h3><div class="quick-areas">'+other.map(id=>'<button data-related="'+esc(id)+'">'+esc(props(byPlace.get(id)).name)+'</button>').join('')+'</div>':'')+'</div>';
  }
  function renderSidebar(){
    const panel=$('directory-content');
    if(state.place){panel.innerHTML=detailView(byPlace.get(state.place));return}
    const groups=areas.map(a=>[a,A.features.filter(f=>props(f).area===a&&matches.has(f.id)&&(!clusterList||clusterList.includes(f.id))).sort((a,b)=>props(a).name.localeCompare(props(b).name,'en-GB',{numeric:true}))]).filter(x=>x[1].length);
    const visible=groups.reduce((n,g)=>n+g[1].length,0);
    const quick=(!state.region&&!state.country&&!state.interest&&!state.q&&!clusterList)?'<div class="quick-areas"><button data-region="Royal William Yard">Royal William Yard ↗</button><button data-region="Millbay">Millbay ↗</button></div>':'';
    panel.innerHTML='<div class="dir-head"><div class="dir-top"><h2>'+(clusterList?'Grouped places':state.region?esc(state.region):'Location index')+'</h2><span class="count-bubble">'+visible+'</span></div><p>'+plural(uniqueRows().size,'register entry').replace('entrys','entries')+' across the matching locations</p>'+quick+(clusterList?'<button class="text-btn" data-action="back">Show all matches</button>':'')+'</div>'+
      '<div class="scroller">'+(visible?groups.map(([a,fs])=>'<div class="group-label">'+esc(a)+'</div>'+fs.map(listRow).join('')).join(''):'<div class="empty"><h3>No matching locations</h3><p>Try another name, country or interest.</p><button class="small-btn" data-action="clear">Clear filters</button></div>')+'</div>'+
      '<div class="dir-foot"><span>Reference points · 19 Dec 2026</span><button class="text-btn" data-nav="sources">Map data ↗</button></div>';
  }
  function countriesView(){
    const ranking=countries.map(c=>{const rs=A.records.filter(r=>r.interests[c]);return {c,rs,n:new Set(rs.flatMap(r=>r.places)).size,roles:[...new Set(rs.flatMap(r=>r.interests[c]))]}}).sort((a,b)=>b.n-a.n||a.c.localeCompare(b.c));
    $('countries-view').innerHTML='<div class="other-header"><div><h2>Waterfront links by country</h2><p class="hint">Each bar counts distinct map locations. Several countries can be linked to the same place. Jersey, Guernsey and pooled funds have separate entries.</p></div></div><div class="country-grid">'+ranking.map(({c,rs,n,roles})=>'<button class="country-card" data-country="'+esc(c)+'"><span class="country-ident">'+flag(c)+'<span aria-hidden="true">↗</span></span><h2>'+esc(c)+'</h2><div class="bar"><i style="--percent:'+(100*n/ranking[0].n)+'%"></i></div><p><b>'+plural(n,'location')+'</b> · '+plural(rs.length,'record')+'</p><p>'+esc(roles.join(' · '))+'</p></button>').join('')+'</div>';
  }
  function registerView(){
    const rows=A.records.filter(r=>uniqueRows().has(r.id));
    const links=r=>r.places.filter(k=>matches.get(k)?.includes(r.id)).map(k=>'<button data-pick="'+esc(k)+'" data-record="'+esc(r.id)+'">'+esc(props(byPlace.get(k)).name)+' ↗</button>').join('');
    $('register-view').innerHTML='<div class="other-header"><div><h2>'+plural(rows.length,'ownership record')+'</h2><p class="hint">Expand a name for the evidence or select a location to open it on the atlas.</p></div><a class="action-link" href="data/ownership.csv" download>'+icon('download')+'CSV</a></div>'+
      (rows.length?'<div class="table-shell"><div class="table-scroll"><table><thead><tr><th scope="col">Property or company</th><th scope="col">Holder</th><th scope="col">Country connection</th><th scope="col">Map locations</th></tr></thead><tbody>'+
        rows.map(r=>'<tr><td><details><summary class="table-title">'+esc(r.name)+'</summary><p>'+esc(r.evidence)+'</p>'+sourceLinks(r.sources)+'</details><p>'+esc(r.title)+'</p></td><td>'+esc(r.holder)+'</td><td>'+esc(r.description)+'</td><td><div class="table-links">'+links(r)+'</div></td></tr>').join('')+
        '</tbody></table></div></div>':'<div class="empty"><h3>No matching records</h3><p>Try a broader search or clear the filters.</p><button data-action="clear" class="small-btn">Clear filters</button></div>');
  }
  const downloads=[['data/Plymouth_Dockyards.kmz','Offline Google Earth · KMZ'],['data/Plymouth_Dockyards.kml','Google Earth · KML'],['data/places.geojson','GIS · GeoJSON'],['data/ownership.csv','Register · CSV'],['data/ownership.json','Register · JSON'],['data/share-disclosures.json','Company shares · JSON']];
  function sourcesView(){
    const ref=(title,url,note)=>'<div class="source-item"><a target="_blank" rel="noopener noreferrer" href="'+url+'">'+title+' ↗</a><p>'+note+'</p></div>';
    $('sources-view').innerHTML='<div class="document-grid"><article class="document"><div class="doc-section"><h2>Reading the atlas</h2><p>The map links '+A.records.length+' public-record entries to '+A.features.length+' geographic reference points. One entry can cover several buildings, and several companies can share a site. A point does not measure acreage or establish a legal boundary.</p><h3>Location precision</h3><ul><li><b>Building.</b> A published building reference from a council, planning or heritage record.</li><li><b>Site.</b> An estate, terrace, basin or published marina arrival point.</li><li><b>Approximate.</b> An address, postcode, planning figure or nearby reference that places the site broadly.</li><li><b>District.</b> A shared neighbourhood label for naval and mixed-use estates, selected commercial infrastructure or associated companies.</li></ul>'+
      '<h3>Country and interest</h3><p>The default flags identify recorded property and business holders, parents and investors. The all-connections layer also includes occupiers and proposed investors. A question mark indicates that the matching records do not identify an owner country. Corporate share percentages carry the company name, share class and reporting date. Select both a country and an interest to find records where that country has that role. A proposed investment appears separately from completed holdings. Countries can overlap at the same location.</p></div>'+
      '<div class="doc-section"><h2>Use the data</h2><p>Open the KMZ in Google Earth for a copy with bundled flag icons, or import the KML into Google Earth or My Maps. QGIS accepts the GeoJSON directly. Both overlays use WGS 84 points and carry precision and register identifiers.</p><div class="actions">'+downloads.map(([url,label])=>'<a download class="action-link" href="'+url+'">'+icon('download')+esc(label)+'</a>').join('')+'</div></div></article>'+
      '<article class="document"><h2>Source material</h2>'+ref('Original ownership report','Plymouth_Dockyard_Ownership.html','19 December 2026 edition. It includes the original qualifications, company filings and ownership links.')+
      ref('Plymouth City Council','https://www.plymouth.gov.uk/council-land-and-property','Council land and property register, 18 September 2026. Asset references locate public buildings and estates.')+
      ref('Historic England','https://historicengland.org.uk/listing/the-list/','National Heritage List references locate the heritage buildings at Royal William Yard and the Stonehouse waterfront.')+
      ref('Ordnance Survey','https://www.ordnancesurvey.co.uk/products/os-vectormap-district','OS VectorMap District, tile SX. A local extract supplies the shoreline, streets, woodland and general place references.')+
      ref('Companies House','https://find-and-update.company-information.service.gov.uk/','The register links to the original company filings for property charges, parent companies and ownership interests.')+
      ref('Map licensing and attribution','DATA-NOTICES.txt','The map and interface work offline. External evidence links open their publishers’ websites.')+
      '<h3>Title boundaries</h3><p>For a particular landholding, its registered title and plan are the relevant records. The map uses reference points for all interests.</p></article></div>';
  }
  function render(camera=false){
    filter();
    for(const name of Object.keys(titles))$(name+'-view').hidden=state.view!==name;
    $('page-title').textContent=titles[state.view][0];$('page-intro').textContent=titles[state.view][1];
    $('filter-bar').hidden=!['atlas','register'].includes(state.view);
    $('search').value=state.q;$('country').value=state.country;$('interest').value=state.interest;$('area').value=state.region;
    $('clear').disabled=!(state.q||state.country||state.interest||state.region);
    document.querySelectorAll('nav [data-nav]').forEach(b=>{if(b.dataset.nav===state.view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
    if(state.view==='atlas'){
      renderSidebar();map.invalidateSize({pan:false});
      if(camera){if(state.place)map.setView(xy(byPlace.get(state.place)),targetZoom(byPlace.get(state.place)),{animate:false});else fitFeatures([...matches.keys()].map(k=>byPlace.get(k)),state.region?17:15.5)}
      drawNames();drawMarks();drawLegend();
    }else if(state.view==='countries')countriesView();else if(state.view==='register')registerView();else sourcesView();
    $('announce').textContent=state.view==='countries'?'Country connections':state.view==='sources'?'Map sources and downloads':plural(matches.size,'location')+' and '+plural(uniqueRows().size,'ownership record');
  }
  function changeFilter(key,value,push=false){
    state[key]=value;state.place=state.record='';clusterList=null;writeUrl(push);render(true);
  }
  function clearFilters(){
    state.q=state.country=state.region=state.interest=state.place=state.record='';clusterList=null;writeUrl(true);render(true);
  }
  function countryTravel(c){
    setPopup('layers-open','layer-menu',false);
    state={view:'atlas',q:'',country:c,interest:'',region:'',place:'',record:''};clusterList=null;writeUrl(true);render(true);
    if(mobile())$('filter-bar').scrollIntoView({block:'start'});
  }
  async function copyLink(){
    const url=canonical+(urlFor()?'?'+urlFor():'');
    try{await navigator.clipboard.writeText(url);toast('Atlas link copied')}catch(e){window.prompt('Copy this atlas link',url)}
  }
  $('search').addEventListener('input',()=>changeFilter('q',$('search').value.slice(0,200)));
  $('country').onchange=()=>changeFilter('country',$('country').value,true);
  $('interest').onchange=()=>changeFilter('interest',$('interest').value,true);
  $('area').onchange=()=>changeFilter('region',$('area').value,true);
  $('clear').onclick=clearFilters;
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-nav],[data-pick],[data-related],[data-action],[data-country],[data-region]');if(!el)return;
    if(el.dataset.nav){e.preventDefault();state.view=el.dataset.nav;state.place=state.record='';clusterList=null;writeUrl(true);render(true);if(el.closest('footer')||el.closest('#directory'))window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});return}
    if(el.dataset.pick){selectPlace(el.dataset.pick,el.dataset.record||'');return}
    if(el.dataset.related){selectPlace(el.dataset.related);return}
    if(el.dataset.country){countryTravel(el.dataset.country);return}
    if(el.dataset.region){changeFilter('region',el.dataset.region,true);return}
    if(el.dataset.action==='back'){state.place=state.record='';clusterList=null;writeUrl(true);render(false)}
    if(el.dataset.action==='copy')copyLink();
    if(el.dataset.action==='clear')clearFilters();
  });
  window.addEventListener('popstate',()=>{state=readState();clusterList=null;render(true)});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(!$('theme-menu').hidden){setPopup('theme-open','theme-menu',false);$('theme-open').focus()}
      else if(!$('layer-menu').hidden){setPopup('layers-open','layer-menu',false);$('layers-open').focus()}
      else if(expanded){setExpanded(false);$('expand').focus()}
      else if(state.place){state.place=state.record='';writeUrl();render(false)}
    }
    if(e.key==='/'&&!['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)&&!$('filter-bar').hidden&&!e.metaKey&&!e.ctrlKey){e.preventDefault();$('search').focus()}
  });
  render(true);
})();
