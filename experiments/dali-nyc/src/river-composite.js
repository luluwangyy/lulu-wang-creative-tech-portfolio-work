  function createFootage(renderer, video) {
    // The camera was calibrated on the center 16:9 region of the DCI-width recording.
    const scale = Math.min(1, video.videoHeight * 16 / (9 * video.videoWidth));
    const optics = { uPlateSourceRect: { value: new THREE.Vector4((1 - scale) / 2, 0, scale, 1) } };
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    const input={value:texture};
    const camera = new THREE.Camera();
    const scene = new THREE.Scene();
    const crop = new THREE.Vector4(0, 0, 1, 1);
    const focus={value:0};
    const texel=new THREE.Vector2(1/video.videoWidth,1/video.videoHeight);
    const material = new THREE.ShaderMaterial({
      depthWrite:false,depthTest:false,toneMapped:false,
      uniforms:{plate:input,crop:{value:crop},focus,texel:{value:texel},...optics},
      vertexShader:`varying vec2 vFrame;void main(){vFrame=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`varying vec2 vFrame;uniform sampler2D plate;uniform float focus;uniform vec2 texel;
        ${riverPlateProjection}
        void main(){
          vec2 uv=plateUv(vFrame);
          vec3 encoded=texture2D(plate,plateSourceUv(uv)).rgb;
          float back=(1.-smoothstep(.54,.73,1.-uv.y))*focus;
          if(back>.005){
            vec2 d=texel*1.72;
            vec3 softened=(texture2D(plate,plateSourceUv(uv+d)).rgb+texture2D(plate,plateSourceUv(uv-d)).rgb+
              texture2D(plate,plateSourceUv(uv+vec2(-d.x,d.y))).rgb+texture2D(plate,plateSourceUv(uv+vec2(d.x,-d.y))).rgb)*.25;
            encoded=mix(encoded,softened,back*.55);
            float gray=dot(encoded,vec3(.24,.65,.11));
            encoded=mix(encoded,vec3(gray),back*.21);
            encoded*=1.-back*.055;
          }
          vec3 c=mix(encoded*.07739938,pow((encoded+.055)*.9478673,vec3(2.4)),step(vec3(.04045),encoded));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
    quad.frustumCulled = false;
    scene.add(quad);
    return { crop, texture, input, focus, optics, draw() { renderer.render(scene,camera); } };
  }

  function createPhotoHoldout(renderer,plate,keys){
    const surface=document.createElement('canvas');
    surface.width=960;surface.height=540;
    const ctx=surface.getContext('2d');
    const mask=new THREE.CanvasTexture(surface);
    mask.generateMipmaps=false;
    mask.minFilter=THREE.LinearFilter;
    const material=new THREE.ShaderMaterial({
      depthTest:false,depthWrite:false,transparent:true,toneMapped:false,
      uniforms:{plate:plate.input,crop:{value:plate.crop},mask:{value:mask},...plate.optics},
      vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`varying vec2 vUv;uniform sampler2D plate,mask;
        ${riverPlateProjection}
        void main(){
          vec2 uv=plateUv(vUv);
          float coverage=texture2D(mask,uv).a;
          if(coverage<.002)discard;
          vec3 encoded=texture2D(plate,plateSourceUv(uv)).rgb;
          vec3 c=mix(encoded*.07739938,pow((encoded+.055)*.9478673,vec3(2.4)),step(vec3(.04045),encoded));
          gl_FragColor=vec4(c,coverage);
          #include <colorspace_fragment>
        }`
    });
    const scene=new THREE.Scene(),camera=new THREE.Camera();
    const plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
    plane.frustumCulled=false;scene.add(plane);
    let previousTime=-1;
    return {draw(t){
      if(t!==previousTime){
        const index=keys.findIndex(([time])=>time>t);
        const a=keys[index<0?keys.length-1:Math.max(0,index-1)], b=index>0?keys[index]:a;
        const u=a===b?0:(t-a[0])/(b[0]-a[0]);
        ctx.clearRect(0,0,surface.width,surface.height);
        ctx.fillStyle='#ffffff';
        for(const [j,polygon] of a[1].entries()){
          ctx.beginPath();
          for(const [k,[x,y]] of polygon.entries()){
            const [ex,ey]=b[1][j][k];
            const px=THREE.MathUtils.lerp(x,ex,u)*surface.width,py=THREE.MathUtils.lerp(y,ey,u)*surface.height;
            if(k===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
          }
          ctx.closePath();ctx.fill();
        }
        mask.needsUpdate=true;previousTime=t;
      }
      renderer.render(scene,camera);
    }};
  }

  function makePinhole(camera, data) {
    const poses = data.track.map(([time,position,basis])=>{
      const [a,b,c,d,e,f,g,h,i]=basis;
      const rotation = new THREE.Matrix4().set(a,b,c,0,d,e,f,0,g,h,i,0,0,0,0,1);
      return {time,position:new THREE.Vector3(...position),quaternion:new THREE.Quaternion().setFromRotationMatrix(rotation)};
    });
    const [width,height] = data.size;
    const [cx,cy] = data.opticalCenter;
    const [fx,fy] = Array.isArray(data.focal) ? data.focal : [data.focal,data.focal];
    const near = camera.near, far = camera.far;
    return {
      apply(t,crop,offset,localRotation){
        const index = poses.findIndex(pose=>pose.time>t);
        if(index<=0){
          const pose=poses[index===0?0:poses.length-1];
          camera.position.copy(pose.position);camera.quaternion.copy(pose.quaternion);
        }else{
          const p=poses[index-1],q=poses[index];
          const w=(t-p.time)/(q.time-p.time);
          camera.position.lerpVectors(p.position,q.position,w);
          camera.quaternion.slerpQuaternions(p.quaternion,q.quaternion,w);
        }
        const L=crop.x*width,T=crop.y*height,W=crop.z*width,H=crop.w*height;
        if(offset)camera.position.add(offset);
        if(localRotation)camera.quaternion.multiply(localRotation);
        camera.projectionMatrix.makePerspective((L-cx)/fx*near,(L+W-cx)/fx*near,(cy-T)/fy*near,(cy-T-H)/fy*near,near,far);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        camera.updateMatrixWorld(true);
        return H/fy;
      }
    };
  }

  function riverMesh(polygons, material, y=0) {
    const points = [];
    const index = [];
    for (const [outside,...inside] of polygons) {
      const ring=outside.map(([x,z])=>new THREE.Vector2(x,z));
      const holes=inside.map(points=>points.map(([x,z])=>new THREE.Vector2(x,z)));
      const offset = points.length/3;
      const triangles=THREE.ShapeUtils.triangulateShape(ring,holes);
      for(const p of [ring,...holes].flat())points.push(p.x,y,p.y);
      for(const [a,b,c] of triangles)index.push(a+offset,c+offset,b+offset);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry,material);
  }

  function buildDepthProxies(scene, rows) {
    const material = new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:true,side:THREE.DoubleSide});
    const group = new THREE.Group();
    const vertices=[];
    for(const item of rows){
      let geometry;
      if(item.box){
        const [cx,cy,cz,width,height,length,angle=0]=item.box;
        geometry=new THREE.BoxGeometry(width,height,length).rotateY(angle).translate(cx,cy,cz);
      }else{
        const [height,footprint,base=0] = item;
        if(!(height>base)||footprint.length<3)continue;
        const shape=new THREE.Shape(footprint.map(([x,z])=>new THREE.Vector2(x,-z)));
        geometry=new THREE.ExtrudeGeometry(shape,{depth:height-base,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,base,0);
      }
      const triangles=geometry.index?geometry.toNonIndexed():geometry;
      for(const coordinate of triangles.attributes.position.array)vertices.push(coordinate);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    if(vertices.length)group.add(new THREE.Mesh(geometry,material));
    group.name='Surveyed shoreline and bridge depth holdouts';
    group.renderOrder=-15;
    scene.add(group);
    return group;
  }

  function clipSubmergedRig(elephant, waterY) {
    const materials=new Set();
    elephant.group.traverse(object=>{
      if(!object.isMesh||!object.material?.isShaderMaterial||materials.has(object.material))return;
      const material=object.material;
      materials.add(material);
      if(!/varying[^;]*\bvW\b/.test(material.fragmentShader))return;
      material.uniforms.uWaterLevel={value:waterY};
      material.fragmentShader='uniform float uWaterLevel;\n'+material.fragmentShader.replace(/void main\(\)\s*\{/,match=>`${match}
        if(vW.y<uWaterLevel)discard;
      `).replace('gl_FragColor=vec4(c,1.);',`c*=mix(.66,1.,smoothstep(uWaterLevel,uWaterLevel+5.0,vW.y));gl_FragColor=vec4(c,1.);`);
    });
  }

  function makeRiverReflection(renderer, mainCamera, scene, elephant, waterPolygons, waterY) {
    const drawScene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const reflectionTarget = new THREE.WebGLRenderTarget(2,2,{
      minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
      type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType
    });
    const animals=Array.isArray(elephant)?elephant:[elephant];
    const rigDraws=[];
    for(const animal of animals){
      animal.group.traverse(object=>{
        if(!object.isMesh) return;
        const reflectionMesh=new THREE.Mesh(object.geometry,object.material);
        reflectionMesh.frustumCulled=false;drawScene.add(reflectionMesh);
        rigDraws.push({mesh:reflectionMesh,source:animal.group});
      });
    }
    const clear = new THREE.Color(), right=new THREE.Vector3(),up=new THREE.Vector3(),back=new THREE.Vector3();
    const basis=new THREE.Matrix4(), dims=new THREE.Vector2(), contact=new THREE.Vector3();
    const uniforms = { uReflection:{value:reflectionTarget.texture}, uFrameSize:{value:dims}, uT:{value:0},
      uContactY:{value:0}, uCamera:{value:mainCamera.position} };
    const material = new THREE.ShaderMaterial({
      uniforms,depthWrite:false,transparent:true,
      vertexShader:`varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec3 vP;uniform sampler2D uReflection;uniform vec2 uFrameSize;uniform vec3 uCamera;uniform float uT,uContactY;
        float rng(vec2 p){return fract(sin(dot(p,vec2(122.1,311.7)))*43758.5453);}
        float smoothN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rng(i),rng(i+vec2(1,0)),f.x),mix(rng(i+vec2(0,1)),rng(i+vec2(1,1)),f.x),f.y);}
        void main(){
          vec3 view=normalize(uCamera-vP);
          vec2 uv=gl_FragCoord.xy/uFrameSize;
          float spread=smoothstep(.005,.28,max(0.,uContactY-uv.y));
          vec2 waves=vec2(vP.x*.13+vP.z*.025,vP.z*.47-vP.x*.057)+vec2(-uT*.32,uT*.37);
          float wash=mix(smoothN(waves*.61),smoothN(waves*2.14),.35);
          float crossWave=smoothN(waves*.91+vec2(23.2,9.6));
          vec2 drift=vec2(wash-.5,crossWave-.5)*mix(vec2(.0033,.0008),vec2(.010,.0025),spread);
          vec2 sampleUv=vec2(1.-uv.x,uv.y)+drift;
          vec2 blur=vec2(mix(.0010,.00345,spread),mix(.00014,.00046,spread));
          vec4 s=texture2D(uReflection,sampleUv)*.54;
          s+=texture2D(uReflection,sampleUv+blur)*.19;
          s+=texture2D(uReflection,sampleUv-blur)*.19;
          s+=texture2D(uReflection,sampleUv+blur*2.2)*.04;
          s+=texture2D(uReflection,sampleUv-blur*2.2)*.04;
          if(s.a<.004)discard;
          float f=.02+.98*pow(1.-clamp(view.y,.0,1.),5.);
          float breakup=mix(.94,mix(.66,1.,smoothstep(.22,.78,crossWave)),spread);
          vec3 c=(s.rgb/max(s.a,.012))*vec3(.94,.91,.96);
          c=mix(c,vec3(.035,.044,.062),spread*.16);
          gl_FragColor=vec4(c,s.a*clamp(.34+f*.93+spread*.09,.33,.87)*breakup);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const mesh=riverMesh(waterPolygons,material,waterY+.014);
    mesh.renderOrder=12;
    scene.add(mesh);
    return {
      mesh,
      resize(width,height){
        dims.set(width,height);
        reflectionTarget.setSize(Math.max(2,Math.round(width*.74)),Math.max(2,Math.round(height*.74)));
      },
      capture(t,x,z){
        uniforms.uT.value=t;
        contact.set(x,waterY,z).project(mainCamera);
        uniforms.uContactY.value=.5+.5*contact.y;
        camera.position.copy(mainCamera.position);camera.position.y=2*waterY-camera.position.y;
        right.setFromMatrixColumn(mainCamera.matrixWorld,0);right.set(-right.x,right.y,-right.z);
        up.setFromMatrixColumn(mainCamera.matrixWorld,1);up.y=-up.y;
        back.setFromMatrixColumn(mainCamera.matrixWorld,2);back.y=-back.y;
        camera.quaternion.setFromRotationMatrix(basis.makeBasis(right,up,back));
        camera.projectionMatrix.copy(mainCamera.projectionMatrix);
        camera.projectionMatrix.elements[8]*=-1;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.getClearColor(clear);
        const alpha = renderer.getClearAlpha();
        renderer.setRenderTarget(reflectionTarget);
        renderer.setClearColor(0,0);
        renderer.clear(true,true,false);
        for(const {mesh,source} of rigDraws)mesh.visible=source.visible;
        renderer.render(drawScene,camera);
        renderer.setRenderTarget(null);
        renderer.setClearColor(clear,alpha);
      }
    };
  }

  function makeWakeRefraction(scene,plate,waterPolygons,waterY,animalCount=1) {
    const count=animalCount*4;
    const dims=new THREE.Vector2(), contacts=Array.from({length:count},()=>new THREE.Vector4());
    const uniforms={plate:plate.input,crop:{value:plate.crop},dims:{value:dims},contacts:{value:contacts},now:{value:0},...plate.optics};
    const material=new THREE.ShaderMaterial({
      uniforms,depthWrite:false,transparent:true,toneMapped:false,
      vertexShader:`varying vec2 worldXZ;void main(){worldXZ=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 worldXZ;
        uniform sampler2D plate;uniform vec2 dims;uniform vec4 contacts[${count}];uniform float now;
        ${riverPlateProjection}
        void main(){
          float ripple=0., energy=0., knee=0.;vec2 drift=vec2(0.);
          for(int i=0;i<${count};i++){
            if(contacts[i].w<.01)continue;
            vec2 v=worldXZ-contacts[i].xy;
            v*=vec2(.94,1.14);
            float d=length(v);
            float fade=(1.-smoothstep(3.,28.,d))*smoothstep(.25,1.8,d)*contacts[i].w;
            float r=sin(d*1.27-now*3.85+float(i)*1.85+sin(v.x*.22+v.y*.42)*.49);
            float tail=sin(d*2.75-now*4.85+float(i));
            ripple+=max(.0,r*.80+tail*.20)*fade;
            knee+=exp(-d*d*.43)*step(.01,contacts[i].w);
            energy+=fade;
            drift+=normalize(v+vec2(.001))*r*fade;
          }
          if(energy+knee<.008)discard;
          vec2 p=gl_FragCoord.xy/dims+drift*vec2(.0018,.0026);
          vec2 uv=plateUv(p);
          vec3 encoded=texture2D(plate,plateSourceUv(uv)).rgb;
          vec3 color=mix(encoded*.07739938,pow((encoded+.055)*.9478673,vec3(2.4)),step(vec3(.04045),encoded));
          color=color*max(.62,1.-knee*.27)+vec3(.024,.031,.035)*ripple;
          gl_FragColor=vec4(color,min(.48,energy*.36+knee*.42));
          #include <colorspace_fragment>
        }`
    });
    const mesh=riverMesh(waterPolygons,material,waterY+.006);
    mesh.renderOrder=6;
    scene.add(mesh);
    return {
      resize(w,h){dims.set(w,h);},
      update(t,points,enabled){
        mesh.visible=enabled;
        uniforms.now.value=t;
        for(let i=0;i<count;i++){
          const p=points?.[i];
          if(p)contacts[i].set(p.x,p.z,0,p.planted?.22:.75);
          else contacts[i].set(0,0,0,0);
        }
      }
    };
  }
