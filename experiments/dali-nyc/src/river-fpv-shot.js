  function createRiverFPVView(THREE,camera,registers,framing){
    const full=new THREE.Vector4(0,0,1,1),point=new THREE.Vector3();
    const clamp=THREE.MathUtils.clamp,lerp=THREE.MathUtils.lerp;
    const keys=framing.keys;
    const silhouette=[[-.23,0],[.32,0],[0,.10],[0,-.10]];

    function sample(t){
      const index=keys.findIndex(([at])=>at>t);
      if(index<=0)return keys[index===0?0:keys.length-1].slice(1);
      const a=keys[index-1],b=keys[index];
      const amount=THREE.MathUtils.smoothstep(t,a[0],b[0]);
      return a.slice(1).map((value,i)=>lerp(value,b[i+1],amount));
    }

    return {frame(t,marks,crop){
      const [size,bottom,leadAim]=sample(t);
      const lens=registers.apply(t,full);
      let upper=1,left=1,right=0,leadX=0;
      for(const [index,{pose,height}] of marks.entries()){
        point.set(pose.x,pose.groundY+height,pose.z).project(camera);
        upper=Math.min(upper,(1-point.y)*.5);
        if(index===0){
          point.set(pose.x,pose.groundY+height*.67,pose.z).project(camera);
          leadX=(point.x+1)*.5;
        }
        const c=Math.cos(pose.heading),s=Math.sin(pose.heading);
        for(const [along,across] of silhouette){
          point.set(pose.x+height*(c*along-s*across),pose.groundY+height*.64,
            pose.z+height*(s*along+c*across)).project(camera);
          const u=(1+point.x)*.5;left=Math.min(left,u);right=Math.max(right,u);
        }
      }
      const view=clamp(Math.max(size,(bottom-upper)/.936,(right-left)/.92),.52,1);
      const minX=clamp(right-view*.964,0,1-view),maxX=clamp(left-view*.036,0,1-view);
      const x=clamp(leadX-leadAim*view,Math.min(minX,maxX),Math.max(minX,maxX));
      crop.set(x,clamp(bottom-view,0,1-view),view,view);
      // Keep the real drone pose. Only change the view window for both the plate and the rig.
      registers.apply(t,crop);
      return {lens:lens*view};
    }};
  }

  const riverPlateProjection=`
    uniform vec4 crop;
    uniform vec4 uPlateSourceRect;
    vec2 plateUv(vec2 p){return vec2(crop.x+p.x*crop.z,1.-crop.y-crop.w+p.y*crop.w);}
    vec2 plateSourceUv(vec2 p){return uPlateSourceRect.xy+p*uPlateSourceRect.zw;}
  `;
