/* Propera jornada del TT Circuit: es llegeix en directe de l'app del Circuit (Firestore, lectura pública).
   Mateix criteri que l'app: estat "inscripcio", no de prova, data d'avui o posterior; la més propera.
   Si no n'hi ha cap d'oberta, no es mostra cap data (no s'inventa res). */
(function(){
  var PROJECT='tt-joves-castelldefels-league';
  var BASE='https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/jornadas?pageSize=300';
  var TXT={
    ca:{next:'Propera jornada',at:'a les',h:' h',reg:'Inscriu-te a circuittt.netlify.app',none:'La data de la propera jornada es publica a circuittt.netlify.app',loc:'ca'},
    es:{next:'Próxima jornada',at:'a las',h:' h',reg:'Inscríbete en circuittt.netlify.app',none:'La fecha de la próxima jornada se publica en circuittt.netlify.app',loc:'es'},
    en:{next:'Next round',at:'at',h:'',reg:'Sign up at circuittt.netlify.app',none:'The next round date is published at circuittt.netlify.app',loc:'en-GB'},
    de:{next:'Nächster Spieltag',at:'um',h:' Uhr',reg:'Anmeldung auf circuittt.netlify.app',none:'Das Datum des nächsten Spieltags steht auf circuittt.netlify.app',loc:'de'},
    fr:{next:'Prochaine journée',at:'à',h:' h',reg:"Inscris-toi sur circuittt.netlify.app",none:'La date de la prochaine journée est publiée sur circuittt.netlify.app',loc:'fr'},
    zh:{next:'下一轮比赛',at:'',h:'',reg:'请在 circuittt.netlify.app 报名',none:'下一轮比赛日期发布在 circuittt.netlify.app',loc:'zh-CN'}
  };
  var next=null, loaded=false;
  function str(f){ return f && f.stringValue!=null ? f.stringValue : ''; }
  function parse(docs){
    var today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Madrid'}).format(new Date());
    return (docs||[]).map(function(d){ var f=d.fields||{}; var sch=(f.schedule&&f.schedule.mapValue&&f.schedule.mapValue.fields)||{};
      return {status:str(f.status), test:!!(f.isTest&&f.isTest.booleanValue), date:str(f.date), start:str(sch.start)}; })
      .filter(function(j){ return j.status==='inscripcio' && !j.test && /^\d{4}-\d{2}-\d{2}$/.test(j.date) && j.date>=today; })
      .sort(function(a,b){ return a.date.localeCompare(b.date); })[0]||null;
  }
  function lang(){ var l=(document.documentElement.lang||'ca').slice(0,2); return TXT[l]?l:'ca'; }
  function render(){
    if(!loaded) return;
    var t=TXT[lang()];
    var nodes=document.querySelectorAll('[data-circuit-next]');
    for(var i=0;i<nodes.length;i++){
      var el=nodes[i], msg;
      if(next){
        var d=new Date(next.date+'T12:00:00');
        var ds=d.toLocaleDateString(t.loc,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
        msg=t.next+': '+ds+(next.start?' '+t.at+' '+next.start+t.h:'')+'. '+t.reg+'.';
      } else { msg=t.none+'.'; }
      el.textContent=msg; el.hidden=false;
      el.setAttribute('data-circuit-date', next?next.date:'');
    }
  }
  function load(url,acc){
    return fetch(url).then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); }).then(function(j){
      acc=acc.concat(j.documents||[]);
      return j.nextPageToken && acc.length<1000 ? load(BASE+'&pageToken='+encodeURIComponent(j.nextPageToken),acc) : acc;
    });
  }
  load(BASE,[]).then(function(docs){ next=parse(docs); loaded=true; render(); })
    .catch(function(){ /* sense connexió amb l'app: es manté el text estàtic, sense data */ });
  new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
