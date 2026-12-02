  function createRecordingOrbit(THREE,camera,city){
    const {clamp,degToRad,lerp,radToDeg,smoothstep}=THREE.MathUtils;
    const pivot=new THREE.Vector3(-506,94,422),offset=new THREE.Vector3(),point=new THREE.Vector3();
    const aligned=new THREE.Matrix4(),bias=new THREE.Quaternion(),turn=new THREE.Quaternion();
    const unzoomedProjection=new THREE.Matrix4(),zoomedProjection=new THREE.Matrix4();
    const cellSize=64,padding=76,minimumHeight=68,maximumHeight=395;
    const roofs=new Map();
    const towers=(city.bridges??[]).flatMap(bridge=>bridge.towers??[]);
    let yaw=0,pitch=0,range=970,travel=0,seed=null;
    let requestedZoom=1,appliedZoom=1,lastZoomRequest=1,hasZoomedProjection=false;

    for(const [base,roof,rings] of city.buildings??[]){
      const top=base+roof,ring=rings[0];
      if(top+18<=minimumHeight||!ring||ring.length<3)continue;
      let left=Infinity,right=-Infinity,north=Infinity,south=-Infinity;
      for(const [x,z] of ring){
        left=Math.min(left,x);right=Math.max(right,x);
        north=Math.min(north,z);south=Math.max(south,z);
      }
      const record={top,ring};
      for(let ix=Math.floor((left-padding)/cellSize);ix<=Math.floor((right+padding)/cellSize);ix++){
        for(let iz=Math.floor((north-padding)/cellSize);iz<=Math.floor((south+padding)/cellSize);iz++){
          const key=`${ix}:${iz}`,group=roofs.get(key);
          if(group)group.push(record);else roofs.set(key,[record]);
        }
      }
    }

    function distanceToRing(x,z,ring){
      let distance=Infinity,inside=false;
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [ax,az]=ring[j],[bx,bz]=ring[i],dx=bx-ax,dz=bz-az;
        if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
        const at=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1);
        distance=Math.min(distance,(x-ax-dx*at)**2+(z-az-dz*at)**2);
      }
      return inside?0:Math.sqrt(distance);
    }

    function clearance(x,z){
      let floor=minimumHeight;
      for(const {xz:[a,b],topM} of towers){
        const amount=1-smoothstep(Math.hypot(a-x,b-z),23,74);
        floor=Math.max(floor,lerp(minimumHeight,topM+19,amount));
      }
      const key=`${Math.floor(x/cellSize)}:${Math.floor(z/cellSize)}`;
      for(const {top,ring} of roofs.get(key)??[]){
        const amount=1-smoothstep(distanceToRing(x,z,ring),10,padding);
        floor=Math.max(floor,lerp(minimumHeight,top+18,amount));
      }
      return floor;
    }

    function target(marks){
      if(!marks.length)return pivot;
      let x=0,z=0,mass=0,top=0;
      for(const [index,mark] of marks.entries()){
        const {pose,height}=mark,weight=index===0?1.14:1;
        x+=pose.x*weight;z+=pose.z*weight;mass+=weight;
        top=Math.max(top,pose.groundY+height);
      }
      return pivot.set(x/mass,clamp(top*.45,72,128),z/mass);
    }

    const silhouette=[
      [0,1,0],[-.20,.64,0],[.34,.73,0],[.26,.61,0],
      [0,.72,-.12],[0,.72,.12],[-.16,0,-.057],[-.16,0,.057],[.16,0,-.057],[.16,0,.057]
    ];
    function measureSilhouette(marks,visit){
      for(const {pose,height} of marks){
        const c=Math.cos(pose.heading),s=Math.sin(pose.heading);
        for(const [along,high,across] of silhouette){
          point.set(pose.x+height*(c*along-s*across),Math.max(0,pose.groundY+height*high),
            pose.z+height*(s*along+c*across)).applyMatrix4(camera.matrixWorldInverse);
          visit(point);
        }
      }
    }

    function fittingLens(marks,shiftX,shiftY){
      let halfTan=0;
      measureSilhouette(marks,({x,y,z})=>{
        const depth=Math.max(camera.near,-z);
        const xLimit=Math.max(.2,.90+Math.sign(x)*shiftX);
        const yLimit=Math.max(.2,.90+Math.sign(y)*shiftY);
        halfTan=Math.max(halfTan,Math.abs(x)/(depth*camera.aspect*xLimit),Math.abs(y)/(depth*yLimit));
      });
      return halfTan;
    }

    function isZoomedProjection(){
      return hasZoomedProjection&&camera.projectionMatrix.equals(zoomedProjection);
    }

    function zoom(delta){
      if(!Number.isFinite(delta)||delta===0)return false;
      const zoomingOutFromFit=delta>0&&requestedZoom===lastZoomRequest&&appliedZoom<requestedZoom;
      const start=zoomingOutFromFit?appliedZoom:requestedZoom;
      const bounded=clamp(start*Math.pow(1.13,-delta),.58,2.4);
      const next=Math.abs(bounded-1)<1e-8?1:bounded;
      if(next===requestedZoom)return false;
      requestedZoom=next;
      return true;
    }

    function resetZoom(){
      const changed=requestedZoom!==1||appliedZoom!==1;
      if(isZoomedProjection()){
        camera.projectionMatrix.copy(unzoomedProjection);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      requestedZoom=1;
      appliedZoom=1;
      lastZoomRequest=1;
      hasZoomedProjection=false;
      return changed;
    }

    function applyZoom(marks){
      const projection=camera.projectionMatrix;
      const alreadyZoomed=isZoomedProjection();
      lastZoomRequest=requestedZoom;
      if(requestedZoom===1){
        if(alreadyZoomed){
          projection.copy(unzoomedProjection);
          camera.projectionMatrixInverse.copy(projection).invert();
        }
        appliedZoom=1;
        hasZoomedProjection=false;
        return 2/projection.elements[5];
      }

      // Follow and orbit both provide a fresh base projection. Repeated draws can also reuse this camera.
      if(!alreadyZoomed)unzoomedProjection.copy(projection);
      const e=unzoomedProjection.elements;
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      measureSilhouette(marks,({x,y,z})=>{
        if(-z<=camera.near)return;
        const u=e[0]*x/-z-e[8],v=e[5]*y/-z-e[9];
        minX=Math.min(minX,u);maxX=Math.max(maxX,u);
        minY=Math.min(minY,v);maxY=Math.max(maxY,v);
      });

      let scale=requestedZoom,shiftX=0,shiftY=0;
      if(Number.isFinite(minX+minY)){
        const margin=.945;
        if(scale>1)scale=Math.min(scale,Math.max(1,2*margin/Math.max(maxX-minX,maxY-minY,.001)));
        if(scale!==1){
          // Magnify around the herd instead of rotating the camera. Recenter only to fit an edge.
          const anchorX=(minX+maxX)*.5,anchorY=(minY+maxY)*.5;
          shiftX=clamp((1-scale)*anchorX,-margin-scale*minX,margin-scale*maxX);
          shiftY=clamp((1-scale)*anchorY,-margin-scale*minY,margin-scale*maxY);
        }
      }

      if(scale!==1||alreadyZoomed){
        projection.copy(unzoomedProjection);
        const result=projection.elements;
        result[0]=e[0]*scale;result[5]=e[5]*scale;
        result[8]=e[8]*scale-shiftX;result[9]=e[9]*scale-shiftY;
        camera.projectionMatrixInverse.copy(projection).invert();
      }
      appliedZoom=scale;
      hasZoomedProjection=scale!==1;
      if(hasZoomedProjection)zoomedProjection.copy(projection);
      return 2/projection.elements[5];
    }

    function begin(marks){
      target(marks);offset.copy(camera.position).sub(pivot);
      range=clamp(Math.hypot(offset.x,offset.z),650,1320);
      yaw=Math.atan2(offset.x,offset.z);
      pitch=Math.atan2(offset.y,range);
      aligned.lookAt(camera.position,pivot,camera.up);
      bias.setFromRotationMatrix(aligned).invert().multiply(camera.quaternion);
      const e=(isZoomedProjection()?unzoomedProjection:camera.projectionMatrix).elements;
      const halfTan=e[5]>0?1/e[5]:Math.tan(degToRad(camera.fov/2));
      const minYaw=Math.min(yaw,degToRad(54)),maxYaw=Math.max(yaw,degToRad(132));
      seed={halfTan,shiftX:e[8],shiftY:e[9],minYaw,maxYaw};
      travel=0;
    }

    return {begin,zoom,applyZoom,resetZoom,zoomLevel(){return appliedZoom;},move(dx,dy,width,height){
      if(!seed||!Number.isFinite(dx+dy))return;
      const nextYaw=clamp(yaw-dx*2.55/Math.max(1,width),seed.minYaw,seed.maxYaw);
      const low=Math.atan2(minimumHeight-pivot.y,range),high=Math.atan2(maximumHeight-pivot.y,range);
      const nextPitch=clamp(pitch+dy*1.10/Math.max(1,height),Math.min(pitch,low),Math.max(pitch,high));
      travel+=Math.hypot(nextYaw-yaw,nextPitch-pitch);
      yaw=nextYaw;pitch=nextPitch;
    },apply(marks){
      if(!seed)begin(marks);
      if(travel===0)return applyZoom(marks);
      target(marks);
      const x=pivot.x+Math.sin(yaw)*range,z=pivot.z+Math.cos(yaw)*range;
      const y=Math.max(clearance(x,z),Math.min(maximumHeight,pivot.y+range*Math.tan(pitch)));
      const settle=smoothstep(travel,.025,.53);
      camera.position.set(x,y,z);
      camera.lookAt(pivot);
      camera.quaternion.multiply(turn.identity().slerp(bias,1-settle));
      camera.updateMatrixWorld(true);

      const shiftX=seed.shiftX*(1-settle),shiftY=seed.shiftY*(1-settle);
      const ordinary=lerp(seed.halfTan,Math.tan(degToRad(39/2)),settle);
      const wanted=fittingLens(marks,shiftX,shiftY);
      const halfTan=Math.max(ordinary,lerp(ordinary,wanted,smoothstep(travel,0,.11)));
      camera.fov=radToDeg(Math.atan(halfTan))*2;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8]=shiftX;
      camera.projectionMatrix.elements[9]=shiftY;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      return applyZoom(marks);
    },angles(){return [yaw,pitch];}};
  }
