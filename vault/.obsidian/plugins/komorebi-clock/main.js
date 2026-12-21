'use strict';
const { Plugin, PluginSettingTab, Setting, Modal, Notice, MarkdownRenderChild } = require('obsidian');
const COLLECTIONS = Object.freeze({
  dia:['aurora','sakura','agua','hoy','montana','costa-kii','invernadero-kioto'],
  tarde:['otono','costa','arroz','templo','crepusculo','tren-arrozales'],
  noche:['forest','personal','cursos','knowledge','uniovi','biblioteca-lluvia']
});
const LABELS={dia:'Día',tarde:'Tarde',noche:'Noche'};
const NAMES={aurora:'Rayos de sol entre los cedros',sakura:'Jardín de sakura',agua:'Río turquesa',hoy:'Amanecer entre árboles',montana:'Pradera de los Alpes',otono:'Lago de otoño',costa:'Costa dorada',arroz:'Arrozales al sol',templo:'Templo al atardecer',crepusculo:'Valle de crepúsculo',forest:'Bosque nocturno',personal:'Refugio junto al lago',cursos:'Sendero japonés',knowledge:'Árbol bajo la luna',uniovi:'Claustro universitario','costa-kii':'Costa de Kii al amanecer','invernadero-kioto':'Invernadero de Kioto','tren-arrozales':'Tren entre arrozales al atardecer','biblioteca-lluvia':'Biblioteca bajo la lluvia'};
const ALL=Object.values(COLLECTIONS).flat();
const DEFAULTS={opacity:75,focus:false,mode:'auto',photo:'forest'};
function clean(raw){
  const value=Number(raw?.opacity);
  return {opacity:Number.isFinite(value)?Math.round(Math.max(60,Math.min(95,value))):75,
    focus:raw?.focus===true,mode:raw?.mode==='manual'?'manual':'auto',
    photo:ALL.includes(raw?.photo)?raw.photo:'forest'};
}
function phaseOf(photo){return Object.keys(COLLECTIONS).find(k=>COLLECTIONS[k].includes(photo))||'noche';}
function selection(now){
  const h=now.getHours(), group=h<7||h>=17?'noche':h<14?'dia':'tarde';
  const day=Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000);
  const slot=day*48+h*2+Math.floor(now.getMinutes()/30);
  const options=COLLECTIONS[group], index=((slot%options.length)+options.length)%options.length;
  return {group,photo:options[index]};
}
function untilNextHalfHour(now){
  return 1800000-(((now.getMinutes()%30)*60+now.getSeconds())*1000+now.getMilliseconds())+50;
}

class StudentClock extends MarkdownRenderChild {
  onload(){
    this.clock=this.containerEl.createDiv({cls:'ks-live-clock'});
    const time=this.clock.createDiv({cls:'ks-time'});
    const date=this.clock.createDiv({cls:'ks-date'});
    const formatTime=new Intl.DateTimeFormat('es-ES',{hour:'2-digit',minute:'2-digit'});
    const formatDate=new Intl.DateTimeFormat('es-ES',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
    const tick=()=>{const now=new Date();time.setText(formatTime.format(now));date.setText(formatDate.format(now));};
    tick();
    this.registerInterval(window.setInterval(tick,15000));
  }
  onunload(){this.clock?.remove();}
}
class ControlsModal extends Modal {
  constructor(app,plugin){super(app);this.plugin=plugin;}
  onOpen(){this.setTitle('🌌 Komorebi · Apariencia');this.render();}
  render(){this.contentEl.empty();this.plugin.renderControls(this.contentEl,()=>this.render());}
  onClose(){this.contentEl.empty();}
}
class KomorebiSettings extends PluginSettingTab {
  constructor(app,plugin){super(app,plugin);this.plugin=plugin;}
  display(){this.containerEl.empty();this.containerEl.createEl('h2',{text:'Komorebi · Apariencia'});this.plugin.renderControls(this.containerEl,()=>this.display());}
}
module.exports=class KomorebiClock extends Plugin {
  async onload(){
    this.settings=clean({...DEFAULTS,...await this.loadData()});this.timer=null;this.saveTimer=null;this.saveChain=Promise.resolve();
    this.wallpaperUrls=new Map();this.wallpapersActive=true;
    this.registerMarkdownPostProcessor((el,ctx)=>{
      for(const box of el.querySelectorAll('.callout[data-callout="ks-masthead"] > .callout-content')){
        if(!box.querySelector('.ks-live-clock'))ctx.addChild(new StudentClock(box));
      }
    });
    this.bindWallpaperResources();
    this.app.workspace.onLayoutReady(()=>{if(this.wallpapersActive){this.bindWallpaperResources();this.refresh?.();}});
    this.refresh=()=>{
      if(this.timer!==null)window.clearTimeout(this.timer);this.timer=null;
      const now=new Date(),selected=this.settings.mode==='manual'?{group:phaseOf(this.settings.photo),photo:this.settings.photo}:selection(now);
      const body=document.body,opacity=String(this.settings.opacity/100);
      if(body.dataset.koWallPhoto!==selected.photo)body.dataset.koWallPhoto=selected.photo;
      if(body.dataset.koWallPhase!==selected.group)body.dataset.koWallPhase=selected.group;
      if(body.style.getPropertyValue('--ko-opacity-setting')!==opacity)body.style.setProperty('--ko-opacity-setting',opacity);
      if(this.settings.focus){if(body.dataset.koFocusOn!=='true')body.dataset.koFocusOn='true';}
      else if(body.dataset.koFocusOn!==undefined)delete body.dataset.koFocusOn;
      this.current=selected;
      const activeUrl=this.wallpaperUrls.get(selected.photo);
      if(activeUrl)body.style.setProperty('--ks-wall','url('+JSON.stringify(activeUrl)+')');
      else body.style.removeProperty('--ks-wall');
      if(this.status)this.status.setText((selected.group==='dia'?'☀️':selected.group==='tarde'?'🌇':'🌙')+' '+LABELS[selected.group]+' · '+(this.settings.mode==='auto'?'Auto':'Manual'));
      if(this.settings.mode==='auto')this.timer=window.setTimeout(this.refresh,untilNextHalfHour(now));
    };
    this.registerDomEvent(window,'focus',this.refresh);
    this.registerDomEvent(document,'visibilitychange',()=>{if(!document.hidden)this.refresh();});
    this.addRibbonIcon('image','Komorebi: controles de apariencia',()=>this.openControls());
    this.addSettingTab(new KomorebiSettings(this.app,this));
    if(!require("obsidian").Platform?.isMobile){
    this.status=this.addStatusBarItem();
    this.status.addClass('ko-wall-status');this.status.setAttribute('role','button');this.status.tabIndex=0;
    this.status.setAttribute('title','Abrir controles de apariencia Komorebi');
    this.registerDomEvent(this.status,'click',()=>this.openControls());
    this.registerDomEvent(this.status,'keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.openControls();}});
    }
    this.addCommand({id:'refresh-wallpaper',name:'Actualizar fondo según hora',callback:()=>{this.update({mode:'auto'});new Notice('Fondo Komorebi: '+LABELS[this.current.group]);}});
    this.addCommand({id:'appearance-controls',name:'Abrir controles de apariencia',callback:()=>this.openControls()});
    this.addCommand({id:'toggle-focus',name:'Alternar modo enfoque',callback:()=>{this.update({focus:!this.settings.focus});new Notice('Modo enfoque '+(this.settings.focus?'activado':'desactivado'));}});
    this.addCommand({id:'next-wallpaper',name:'Elegir siguiente fondo (modo manual)',callback:()=>this.nextPhoto()});
    this.addCommand({id:'resume-wallpaper',name:'Reanudar rotación automática',callback:()=>this.update({mode:'auto'})});
    this.register(()=>{
      if(this.timer!==null)window.clearTimeout(this.timer);
      if(this.saveTimer!==null){window.clearTimeout(this.saveTimer);this.saveTimer=null;this.persist();}
      this.wallpapersActive=false;for(const photo of this.wallpaperUrls.keys())document.body.style.removeProperty('--ko-photo-'+photo);this.wallpaperUrls.clear();
      delete document.body.dataset.koWallPhoto;delete document.body.dataset.koWallPhase;delete document.body.dataset.koFocusOn;
      document.body.style.removeProperty('--ko-opacity-setting');document.body.style.removeProperty('--ks-wall');
    });
    this.refresh();
  }
  persist(){
    const snapshot={...this.settings};
    this.saveChain=this.saveChain.catch(()=>{}).then(()=>this.saveData(snapshot)).catch(e=>console.error('Komorebi: no se pudo guardar la preferencia',e));
  }
  update(patch){
    this.settings=clean({...this.settings,...patch});this.refresh();
    if(this.saveTimer!==null)window.clearTimeout(this.saveTimer);
    this.saveTimer=window.setTimeout(()=>{this.saveTimer=null;this.persist();},250);
  }
  setAuto(on){if(on)this.update({mode:'auto'});else this.update({mode:'manual',photo:this.current?.photo||'forest'});}
  nextPhoto(){const i=ALL.indexOf(this.current?.photo||'forest');this.update({mode:'manual',photo:ALL[(i+1)%ALL.length]});}
  openControls(){new ControlsModal(this.app,this).open();}
  fileName(photo){return photo==='forest'?'komorebi-misty-forest.webp':'komorebi-'+photo+'.webp';}
  bindWallpaperResources(){
    for(const photo of ALL){
      const file=this.app.vault.getAbstractFileByPath('08-Recursos/Fondos/'+this.fileName(photo));
      if(file?.extension!=='webp')continue;
      const url=this.app.vault.getResourcePath(file);
      if(!url||this.wallpaperUrls.get(photo)===url)continue;
      document.body.style.setProperty('--ko-photo-'+photo,'url('+JSON.stringify(url)+')');
      this.wallpaperUrls.set(photo,url);
    }
  }
  renderControls(container,redraw){
    const preview=container.createDiv({cls:'ko-control-preview'});
    const photo=this.current?.photo||this.settings.photo;
    const file=this.app.vault.getAbstractFileByPath('08-Recursos/Fondos/'+this.fileName(photo));
    if(file?.extension==='webp'){const img=preview.createEl('img',{attr:{alt:NAMES[photo],src:this.app.vault.getResourcePath(file)}});img.loading='lazy';}
    preview.createEl('strong',{text:NAMES[photo]||'Bosque nocturno'});
    preview.createEl('small',{text:LABELS[phaseOf(photo)]+' · '+(this.settings.mode==='auto'?'Rotación cada 30 min':'Fondo fijo')});
    new Setting(container).setName('Rotación según la hora').setDesc('Día 07–14 h · Tarde 14–17 h · Noche 17–07 h').addToggle(t=>t.setValue(this.settings.mode==='auto').onChange(v=>{this.setAuto(v);redraw();}));
    new Setting(container).setName('Elegir un paisaje').setDesc('Elegir una imagen pausa la rotación hasta que la reanudes.').addDropdown(d=>{for(const group of Object.keys(COLLECTIONS))for(const name of COLLECTIONS[group])d.addOption(name,LABELS[group]+' · '+NAMES[name]);d.setValue(photo).onChange(v=>{this.update({mode:'manual',photo:v});redraw();});});
    new Setting(container).setName('Cambiar ahora').setDesc('Pasa al siguiente paisaje o vuelve a la selección de la hora.').addButton(b=>b.setButtonText('Siguiente').onClick(()=>{this.nextPhoto();redraw();})).addButton(b=>b.setButtonText('Auto').onClick(()=>{this.setAuto(true);redraw();}));
    new Setting(container).setName('Opacidad de las tarjetas').setDesc('60 % más transparente; 95 % más sólido.').addSlider(s=>s.setLimits(60,95,5).setValue(this.settings.opacity).setDynamicTooltip().onChange(v=>this.update({opacity:v})));
    new Setting(container).setName('Modo enfoque').setDesc('Oscurece el paisaje y ajusta la lectura, sin ocultar ni modificar notas.').addToggle(t=>t.setValue(this.settings.focus).onChange(v=>this.update({focus:v})));
    new Setting(container).setName('Restaurar preferencias').addButton(b=>b.setButtonText('Restaurar').onClick(()=>{this.update(DEFAULTS);redraw();}));
  }
};
