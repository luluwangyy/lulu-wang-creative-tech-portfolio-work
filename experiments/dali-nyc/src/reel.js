async function initializeReel() {
  'use strict';
  const failure=error=>{
    console.error(error);
    document.getElementById('reel-status').textContent='The scene could not load.';
    const cover=document.getElementById('load'),retry=document.getElementById('media-retry');
    cover.hidden=false;cover.dataset.failed='true';cover.removeAttribute('aria-hidden');
    retry.hidden=false;retry.onclick=()=>location.reload();
  };
  try{
    const reel=document.querySelector('#reel'),stage=document.querySelector('#drop-zone'),canvas=document.querySelector('#c');
    const token=document.querySelector('#elephant-token'),tokenImage=token.querySelector('img');
    const paintingFrame=document.querySelector('#painting-frame'),cleared=document.querySelector('#painting-cleared');
    const artworkHandle=document.querySelector('#artwork-resize');
    const modelPanel=document.querySelector('#model-panel'),modelCanvas=document.querySelector('#model-canvas');
    const tray=modelPanel.parentElement;
    const ghost=document.querySelector('#reel-ghost');
    const load=document.querySelector('#load'),status=document.querySelector('#reel-status');
    const sound=createPublicSound();
    const soundButton=document.querySelector('#reel-sound');
    let muted=true;
    sound.setMuted(muted);
    function toggleSound(){
      muted=!muted;
      if(!muted)sound.prime();
      sound.setMuted(muted);
      if(soundButton){
        soundButton.setAttribute('aria-pressed',String(!muted));
        soundButton.title=muted?'Unmute sound':'Mute sound';
      }
    }
    soundButton?.addEventListener('click',toggleSound);
    addEventListener('keydown',event=>{
      if(event.code==='KeyM'&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey)toggleSound();
    });
    const [art,video]=await Promise.all([prepareRecordingArtwork(),loadRiverFootage()]);
    reel.style.setProperty('--art-aspect',String(art.width/art.height));
    tokenImage.src=art.panel;ghost.src=art.silhouette;cleared.src=art.emptyPanel;
    await Promise.all([tokenImage.decode(),ghost.decode(),cleared.decode()]);

    const PLATE_END=RIVER_SHOT.duration,END=PLATE_END+10,FPS=RIVER_SHOT.fps;
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(41,16/9,.65,8500);
    const shotFrame=createRiverFPVView(THREE,camera,makePinhole(camera,RIVER_SHOT.camera),RIVER_SHOT.framing);
    const plate=createFootage(renderer,video);
    function freezeFirstFrame(){
      const target=new THREE.WebGLRenderTarget(video.videoWidth,video.videoHeight,{
        depthBuffer:false,stencilBuffer:false,magFilter:THREE.LinearFilter,minFilter:THREE.LinearFilter
      });
      const source=new THREE.Scene(),lens=new THREE.Camera();
      const shader=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,
        uniforms:{image:{value:plate.texture}},
        vertexShader:'varying vec2 vFrame;void main(){vFrame=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:'varying vec2 vFrame;uniform sampler2D image;void main(){gl_FragColor=texture2D(image,vFrame);}'
      });
      const geometry=new THREE.PlaneGeometry(2,2),quad=new THREE.Mesh(geometry,shader);
      quad.frustumCulled=false;source.add(quad);
      plate.texture.needsUpdate=true;
      renderer.setRenderTarget(target);renderer.render(source,lens);renderer.setRenderTarget(null);
      geometry.dispose();shader.dispose();
      return target;
    }
    const firstFrame=freezeFirstFrame();
    const foreground=createPhotoHoldout(renderer,plate,RIVER_SHOT.photoHoldout);
    const hydro=RIVER_SHOT.water,waterY=RIVER_SHOT.waterY??0,riverBed=RIVER_SHOT.riverBed;
    const sunDirection=new THREE.Vector3(...RIVER_SHOT.sunDirection).normalize();
    const fogColor=new THREE.Color(RIVER_SHOT.hazeColor??'#b5a4a4');
    const smooth=THREE.MathUtils.smoothstep,clamp=THREE.MathUtils.clamp,lerp=THREE.MathUtils.lerp;

    const herd=RIVER_SHOT.animals.map(animal=>{
      const [[x0,z0],[x1,z1]]=animal.path;
      const dx=x1-x0,dz=z1-z0,heading=Math.atan2(dz,dx),height=animal.height;
      const elephant=DaliElephant.create(THREE,scene,{
        name:animal.name,height,speed:Math.hypot(dx,dz)/PLATE_END,gaitPeriod:animal.gaitPeriod,phase:animal.phase,
        cell:animal.cell,acting:animal.acting,trumpet:animal.trumpet,trumpetOffset:animal.trumpetDelay,shadows:false,
        sunDir:sunDirection,waterLevel:waterY,ambientColor:'#b4c6de',ambientIntensity:.96,sunColor:'#ff865a',
        sunIntensity:animal.sunIntensity??2.32,fogColor,fogDensity:.00038
      });
      return {elephant,height,reveal:{value:1},poseAt(t){
        const p=clamp(t,0,END)/PLATE_END;
        return {x:x0+dx*p,z:z0+dz*p,groundY:riverBed,heading};
      }};
    });
    const elephants=herd.map(({elephant})=>elephant),lead=herd[0];
    const holdouts=buildDepthProxies(scene,RIVER_SHOT.holdouts);
    const bridge=new THREE.Mesh(createWilliamsburgBridgeProxy({THREE}),
      new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:true,side:THREE.DoubleSide}));
    holdouts.add(bridge);
    const start=lead.poseAt(0);
    const light=CinematicShadow.create(THREE,renderer,elephants,{
      sunDir:sunDirection,size:1280,span:1450,range:2300,
      focus:new THREE.Vector3(start.x-.49*lead.height,42,start.z+138),occluders:[holdouts]
    });
    light.applyRigLighting(.68);
    function addReveal(entry){
      clipSubmergedRig(entry.elephant,waterY-.07);
      const visited=new Set();
      entry.elephant.group.traverse(object=>{
        const material=object.material;
        if(!material?.isShaderMaterial||visited.has(material))return;
        visited.add(material);
        material.uniforms.uReelReveal=entry.reveal;
        material.uniforms.uReelRevealRange={value:new THREE.Vector2(waterY-.075,entry.height)};
        material.fragmentShader='uniform float uReelReveal; uniform vec2 uReelRevealRange;\n'+material.fragmentShader.replace(/void main\(\)\s*\{/,match=>`${match}
          if(uReelReveal<.999){
            float height=(vW.y-uReelRevealRange.x)/uReelRevealRange.y;
            float front=uReelReveal*1.16-.055;
            float cover=1.-smoothstep(front-.024,front+.022,height);
            float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
            if(cover<.001 || grain>cover)discard;
          }
        `);
      });
    }
    herd.forEach(addReveal);
    const idleWater=createReelIdleWater(THREE,scene,plate,hydro);
    const tailWater=createRecordingTailWater(THREE,scene,plate,hydro);
    const shadow=riverMesh(hydro,light.makePlateReceiver({strength:.37,color:'#243c55'}),waterY+.010);
    shadow.renderOrder=8;scene.add(shadow);
    const reflection=makeRiverReflection(renderer,camera,scene,elephants,hydro,waterY);
    const refraction=makeWakeRefraction(scene,plate,hydro,waterY,elephants.length);
    const modeled=new THREE.Group();
    createRiverModelCity(THREE,modeled,RIVER_MODEL_CITY,{value:0});
    createRiverModelBridges(THREE,modeled,RIVER_MODEL_CITY);
    const modelCamera=new THREE.PerspectiveCamera();
    const modelLook=createRecordingModelLook(THREE,herd,{waterY});
    const modelView=createRecordingModelPanel(THREE,modelCanvas,modelLook.modelScene,modeled,modelCamera,waterY);
    scene.add(modelLook.overlay);
    const orbit=createRecordingOrbit(THREE,modelCamera,RIVER_MODEL_CITY);

    function inside(ring,x,z){
      let inside=false;
      for(let j=ring.length-1,i=0;i<ring.length;j=i++){
        const [a,b]=ring[i],[c,d]=ring[j];
        if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
      }
      return inside;
    }
    const waterContains=(x,z)=>hydro.some(([outside,...holes])=>inside(outside,x,z)&&holes.every(h=>!inside(h,x,z)));
    for(const [index,entry] of herd.entries()){
      entry.wake=RiverWake.create(THREE,scene,{
        elephant:entry.elephant,poseAt:entry.poseAt,sunDir:sunDirection,waterY,
        opacity:1-index*.075,disturbanceScale:1.24-index*.07,
        velocity:new THREE.Vector3(-.17,0,.08),foamOrder:18,sprayOrder:21,waterContains
      });
    }
    let phase='loading',drawn=0,w=0,h=0,waterTime=0,lastIdle=-1,epoch=0;
    let drag=null,arrival=null,suppressClickUntil=0,beginning=false,stagePress=null;
    let orbitDrag=null,modelOrbit=false,modelDirty=false;
    let artworkDrag=null,soundRunning=false,tailStartedAt=null;
    function syncSound(playing){
      if(playing===soundRunning)return;
      soundRunning=playing;
      if(playing)sound.start();else sound.stop();
    }
    let modelReady=false,modelShown=false,modelFrame=null,revealFrame=null;
    let openAnchor={x:.39,y:.57,artX:.39,artY:.39,height:.32};
    const point=new THREE.Vector3(),boot=performance.now();
    const revealTimes=[.34,.69,1.04,1.38],revealEnd=2.52;

    function project(x,y,z){
      point.set(x,y,z).project(camera);return {x:(1+point.x)*.5,y:(1-point.y)*.5};
    }
    function refreshAnchor(pose){
      const origin=project(pose.x,waterY,pose.z),top=project(pose.x,pose.groundY+lead.height,pose.z);
      const torso=project(pose.x+Math.cos(pose.heading)*15,pose.groundY+lead.height*.67,pose.z+Math.sin(pose.heading)*15);
      openAnchor={x:clamp(origin.x,.02,.98),y:clamp(origin.y,.02,.98),artX:clamp(torso.x,.02,.98),
        artY:clamp((origin.y+top.y)*.5,.02,.98),height:clamp((origin.y-top.y)*1.046,.12,.72)};
    }
    const marksAt=t=>herd.map(({height,poseAt},index)=>({height,pose:poseAt(t),index}));
    function showModel(show){
      if(show===modelShown)return;
      modelShown=show;reel.dataset.model=String(show);
      paintingFrame.inert=show;modelPanel.setAttribute('aria-hidden',String(!show));
      modelPanel.tabIndex=show?0:-1;
    }
    function drawModel(t,marks,visible){
      if(modelOrbit)orbit.apply(marks);
      else{
        modelCamera.copy(camera,false);
        orbit.applyZoom(marks);
      }
      modelView.draw();modelDirty=false;
      modelFrame={clock:t,camera:modelCamera.position.toArray(),projection:modelCamera.projectionMatrix.toArray(),visibleElephants:visible};
    }
    function render(t,ripple,entryTime=null){
      const plateTime=Math.min(t,PLATE_END);
      const marks=marksAt(t),lens=shotFrame.frame(plateTime,marks,plate.crop).lens;
      if(t===0&&entryTime===null)refreshAnchor(marks[0].pose);
      const active=phase==='playing'||phase==='ended';
      const amounts=revealTimes.map(start=>active?1:entryTime===null?0:smooth(entryTime,start-.12,start+.23));
      const wires=entryTime===null?[]:revealTimes.map(start=>({
        opacity:smooth(entryTime,start-.17,start-.04)*(1-smooth(entryTime,start+.66,start+1.05)),
        progress:smooth(entryTime,start-.15,start+.24),
        dissolve:smooth(entryTime,start+.38,start+.94)
      }));
      const contacts=[];
      let visible=0,lit=0;
      for(const [index,entry] of herd.entries()){
        const start=revealTimes[index];
        const amount=active?1:entryTime===null?0:smooth(entryTime,start+.34,start+.92);
        entry.reveal.value=amount;
        entry.elephant.group.visible=amounts[index]>.008;
        entry.wake.group.visible=active;
        if(!entry.elephant.group.visible&&(wires[index]?.opacity??0)<=.008){contacts.push(null,null,null,null);continue;}
        visible+=Number(entry.elephant.group.visible);
        if(amount>.08)lit++;
        const pose=marks[index].pose;pose.pixelAngle=lens/h;
        if(active)contacts.push(...entry.wake.update(t,pose).contacts);
        else{
          pose.groundY-=(1-amounts[index])*6;
          entry.elephant.update(t,pose);
          contacts.push(null,null,null,null);
        }
      }
      modelLook.update({amounts,wires,reveal:entryTime!==null});
      revealFrame=entryTime===null?null:{time:entryTime,wireMix:Math.max(...wires.map(({opacity,progress,dissolve})=>opacity*progress*(1-dissolve))),solid:herd.map(({reveal})=>reveal.value)};
      if(soundRunning)sound.tick(t,contacts);
      refraction.update(t,contacts,active);
      idleWater.update(ripple,active?0:1);
      tailWater.update(Math.max(0,t-PLATE_END),active?smooth(t,PLATE_END,PLATE_END+.72):0);
      shadow.visible=lit>0;reflection.mesh.visible=lit>0;
      renderer.autoClear=true;
      if(lit){
        light.capture();
        reflection.capture(active?t:ripple,marks[0].pose.x,marks[0].pose.z);
      }
      plate.draw();renderer.autoClear=false;renderer.clearDepth();renderer.render(scene,camera);
      foreground.draw(plateTime*RIVER_SHOT.sourceRate);
      renderer.autoClear=true;drawn=t;
      if(modelReady&&(active||amounts[0]>.42)){
        drawModel(t,marks,visible);
        showModel(true);
      }else{
        modelFrame=null;
        showModel(false);
      }
    }
    function size(){
      const rect=stage.getBoundingClientRect(),ratio=Math.min(devicePixelRatio||1,2);
      const units=Math.max(14,Math.round(Math.min(1080,rect.height*ratio)/9));
      if(w===units*16&&h===units*9)return false;
      w=units*16;h=units*9;
      renderer.setSize(w,h,false);reflection.resize(w,h);refraction.resize(w,h);idleWater.resize(w,h);tailWater.resize(w,h);modelView.resize(w,h);
      return true;
    }
    function setPhase(next,message){
      phase=next;reel.dataset.phase=next;
      token.setAttribute('aria-pressed',String(next==='picked'||next==='dragging'));
      token.disabled=!['idle','picked','dragging'].includes(next);
      paintingFrame.dataset.extracted=String(['dragging','reveal','playing','ended'].includes(next));
      if(message)status.textContent=message;
    }
    function artworkLimits(){
      const availableHeight=Math.max(1,innerHeight-tray.getBoundingClientRect().top-12);
      const maximum=Math.max(1,Math.floor(Math.min(430,innerHeight*.58,availableHeight,(innerWidth-24)*art.height/art.width)));
      return {minimum:Math.min(94,maximum),maximum};
    }
    function artworkSize(){return paintingFrame.getBoundingClientRect().height;}
    function updateArtworkSlider(){
      const {minimum,maximum}=artworkLimits();
      artworkHandle.setAttribute('aria-valuemin',String(minimum));artworkHandle.setAttribute('aria-valuemax',String(maximum));
      artworkHandle.setAttribute('aria-valuenow',String(Math.round(artworkSize())));
    }
    function setArtworkSize(value){
      const {minimum,maximum}=artworkLimits();
      reel.style.setProperty('--art-height',`${Math.round(clamp(value,minimum,maximum))}px`);
      updateArtworkSlider();
    }
    function fitScene(){
      if(!size())return;
      if(phase==='playing'||phase==='ended')render(drawn,waterTime);
      else if(phase!=='reveal')render(0,waterTime);
    }
    function showGhost(x,y,scale,alpha=1){
      const box=stage.getBoundingClientRect();
      ghost.hidden=false;ghost.style.left=`${box.left+x*box.width}px`;ghost.style.top=`${box.top+y*box.height}px`;
      ghost.style.height=`${scale*box.height}px`;ghost.style.opacity=alpha;
    }
    function localPoint(clientX,clientY){
      const rect=stage.getBoundingClientRect();
      return {x:(clientX-rect.left)/rect.width,y:(clientY-rect.top)/rect.height};
    }
    function canDrop({x,y}){return x>=0&&x<=1&&y>=0&&y<=1;}
    async function beginWalk(serial){
      video.pause();
      await seekRiverFootage(video,RIVER_FOOTAGE_START);
      if(serial!==epoch||phase!=='reveal')return;
      decodedTime=0;tailStartedAt=null;
      plate.texture.needsUpdate=true;plate.input.value=plate.texture;
      setPhase('playing','Four elephants are crossing the East River.');
      ghost.hidden=true;render(0,waterTime);
      await video.play();
      if(serial===epoch&&phase==='playing'&&!video.paused)syncSound(true);
    }
    function place(origin,sourceHeight){
      if(!['idle','picked','dragging'].includes(phase))return;
      const serial=++epoch;
      arrival={origin,scale:sourceHeight,last:performance.now(),elapsed:0,serial};
      beginning=false;drag=null;
      setPhase('reveal','The elephant has entered the river.');
      if(!muted)sound.prime();
      // Prime the muted decoder from the placement gesture and hold the opening frame.
      void video.play().then(()=>{
        if(serial===epoch&&phase==='reveal'&&!beginning)video.pause();
      }).catch(error=>{
        if(serial===epoch&&error.name!=='AbortError')console.warn(error);
      });
    }
    function reset(){
      if(phase==='loading')return;
      if(orbitDrag&&modelPanel.hasPointerCapture(orbitDrag.id))modelPanel.releasePointerCapture(orbitDrag.id);
      epoch++;arrival=null;drag=null;orbitDrag=null;beginning=false;stagePress=null;
      modelOrbit=false;modelDirty=false;tailStartedAt=null;orbit.resetZoom();
      video.pause();syncSound(false);
      const serial=epoch;
      void seekRiverFootage(video,RIVER_FOOTAGE_START).catch(error=>{
        if(serial===epoch&&error.name!=='AbortError')failure(error);
      });
      plate.input.value=firstFrame.texture;ghost.hidden=true;
      setPhase('idle','The East River is empty. Drag the elephant out of the painting.');render(0,waterTime);
    }
    function cancelDrag(){
      if(!drag&&!['dragging','picked'].includes(phase))return;
      drag=null;ghost.hidden=true;
      if(phase==='dragging'||phase==='picked')setPhase('idle','The elephant is available in the painting.');
    }

    artworkHandle.addEventListener('pointerdown',event=>{
      if(event.button!==0||drag||artworkDrag||phase==='loading')return;
      artworkDrag={id:event.pointerId,x:event.clientX,y:event.clientY,height:artworkSize()};
      paintingFrame.dataset.resizing='true';artworkHandle.setPointerCapture(event.pointerId);
    });
    artworkHandle.addEventListener('pointermove',event=>{
      if(artworkDrag?.id!==event.pointerId)return;
      const change=(event.clientY-artworkDrag.y)*.90+(event.clientX-artworkDrag.x)*.38;
      setArtworkSize(artworkDrag.height+change);
    });
    function finishArtworkResize(event){
      if(artworkDrag?.id!==event.pointerId)return;
      artworkDrag=null;paintingFrame.dataset.resizing='false';fitScene();
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])artworkHandle.addEventListener(event,finishArtworkResize);
    artworkHandle.addEventListener('keydown',event=>{
      let next=artworkSize();
      if(['ArrowRight','ArrowUp'].includes(event.code))next+=14;
      else if(['ArrowLeft','ArrowDown'].includes(event.code))next-=14;
      else if(event.code==='Home')next=artworkLimits().minimum;
      else if(event.code==='End')next=artworkLimits().maximum;
      else return;
      event.preventDefault();setArtworkSize(next);fitScene();
    });

    token.addEventListener('pointerdown',event=>{
      if(event.button!==0||artworkDrag||!['idle','picked'].includes(phase))return;
      const bounds=tokenImage.getBoundingClientRect();
      const x=bounds.left+bounds.width*((art.figureX??0)+art.figureWidth*.5)/art.width;
      const y=bounds.top+bounds.height*((art.figureY??0)+art.figureHeight*.5)/art.height;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,dx:x-event.clientX,dy:y-event.clientY,
        scale:(bounds.height*art.figureHeight/art.height)/stage.getBoundingClientRect().height};
      token.setPointerCapture(event.pointerId);
    });
    token.addEventListener('pointermove',event=>{
      if(!drag||drag.id!==event.pointerId)return;
      if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6)return;
      if(!drag.moved){drag.moved=true;setPhase('dragging','The painted elephant is following the pointer.');}
      const p=localPoint(event.clientX+drag.dx,event.clientY+drag.dy);
      showGhost(p.x,p.y,drag.scale);
    });
    token.addEventListener('pointerup',event=>{
      if(!drag||drag.id!==event.pointerId)return;
      const {moved,scale,dx,dy}=drag;
      if(!moved){drag=null;return;}
      suppressClickUntil=performance.now()+300;
      const p=localPoint(event.clientX,event.clientY);
      if(canDrop(p))place(localPoint(event.clientX+dx,event.clientY+dy),scale);else cancelDrag();
    });
    token.addEventListener('pointercancel',()=>{if(drag?.moved)suppressClickUntil=performance.now()+300;cancelDrag();});
    token.addEventListener('lostpointercapture',()=>{if(drag)cancelDrag();});
    token.addEventListener('click',event=>{
      if(performance.now()<suppressClickUntil||!['idle','picked'].includes(phase))return;
      if(event.detail===0){place({x:openAnchor.artX,y:openAnchor.artY},.22);return;}
      if(phase==='picked'){cancelDrag();return;}
      setPhase('picked','Tap the scene to place the elephant.');
    });
    function moveModel(dx,dy){
      if(!modelOrbit){
        modelCamera.copy(camera,false);
        orbit.begin(marksAt(drawn));modelOrbit=true;
        status.textContent='Rotating the black-and-white model view.';
      }
      const bounds=modelPanel.getBoundingClientRect();
      orbit.move(dx,dy,bounds.width,bounds.height);modelDirty=true;
    }
    modelPanel.addEventListener('pointerdown',event=>{
      if(event.button!==0||!modelShown||orbitDrag)return;
      orbitDrag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
      modelPanel.setPointerCapture(event.pointerId);
    });
    modelPanel.addEventListener('pointermove',event=>{
      if(!orbitDrag||orbitDrag.id!==event.pointerId)return;
      const dx=event.clientX-orbitDrag.x,dy=event.clientY-orbitDrag.y;
      if(!orbitDrag.moved&&Math.hypot(dx,dy)<6)return;
      orbitDrag.moved=true;orbitDrag.x=event.clientX;orbitDrag.y=event.clientY;
      moveModel(dx,dy);
    });
    function endOrbit(event){
      if(orbitDrag?.id===event.pointerId)orbitDrag=null;
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])modelPanel.addEventListener(event,endOrbit);
    function zoomModel(steps){
      if(orbit.zoom(steps))modelDirty=true;
    }
    modelPanel.addEventListener('wheel',event=>{
      if(!modelShown||event.ctrlKey||event.metaKey)return;
      const mode=event.deltaMode;
      if(!event.deltaY||Math.abs(event.deltaY)<Math.abs(event.deltaX))return;
      const pixelsPerUnit=mode===1?16:mode===2?modelPanel.clientHeight:1;
      event.preventDefault();
      zoomModel(clamp(event.deltaY*pixelsPerUnit/100,-4,4));
    },{passive:false});
    modelPanel.addEventListener('keydown',event=>{
      if(!modelShown||event.altKey||event.ctrlKey||event.metaKey)return;
      if(['+','=','-','_'].includes(event.key)){
        event.preventDefault();
        zoomModel(event.key==='+'||event.key==='='?-1:1);
        return;
      }
      const direction={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.code];
      if(!direction)return;
      event.preventDefault();
      moveModel(direction[0]*modelPanel.clientWidth*.045,direction[1]*modelPanel.clientHeight*.055);
    });
    stage.addEventListener('pointerdown',event=>{
      if(event.button===0)stagePress={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,phase};
    });
    stage.addEventListener('pointermove',event=>{
      if(stagePress?.id===event.pointerId&&Math.hypot(event.clientX-stagePress.x,event.clientY-stagePress.y)>6)stagePress.moved=true;
    });
    stage.addEventListener('pointercancel',()=>{stagePress=null;});
    stage.addEventListener('click',event=>{
      const press=stagePress;stagePress=null;
      if(phase==='ended'){
        if(!press||(press.phase==='ended'&&!press.moved))reset();
        return;
      }
      if(phase!=='picked')return;
      const p=localPoint(event.clientX,event.clientY);
      if(canDrop(p))place(p,.235);
    });
    addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey)return;
      if(event.code==='Escape'&&['picked','dragging'].includes(phase)){event.preventDefault();cancelDrag();}
      if(event.code==='KeyR'&&['reveal','playing','ended'].includes(phase)){event.preventDefault();reset();}
    });
    function fitArtwork(){
      const height=artworkSize(),{minimum,maximum}=artworkLimits();
      if(height<minimum||height>maximum)setArtworkSize(height);
      else updateArtworkSlider();
    }
    addEventListener('resize',()=>{
      fitArtwork();fitScene();
    });
    const stageObserver=new ResizeObserver(fitScene);stageObserver.observe(stage);
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();video.pause();syncSound(false);
      failure(new Error('WebGL context lost'));
    });
    function finishWalk(){
      if(phase!=='playing')return;
      video.pause();syncSound(false);
      setPhase('ended','The crossing has ended. Press R to restart.');
      render(END,waterTime);
    }
    function beginTail(now){
      if(phase!=='playing'||tailStartedAt!==null)return;
      // The original shot ends here. Continue the herd against its last photographed frame.
      tailStartedAt=now;
      video.pause();syncSound(true);
      render(PLATE_END,waterTime);
    }
    video.addEventListener('ended',()=>beginTail(performance.now()));
    video.addEventListener('waiting',()=>{if(tailStartedAt===null)syncSound(false);});
    video.addEventListener('playing',()=>{if(phase==='playing')syncSound(true);});
    video.addEventListener('error',()=>{
      if(tailStartedAt!==null)return;
      syncSound(false);
      failure(new Error('The East River footage stopped loading.'));
    });

    let decodedTime=0;
    const hasFrameCallback=typeof video.requestVideoFrameCallback==='function';
    if(hasFrameCallback){
      const noteFrame=(_,frame)=>{
        decodedTime=clamp(frame.mediaTime-RIVER_FOOTAGE_START,0,PLATE_END);
        video.requestVideoFrameCallback(noteFrame);
      };
      video.requestVideoFrameCallback(noteFrame);
    }
    function tick(now){
      waterTime=(now-boot)/1000;
      if(phase==='playing'&&tailStartedAt!==null){
        const elapsed=Math.max(0,(now-tailStartedAt)/1000);
        const t=PLATE_END+Math.floor(elapsed*FPS)/FPS;
        if(t>=END)finishWalk();
        else if(t!==drawn)render(t,waterTime);
      }else if(phase==='playing'&&!video.seeking){
        const elapsed=clamp(video.currentTime-RIVER_FOOTAGE_START,0,PLATE_END);
        if(elapsed>=PLATE_END)beginTail(now);
        else{
          const t=hasFrameCallback&&Math.abs(decodedTime-elapsed)<.16?decodedTime:Math.floor(elapsed*FPS)/FPS;
          if(t!==drawn)render(t,waterTime);
        }
      }else if(phase==='reveal'&&arrival){
        // Slow frames may stretch the appearance, but never skip an elephant's entrance.
        arrival.elapsed+=Math.max(0,Math.min(.055,(now-arrival.last)/1000));
        arrival.last=now;
        const t=arrival.elapsed;
        const m=smooth(t,0,.48),fade=1-smooth(t,.31,.69);
        if(fade>.015)showGhost(lerp(arrival.origin.x,openAnchor.artX,m),lerp(arrival.origin.y,openAnchor.artY,m)-.018*Math.sin(m*Math.PI),
          lerp(arrival.scale,openAnchor.height,m),fade);
        else ghost.hidden=true;
        render(0,waterTime,t);
        if(t>=revealEnd&&!beginning){
          beginning=true;
          const {serial}=arrival;
          void beginWalk(serial).catch(error=>{
            if(serial===epoch&&error.name!=='AbortError')failure(error);
          });
        }
      }else if(['idle','picked','dragging'].includes(phase)&&now-lastIdle>32){
        lastIdle=now;render(0,waterTime);
      }
      if(modelDirty&&modelFrame)drawModel(drawn,marksAt(drawn),modelFrame.visibleElephants);
      requestAnimationFrame(tick);
    }

    size();plate.input.value=firstFrame.texture;
    // Compile both paths behind the black loading cover, then show the clean opening.
    phase='playing';render(0,0);drawModel(0,marksAt(0),elephants.length);
    tailWater.update(1,1);renderer.compile(scene,camera);tailWater.update(0,0);
    renderer.getContext().finish();reel.dataset.view='film';
    modelReady=true;
    setPhase('idle','Pull the elephant out of the painting.');render(0,0);
    fitArtwork();
    load.hidden=true;
    window.DBG={scene,worldScene:modeled,modelScene:modelLook.modelScene,modelCamera,camera,renderer,elephants,footage:video,waterContains,reset,state:()=>({
      phase,view:'film',clock:drawn,duration:END,visibleElephants:elephants.filter(rig=>rig.group.visible).length,
      introWaterTime:waterTime,sourceTime:Math.min(drawn,PLATE_END),extensionTime:Math.max(0,drawn-PLATE_END),footageTime:video.currentTime,
      camera:camera.position.toArray(),orbitAngles:null,crop:plate.crop.toArray(),anchor:{...openAnchor},muted,RW:w,RH:h,
      artwork:{height:artworkSize(),...artworkLimits(),extracted:paintingFrame.dataset.extracted==='true',resizing:Boolean(artworkDrag)},
      model:{visible:modelShown,view:modelOrbit?'orbit':'film',orbitAngles:modelOrbit?orbit.angles():null,zoom:orbit.zoomLevel(),...modelFrame,resolution:[w,h],wireMix:revealFrame?.wireMix??0,
        revealTime:revealFrame?.time??null,solidReveal:revealFrame?.solid??herd.map(({reveal})=>reveal.value)}
    })};
    requestAnimationFrame(tick);
  }catch(error){failure(error);}
}
