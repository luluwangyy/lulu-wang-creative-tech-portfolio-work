// Animate only surveyed open water from the frozen first frame of the East River plate.
function createReelIdleWater(THREE, scene, plate, shotWater) {
  const frameSize = new THREE.Vector2(1, 1);
  const opacity = { value: 0 };
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { plate: plate.input, crop: { value: plate.crop }, uFrameSize: { value: frameSize }, uIdleTime: time, uIdleOpacity: opacity, ...plate.optics },
    transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */`
      varying vec3 vIdleWorld;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vIdleWorld=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D plate;
      uniform vec2 uFrameSize;
      uniform float uIdleTime,uIdleOpacity;
      varying vec3 vIdleWorld;

      ${riverPlateProjection}

      float ramp(float x,float x0,float y0,float x1,float y1){
        return mix(y0,y1,clamp((x-x0)/(x1-x0),0.,1.));
      }

      float shoreEdge(float x){
        if(x<.20)return ramp(x,.12,.666,.20,.617);
        if(x<.31)return ramp(x,.20,.617,.31,.577);
        if(x<.345)return ramp(x,.31,.577,.345,.580);
        if(x<.38)return ramp(x,.345,.580,.38,.629);
        if(x<.43)return ramp(x,.38,.629,.43,.657);
        if(x<.625)return ramp(x,.43,.657,.625,.684);
        return ramp(x,.625,.684,.81,.697);
      }

      float nearEdge(float x){
        if(x<.176)return ramp(x,.12,.748,.176,.719);
        if(x<.217)return ramp(x,.176,.719,.217,.684);
        if(x<.269)return .684;
        if(x<.306)return ramp(x,.269,.684,.306,.726);
        if(x<.324)return ramp(x,.306,.726,.324,.838);
        if(x<.476)return ramp(x,.324,.838,.476,.844);
        if(x<.515)return ramp(x,.476,.844,.515,.800);
        return .802;
      }

      // Source UV guards stop at the visible shoreline, bridge and construction silhouette.
      float stillWaterMask(vec2 uv){
        float x=uv.x;
        float y=1.-uv.y;
        float horizontal=smoothstep(.117,.140,x)*(1.-smoothstep(.781,.813,x));
        float left=smoothstep(shoreEdge(x),shoreEdge(x)+.009,y);
        float right=1.-smoothstep(nearEdge(x)-.010,nearEdge(x),y);
        return horizontal*left*right;
      }

      float filteredWave(float phase){
        float sampling=fwidth(phase);
        return sin(phase)*(1.-smoothstep(1.18,3.35,sampling));
      }

      void main(){
        vec2 world=vIdleWorld.xz;
        float reach=smoothstep(-1350.,-1100.,world.x)*(1.-smoothstep(156.,205.,world.x))
          *smoothstep(167.,229.,world.y)*(1.-smoothstep(1050.,1220.,world.y));
        if(reach<.002)discard;
        vec2 uv=plateUv(gl_FragCoord.xy/uFrameSize);
        float edges=stillWaterMask(uv);
        if(edges<.003)discard;

        float w=uIdleTime;
        vec2 p=world+vec2(363.,-430.);
        float phaseDrift=.71*sin(dot(p,vec2(.031,-.021))+w*.16)+.38*cos(p.y*.053-w*.16);
        float waveA=filteredWave(dot(p,vec2(.160,.067))-w*.86+phaseDrift);
        float waveB=filteredWave(dot(p,vec2(-.075,.181))-w*1.13-.65*cos(dot(p,vec2(.024,.033))+w*.12));
        float waveC=filteredWave(dot(p,vec2(.164,-.293))-w*1.67);
        float waveD=filteredWave(dot(p,vec2(.310,.109))-w*1.27+.25*sin(p.y*.060));
        vec2 warp=vec2(.00098*(.73*waveA+.27*waveC),.00035*(.64*waveB-.36*waveD))*edges;
        vec2 samplePoint=uv+warp;
        float covered=stillWaterMask(samplePoint);
        vec3 encoded=texture2D(plate,plateSourceUv(mix(uv,samplePoint,covered))).rgb;

        float packet=.82+.18*cos(dot(p,vec2(.012,-.019))-w*.30)*sin(p.x*.025+w*.12);
        float broad=.40*waveA+.30*waveB+.18*waveC+.12*waveD;
        float broken=smoothstep(.20,.74,.75*waveB+.25*waveC) * (.67+.33*waveA);
        float lightDelta=(.020*broad+.021*(broken-.21))*edges*packet;
        float distanceToEye=length(cameraPosition-vIdleWorld);
        float atmosphere=mix(1.,.59,smoothstep(720.,1770.,distanceToEye));
        encoded=clamp(encoded+vec3(.86,.99,1.05)*lightDelta*atmosphere,0.,1.);
        vec3 linear=mix(encoded*.07739938,pow((encoded+.055)*.9478673,vec3(2.4)),step(vec3(.04045),encoded));
        gl_FragColor=vec4(linear,reach*edges*uIdleOpacity);
        #include <colorspace_fragment>
      }
    `
  });
  const mesh = riverMesh(shotWater, material, .004);
  mesh.name = 'Open-water motion for the frozen river plate';
  mesh.renderOrder = 4;
  mesh.visible = false;
  scene.add(mesh);

  return {
    mesh,
    resize(width, height) { frameSize.set(Math.max(1, width), Math.max(1, height)); },
    update(seconds, alpha) {
      time.value = seconds;
      opacity.value = THREE.MathUtils.clamp(alpha, 0, 1);
      mesh.visible = opacity.value > .003;
    }
  };
}
