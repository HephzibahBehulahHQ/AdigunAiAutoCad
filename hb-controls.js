/* Native preference and model-derived lesson controls. No document/model replacement. */
(() => {
  const header = document.querySelector('#hb-company-header');
  const nativeLanguage = document.querySelector('#cadLanguage');
  if (!header || !nativeLanguage) return;
  const copy = {
    en: ['Language','Light theme','Dark theme','Open Studio →','← Overview','Draw the circuit.','Trace the signal.','Draft electrical schematics with native components, terminals and connected wires.','Trace the signal','Show all wires','Guide and film','Close','Published S7-1200 loopback drawing','Highlight the actual DQ a.0 net and read its model-derived terminal connections.','From schematic to signal list'],
    de: ['Sprache','Helle Darstellung','Dunkle Darstellung','Studio öffnen →','← Übersicht','Schaltkreis zeichnen.','Signal verfolgen.','Zeichnen Sie Schaltpläne mit nativen Bauteilen, Klemmen und verbundenen Leitungen.','Signal verfolgen','Alle Leitungen zeigen','Anleitung und Film','Schließen','Veröffentlichter S7-1200-Loopback-Schaltplan','Heben Sie das tatsächliche Netz DQ a.0 hervor und lesen Sie die aus dem Modell ermittelten Klemmenverbindungen.','Vom Schaltplan zur Signalliste'],
    yo: ['Èdè','Àwọ̀ fẹ́ẹ́rẹ́','Àwọ̀ dúdú','Ṣí Studio →','← Àkótán','Ya circuit náà.','Tẹ̀lé signal náà.','Ya schematic iná pẹ̀lú component, terminal àti wire tí ó so mọ́ ara wọn.','Tẹ̀lé signal','Fi gbogbo wire hàn','Ìtọ́sọ́nà àti fíìmù','Pa dé','Àwòrán S7-1200 loopback tí a tẹ̀ jáde','Fi net DQ a.0 gidi hàn, kí o ka ìsopọ̀ terminal tí model ṣe ìṣirò rẹ̀.','Láti schematic sí àkọsílẹ̀ signal'],
    pcm: ['Language','Light theme','Dark theme','Open Studio →','← Overview','Draw di circuit.','Trace di signal.','Draw electrical schematic with native parts, terminals and connected wires.','Trace di signal','Show all wires','Guide and film','Close','Published S7-1200 loopback drawing','Highlight di actual DQ a.0 net and read di terminal connections from di real model.','From schematic to signal list']
  };
  const tools = document.createElement('div'); tools.className='hb-preferences';
  const language=document.createElement('select');language.id='hbLanguage';
  for(const option of nativeLanguage.options)language.add(new Option(option.textContent,option.value));
  const theme=document.createElement('button');theme.type='button';theme.id='hbTheme';
  tools.append(language,theme);header.insertBefore(tools,header.querySelector('.hb-studio-link'));
  const figure=document.querySelector('.studio-preview');
  const trace=document.createElement('button');trace.type='button';trace.id='hbTrace';trace.setAttribute('aria-pressed','false');
  figure.insertBefore(trace,figure.firstChild);
  const explanation=document.createElement('p');explanation.className='hb-trace-note';figure.append(explanation);
  trace.onclick=()=>{const active=trace.getAttribute('aria-pressed')!=='true';trace.setAttribute('aria-pressed',String(active));figure.classList.toggle('hb-tracing',active);update();};
  theme.onclick=()=>window.dispatchEvent(new Event('hb-theme-toggle'));
  language.onchange=()=>{nativeLanguage.value=language.value;nativeLanguage.dispatchEvent(new Event('change',{bubbles:true}));};
  const guide=document.querySelector('.overview-guide');const dialog=document.createElement('dialog');dialog.id='hbReference';
  const close=document.createElement('button');close.type='button';close.onclick=()=>dialog.close();dialog.append(close,guide);document.body.append(dialog);
  const film=document.createElement('section');
  const filmTitle=document.createElement('h2');filmTitle.textContent='Native S7-1200 workflow';
  const video=document.createElement('video');video.controls=true;video.preload='none';video.poster='./media/autocad-native-studio-poster.png';video.src='./media/autocad-native-studio.mp4';video.setAttribute('playsinline','');
  const captions=document.createElement('track');captions.kind='captions';captions.srclang='en';captions.label='English';captions.src='./media/autocad-native-studio.vtt';captions.default=true;video.append(captions);
  const download=document.createElement('a');download.href=video.src;download.download='autocad-native-studio.mp4';download.textContent='Download native workflow film (MP4)';
  film.append(filmTitle,video,download);dialog.append(film);dialog.addEventListener('close',()=>video.pause());
  const help=document.createElement('button');help.type='button';help.id='hbReferenceOpen';help.onclick=()=>dialog.showModal();document.querySelector('#hb-company-footer').insertBefore(help,document.querySelector('.hb-social-links'));
  function update(){
    const c=copy[nativeLanguage.value]||copy.en;
    language.value=nativeLanguage.value;language.setAttribute('aria-label',c[0]);
    const light=document.documentElement.dataset.hbTheme==='light';theme.textContent=light?'◐':'☀';theme.setAttribute('aria-label',c[light?2:1]);theme.title=c[light?2:1];
    const title=document.querySelector('#overview-title');title.replaceChildren(document.createTextNode(c[5]),document.createElement('br'));const em=document.createElement('em');em.textContent=c[6];title.append(em);
    document.querySelector('.overview-hero>div>p:not(.hb-product-eyebrow)').textContent=c[7];
    const enter=header.querySelector('.hb-studio-link');enter.textContent=document.body.classList.contains('hb-studio-mode')?c[4]:c[3];
    trace.textContent=c[trace.getAttribute('aria-pressed')==='true'?9:8];explanation.textContent=c[13];
    document.querySelector('#overviewSchematic').setAttribute('aria-label',c[12]);
    help.textContent=c[10];help.title=c[10];help.setAttribute("aria-label",c[10]);close.textContent=c[11];dialog.setAttribute('aria-label',c[10]);document.querySelector('#guide-title').textContent=c[14];
  }
  nativeLanguage.addEventListener('change',update);
  new MutationObserver(update).observe(document.documentElement,{attributes:true,attributeFilter:['data-hb-theme','lang']});
  new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['class']});
  update();
})();
